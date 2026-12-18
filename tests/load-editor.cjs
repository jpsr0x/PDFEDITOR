// Ejecutar el mismo JS clásico que producen ambos builds, sin los eventos de la interfaz.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = process.argv[2] || path.resolve(__dirname, '..');
const fixtures = process.argv[3] || path.join(__dirname, 'fixtures');
const asset = name => fs.readFileSync(path.join(root, 'assets', name + '.html'), 'utf8');
const elements = new Map();
const values = {ruleBlock: 'manual', reviewOrder: 'dmy', slashOrder: 'dmy', sourceYear: '2026', targetYear: '2026'};

function element(id) {
  if (!elements.has(id)) {
    elements.set(id, {
      value: values[id] || '', checked: id === 'preserveOriginalDesign' || id === 'wholeWord',
      addEventListener() {}, querySelector() { return {value:'10'}; }, querySelectorAll() { return []; }
    });
  }
  return elements.get(id);
}

global.document = {getElementById: element};
// JSZip necesita FileReader para leer Blob también en Node.
global.FileReader = class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then(result => {
      this.result = result;
      this.onload?.({target: this});
    }, error => this.onerror?.({target: {error}}));
  }
};
for (const name of ['pdf-lib', 'jszip', 'mupdf']) {
  const html = asset(name);
  if (name === 'mupdf') element('local-mupdf-zip').textContent = html.match(/id="local-mupdf-zip">([^<]+)/)[1];
  vm.runInThisContext(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
}
const {modules, core} = JSON.parse(fs.readFileSync(path.join(root, 'src/scripts.json'), 'utf8'));
const scripts = [...Object.values(modules).map(([name]) => name), ...core].filter(name => name !== 'events');
vm.runInThisContext(scripts.map(name => fs.readFileSync(path.join(root, 'src', name + '.js'), 'utf8')).join('\n'));
module.exports = {element, fixtures};
