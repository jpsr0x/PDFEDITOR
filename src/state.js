const byId = id => document.getElementById(id);
const groups = [];
const pairsEl = byId('pairs');
const drop = byId('drop');
let output = null;
let importIssues = [];
let busy = false;
let rarModule;
let cleanPage;
const yieldToPage = () => new Promise(resolve => setTimeout(resolve, 0));

// Cada recorrido cede el hilo entre páginas, con los recursos de la anterior ya liberados.
// El límite por tiempo cubre páginas complejas y el de cantidad cubre tramos de páginas vacías.
function makePagePause() {
  let started = performance.now(), pages = 0;
  return async () => {
    if (++pages <= 20 && performance.now() - started < 25) return;
    await yieldToPage();
    started = performance.now();
    pages = 1;
  };
}
const isPdf = path => /\.pdf$/i.test(path);
const resultGroups = {
  changed: ['Modificados y verificados', 'PDF-verificados.zip'],
  unmatched: ['Sin coincidencias o sin selección', 'PDF-sin-coincidencias.zip'],
  blocked: ['No modificados por verificación o reglas', 'PDF-no-modificados.zip'],
  review: ['Para revisión', 'PDF-para-revision.zip'],
  error: ['Con error de lectura o procesamiento', 'PDF-con-error.zip'],
};
