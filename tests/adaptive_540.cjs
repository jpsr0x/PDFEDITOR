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
const {default:mu}=await loadLocalMuPDF();
const src='ABCDEFGHIJKLMNOP', dest=src+'Q';
for (const [name,mode,limit,repl,expected] of [
 ['tight','faithful',8,dest,0],['tight','adaptive',8,dest,1],['tight','adaptive',3,dest,0],['tight','adaptive',0,dest,0],['tight','flexible',8,dest,1],['free','adaptive',8,dest,1],['tight','adaptive',10,src+'QRSTUV',0]
]){
 element('fitMode54').value=mode;element('fitLimit54').value=String(limit);element('preserveOriginalDesign').checked=mode!=='flexible';
 const bytes=fs.readFileSync(path.join(fixtures,`adaptive-${name}.pdf`));
 const pairs=[{find:src,repl}];const file=new Blob([bytes]);
 const scan=await preflightFile49({path:name},file,pairs,[true,true,false]);
 const r=await processFile({name,file},pairs,true,true,false,null);const out=Buffer.from(await r.blob.arrayBuffer());
 const doc=mu.Document.openDocument(out,'application/pdf'), pg=doc.loadPage(0);let size;
 try{const lines=extractLines(pg,true);size=lines.flatMap(l=>l.glyphs).find(g=>g.char==='A'&&g.origin[0]<40)?.size;assert.ok(lines.some(l=>l.text.includes('CONTROL INTACTO')));assert.ok(lines.some(l=>l.text.includes('ANCLA')));}
 finally{pg.destroy();doc.destroy();}
 console.log(JSON.stringify({name,mode,limit,scan:scan.details,profileAdaptive:scan.profile.adaptive,matches:r.matches,status:r.verification.status,issues:r.verification.pages,typography:r.verification.typography,size,unchanged:bytes.equals(out)}));
 assert.equal(r.matches,expected);assert.equal(bytes.equals(out),!expected);
 if(mode==='adaptive'&&expected&&name==='tight'){assert.equal(scan.profile.adaptive,1);assert.ok(r.verification.pages.some(p=>p.code==='ADAPTIVE_SIZE_REVIEW'));assert.ok(size>=12*.92-.13&&size<12);}
 if(mode==='adaptive'&&expected&&name==='free'){assert.equal(scan.profile.adaptive,0);assert.ok(Math.abs(size-12)<.13);}
 if(process.env.OUT)fs.writeFileSync(path.join(process.env.OUT,`adaptive-${name}-${mode}-${limit}-${repl.length}.pdf`),out);
}
for(const [w,r,s,lim,ok] of [[107.63,100.76,12,8,true],[107.63,100.76,12,5,false],[107.63,100.76,8,8,false],[100,100,7,0,true],[100,0,12,8,false],[100,90,12,10,true],[100,89.9,12,10,false]]){const f=Fit54.plan(w,r,s,lim);assert.equal(!!f,ok);if(f)assert.equal(f.x,f.y);}
assert.equal(Fit54.candidate({source:'31/08/2026',text:'30/11/2026'},107.63,100.76,true),null);
console.log(JSON.stringify({unit:'bounds and scope',pass:true}));
})().catch(e=>{console.error(e);process.exitCode=1});
