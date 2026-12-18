const fs = require('node:fs');
const path = require('node:path');
const {fixtures} = require('./load-editor.cjs');
(async()=>{
const assert=require('node:assert/strict');
const pairs=[{find:'ID',repl:'INVENTARIO NUEVO'}],flags=[true,true,false];
const source=await PDFLib.PDFDocument.load(fs.readFileSync(path.join(fixtures,'clearance-free.pdf')));
const near=await PDFLib.PDFDocument.load(fs.readFileSync(path.join(fixtures,'clearance-near.pdf')));
const entries=[];
for(let i=0;i<11;i++){
 const doc=await PDFLib.PDFDocument.create();
 for(const base of [source,near,source])doc.addPage((await doc.copyPages(base,[0]))[0]);
 const bytes=await doc.save(),file=new Blob([bytes]);
 entries.push({path:`synthetic-${i}.pdf`,read:async()=>file,bytes});
}
activePreflightCache49=createPreflightCache49();
const scan=await scanBatch49(entries,pairs,flags,()=>{});
assert.equal(scan.results.size,11);
for(const e of entries){const r=scan.results.get(e.path);assert.equal(r.pages,3);assert.equal(r.readPages,3);assert.equal(r.possible,2);assert.equal(r.overflow,1);assert.ok(Buffer.from(e.bytes).equals(Buffer.from(await scan.files.get(e.path).arrayBuffer())));}
assert.equal(scan.sharedLayouts,2);
const f=scan.files.get(entries[0].path),g=scan.files.get(entries[1].path);
const a=activePreflightCache49.get(f,0);assert.ok(a);a.lines[0].glyphs[0].char='X';assert.notEqual(activePreflightCache49.get(f,0).lines[0].glyphs[0].char,'X');assert.notEqual(activePreflightCache49.get(g,0).lines[0].glyphs[0].char,'X');assert.equal(activePreflightCache49.get(new Blob([entries[0].bytes]),0),null);
for(const file of scan.files.values())activePreflightCache49.release(file);
assert.equal(activePreflightCache49.stats().glyphs,0);assert.equal(activePreflightCache49.stats().pages,0);
const bounded=createPreflightCache49(1);bounded.put(f,0,a.lines,false);assert.equal(bounded.get(f,0),null);
console.log('OK 11 PDF, 33 páginas, 22 posibles, 11 desbordamientos; dos distribuciones repetidas; originales intactos y caché aislada y liberada.');
const protectedEntries=['encrypted','signed','hidden-multipage','scan'].map(n=>({path:n,read:async()=>new Blob([fs.readFileSync(path.join(fixtures,`benchmark-${n}.pdf`))])}));
const p=await scanBatch49(protectedEntries,[{find:'ALFA',repl:'BETA'}],flags,()=>{});
assert.ok(p.results.get('encrypted').blocked);assert.ok(p.results.get('signed').blocked);assert.ok(p.results.get('hidden-multipage').blocked);assert.equal(p.results.get('hidden-multipage').readPages,p.results.get('hidden-multipage').pages);assert.ok(p.results.get('scan').reviewPages);assert.equal(p.results.get('scan').measured,0);
console.log('OK cifrado, firma, capa invisible multipágina y escaneo reconocidos sin edición.');
})().catch(e=>{console.error(e);process.exitCode=1});
