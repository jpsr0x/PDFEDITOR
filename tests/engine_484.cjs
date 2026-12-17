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
(async()=>{const {default:mu}=await loadLocalMuPDF(); const cases=[['base','ALFA','BETA',true],['segundo','ALFA','BETA',true],['scan','ALFA','BETA',true],['base','ALFA','BETA',false],['segundo','ALFA','BETA',false],['base','25/08/2026','25/10/2026',true],['base','LOTE ALFA 2026','LOTE OMEGA CON TEXTO MUCHO MAS LARGO PARA DETECTAR DESBORDE 2026',true],['type0','Proyecto Hermes CMS','Proyecto ultra CMS',true],['base','PATO','PASO',true],['type0-valid','Hermes','Hermer',true],['nfd','Café','Cafe',true],['nbsp','UNO DOS','UNO DOS',true],['nbsp','UNO DOS','UNO SOL',true],['gap','PATO','P',true,false],['encrypted','ALFA','BETA',true],['signed','ALFA','BETA',true],['base','ZZZ-NO-EXISTE','OK',true]];
const expected=[[4,4,false],[2,2,false],[0,0,true],[6,0,true],[3,0,true],[2,1,false],[1,0,true],[1,0,true],[1,1,false],[1,1,false],[1,1,false],[1,1,false],[1,1,false],[1,1,false],[4,0,true],[1,0,true],[0,0,true]];
const caseIssues={3:'DESBORDE',4:'DESBORDE',6:'DESBORDE',7:'GLIFO_NO_VISIBLE',13:'TEXT_GAP_REVIEW',14:'ENCRYPTED_BLOCK',15:'SIGNED_BLOCK'};
const assert=require('node:assert/strict');
for(const [idx,[f,find,repl,cs,whole=true]] of cases.entries()){const bytes=fs.readFileSync(path.join(fixtures,`benchmark-${f}.pdf`)); const file=new Blob([bytes]);element('matchCase').checked=cs;const d=mu.Document.openDocument(bytes,'application/pdf');let candidates=0;for(let i=0;i<d.countPages();i++){const p=d.loadPage(i); candidates+=extractLines(p,true).reduce((n,l)=>n+findMatches(l.text,compilePairs([{find,repl}],whole,cs)).length,0);p.destroy()}d.destroy();try{const result=await processFile({name:f,file},[{find,repl}],whole,cs,false,null);const out=Buffer.from(await result.blob.arrayBuffer());console.log(JSON.stringify({f,find,repl,cs,candidates,matches:result.matches,status:result.verification.status,issues:result.verification.pages,unchanged:bytes.equals(out)}));assert.deepEqual([candidates,result.matches,bytes.equals(out)],expected[idx]);if(caseIssues[idx])assert.ok(result.verification.pages.some(n=>n.code===caseIssues[idx]),caseIssues[idx]);if(process.env.OUT)fs.writeFileSync(path.join(process.env.OUT,`${f}-${cases.findIndex(c=>c[0]===f&&c[1]===find&&c[2]===repl&&c[3]===cs)}.pdf`),out)}catch(e){console.log(JSON.stringify({f,find,error:e.stack}));process.exitCode=1;}}
const test=(id,fn)=>{try{fn();console.log(JSON.stringify({unit:id,pass:true}));}catch(e){console.log(JSON.stringify({unit:id,pass:false,error:e.message}));process.exitCode=1;}};
const search=(value,pairs,whole=true)=>findMatches(value,compilePairs(pairs,whole,true));
test('NFC offsets',()=>assert.deepEqual(search('x Cafe\u0301 y',[{find:'Café',repl:'Té'}]),[{start:2,end:7,source:'Cafe\u0301',repl:'Té'}]));
test('NBSP and multiple whitespace',()=>assert.equal(search('UNO\u00a0  DOS',[{find:'UNO DOS',repl:'TRES'}])[0].source,'UNO\u00a0  DOS'));
test('whole word',()=>assert.equal(search('ALFA ALFABETICO',[{find:'ALFA',repl:'BETA'}]).length,1));
test('overlap rejected',()=>assert.throws(()=>search('ALFA BETA',[{find:'ALFA',repl:'Z'},{find:'ALFA BETA',repl:'Y'}]),/solapadas/));
test('no cascade',()=>assert.deepEqual(search('ALFA BETA',[{find:'ALFA',repl:'BETA'},{find:'BETA',repl:'GAMA'}]).map(r=>r.repl),['BETA','GAMA']));
test('relative duplicate names',()=>{assert.doesNotThrow(()=>indexPaths([{path:'a/test.pdf'},{path:'b/test.pdf'}]));assert.throws(()=>indexPaths([{path:'a/test.pdf'},{path:'A/TEST.pdf'}]));});
const bad=path.join(fixtures,'known-invisible.pdf');
if(fs.existsSync(bad)){test('known invisible glyph output rejected',()=>{const d=mu.Document.openDocument(fs.readFileSync(bad),'application/pdf');const p=d.loadPage(0);try{const l=extractLines(p,true).find(l=>l.text.includes('ultra'));assert.ok(l);const a=l.text.indexOf('ultra');const targets=l.glyphs.filter(g=>g.offset>=a&&g.offset<a+5);const result=verifyPaintedGlyphs(p,targets,mu);assert.ok(['GLIFO_NO_VISIBLE','FUENTE_NO_VERIFICADA'].includes(result),result);}finally{p.destroy();d.destroy();}})}
// Run the real ZIP function without a browser using a writable handle substitute.
const sample=fs.readFileSync(path.join(fixtures,'benchmark-base.pdf'));
const scan=fs.readFileSync(path.join(fixtures,'benchmark-scan.pdf'));
const entries=[{path:'a/test.pdf',read:async()=>new Blob([sample])},{path:'b/test.pdf',read:async()=>new Blob([scan])}];
const results=new Map([[entries[0].path,{blob:new Blob([sample]),matches:0,edits:[],verification:{status:'unchanged',pages:[]}}],[entries[1].path,{blob:new Blob([scan]),matches:0,edits:[],verification:{status:'review',pages:[{page:1,code:'SCAN_NOT_CHECKED'}]}}]]);
const job={entries,results,total:2,changed:0,matches:0,errors:0,review:1,readFailures:0};let saved;
await makeZip46(job,entries,null,'test.zip',{createWritable:async()=>({write:async blob=>{saved=blob;},close:async()=>{}})},false);
assert.equal(job.zipStatus,'verified',job.zipIssue);assert.ok(saved);
const reopened=await JSZip.loadAsync(await saved.arrayBuffer(),{checkCRC32:true});
assert.equal(await reopened.file('a/test.pdf').async('nodebuffer').then(b=>b.equals(sample)),true);
assert.equal(await reopened.file('b/test.pdf').async('nodebuffer').then(b=>b.equals(scan)),true);
const manifest=JSON.parse(await reopened.file('Reportes/manifiesto.json').async('string'));
assert.deepEqual(manifest.map(r=>r.estado),['unmatched','review']);assert.equal(manifest.length,2);
assert.ok((await reopened.file('Reportes/manifiesto.csv').async('string')).startsWith('\ufeff'));
console.log(JSON.stringify({unit:'real ZIP: CRC, relative names, manifest and byte equality',pass:true}));
})().catch(e=>{console.error(e);process.exitCode=1});
