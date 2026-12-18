const assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),path=require('path');
const root=path.resolve(__dirname,'..');
vm.runInThisContext(['resource-policy','batch-flow'].map(n=>fs.readFileSync(path.join(root,'src',n+'.js'),'utf8')).join('\n'));
(async()=>{
 assert.equal(resourcePolicy50(4).maxGlyphs,20000);assert.equal(resourcePolicy50(4).maxPages,96);
 assert.equal(resourcePolicy50(8).maxGlyphs,60000);assert.equal(resourcePolicy50(0).maxPages,256);
 let tick=0;const flow=createFlow50('batch',2,resourcePolicy50(8),()=>++tick),events=[];
 flow.subscribe(()=>{throw Error('UI observer failure')});const detach=flow.subscribe(e=>events.push(e));
 assert.throws(()=>flow.transition('edit'),/preanálisis/);flow.transition('preflight');flow.recordScan({readPages:3});assert.throws(()=>flow.transition('edit'),/preanálisis/);flow.recordScan({readPages:0,error:'read'});flow.transition('edit');flow.recordResult('changed');assert.throws(()=>flow.transition('finalize'),/procesamiento/);flow.recordResult('error');flow.transition('finalize');assert.equal(flow.cancel(),false);flow.recordFinal({changed:1,error:1},'verified');flow.transition('done');detach();assert.equal(flow.snapshot().pages,3);assert.equal(flow.snapshot().readErrors,1);assert.equal(flow.snapshot().zip,'verified');assert.equal(events.at(-1).stage,'done');assert.throws(()=>flow.transition('edit'),/Transición/);
 const c=createFlow50('preview',2,resourcePolicy50(2));c.transition('preflight');assert(c.cancel());assert(!c.cancel());await assert.rejects(()=>c.checkpoint(async()=>{}),Cancelled50);c.transition('cancelled');assert.equal(c.snapshot().canCancel,false);
 console.log('OK política de recursos, barrera de preanálisis, aislamiento del observador, métricas, estados terminales y cancelación cooperativa.');
})().catch(e=>{console.error(e);process.exitCode=1});
