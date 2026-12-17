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
for(const [name,ok] of [['free',true],['near',false],['barrier',false],['edge',false]]){
  const bytes=fs.readFileSync(path.join(fixtures,`clearance-${name}.pdf`));
  const r=await processFile({name,file:new Blob([bytes])},[{find:'ID',repl:'INVENTARIO NUEVO'}],true,true,false,null);
  const out=Buffer.from(await r.blob.arrayBuffer());
  console.log(JSON.stringify({name,matches:r.matches,status:r.verification.status,issues:r.verification.pages,unchanged:bytes.equals(out),pageCount:r.verification.pageCount}));
  assert.equal(r.matches,ok?1:0); assert.equal(bytes.equals(out),!ok); assert.equal(r.verification.pageCount,1);
  if(!ok){assert.ok(r.verification.pages.some(p=>p.code==='DESBORDE'));const g=r.verification.pages.find(p=>p.code==='DESBORDE').geometry;assert.ok(g&&g.required>g.available);}
  if(process.env.OUT)fs.writeFileSync(path.join(process.env.OUT,`clearance-${name}.pdf`),out);
}
})().catch(e=>{console.error(e);process.exitCode=1});
