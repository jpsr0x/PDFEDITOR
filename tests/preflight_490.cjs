const fs=require('fs'),vm=require('vm'),path=require('path');
const root=process.argv[2]||path.resolve(__dirname,'..'), fixtures=process.argv[3]||path.join(__dirname,'fixtures');
const asset=n=>fs.readFileSync(path.join(root,'assets',n+'.html'),'utf8');
const elements=new Map();
const values={ruleBlock:'manual',reviewOrder:'dmy',slashOrder:'dmy',sourceYear:'2026',targetYear:'2026'};
const element=id=>{if(!elements.has(id))elements.set(id,{value:values[id]||'',checked:id==='preserveOriginalDesign'||id==='wholeWord',addEventListener(){},querySelector(){return {value:'10'}},querySelectorAll(){return []}});return elements.get(id)};
global.document={getElementById:element};
// Node has Blob but not the browser FileReader that JSZip uses for Blob input.
global.FileReader=class {readAsArrayBuffer(blob){blob.arrayBuffer().then(result=>{this.result=result;this.onload?.({target:this});},error=>this.onerror?.({target:{error}}));}};
for(const name of ['pdf-lib','jszip'])vm.runInThisContext(asset(name).match(/<script>([\s\S]*?)<\/script>/)[1]);
const muAsset=asset('mupdf');element('local-mupdf-zip').textContent=muAsset.match(/id="local-mupdf-zip">([^<]+)/)[1];
vm.runInThisContext(muAsset.match(/<script>([\s\S]*?)<\/script>/)[1]);
const scripts=fs.readFileSync(path.join(root,'build.py'),'utf8').match(/SCRIPTS = \(([\s\S]*?)\)/)[1].match(/"[^"]+"/g).map(JSON.parse).filter(n=>n!=='events');
vm.runInThisContext(scripts.map(n=>fs.readFileSync(path.join(root,'src',n+'.js'),'utf8')).join('\n'));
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
