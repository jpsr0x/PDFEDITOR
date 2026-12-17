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
for(const [name,ok,limit] of [['number-free',true,'scan-limit'],['number-near',false,'neighbor']]){
 const bytes=fs.readFileSync(path.join(fixtures,name+'.pdf')),file=new Blob([bytes]);
 const pairs=[{find:'42',repl:'123456789012'}],flags=[true,true,false];
 const preview=await preflightFile49({path:name},file,pairs,flags);
 assert.equal(preview.possible,ok?1:0);assert.equal(preview.overflow,ok?0:1);
 assert.equal(preview.details[0].room.limit,limit);
 const r=await processFile({name,file},pairs,...flags,null);
 const out=Buffer.from(await r.blob.arrayBuffer());
 assert.equal(r.matches,ok?1:0);assert.equal(bytes.equals(out),!ok);
 if(ok){const {default:mu}=await mupdfModule;const doc=mu.Document.openDocument(out,'application/pdf');const page=doc.loadPage(0);try{const text=extractLines(page,true).map(l=>l.text).join(' ');assert.ok(text.includes('123456789012'));assert.ok(text.includes('ANCLA'));}finally{page.destroy();doc.destroy();}}
 console.log(JSON.stringify({name,preview:preview.details[0],matches:r.matches,status:r.verification.status,unchanged:bytes.equals(out)}));
}
const cases=[ [{possible:2,overflow:1,notes:[]},'overflow'],[{possible:0,overflow:0,review:0,notes:[{code:'TARGET_DAY_UNAVAILABLE'}]},'review'],[{possible:0,notes:[]},'none'],[{possible:1,notes:[]},'possible'],[{possible:1,notes:[],blocked:true},'blocked'] ];
for(const [r,want] of cases)assert.equal(classifyPreflight491(r),want);
assert.equal(classifyPreflight491({possible:1,notes:[{code:'MIXED_TYPOGRAPHY_REVIEW'}]}),'review');
assert.equal(classifyPreflight491({possible:0,reviewPages:1,notes:[]}),'review');
const detailSamples=samplePreflightDetails49([{status:'possible',page:1},{status:'possible',page:2},{status:'overflow',page:3},{status:'review',page:4}]);
assert.deepEqual(detailSamples.map(d=>d.page),[3,4,1]);
console.log('OK clasificación por PDF, día inexistente y expansión numérica segura.');
})().catch(e=>{console.error(e);process.exitCode=1});
