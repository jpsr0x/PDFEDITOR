const fs = require('node:fs');
const path = require('node:path');
const {fixtures} = require('./load-editor.cjs');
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
