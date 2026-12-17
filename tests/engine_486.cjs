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
const expected=[[4,4,false],[2,2,false],[0,0,true],[6,6,false],[3,3,false],[2,1,false],[1,0,true],[1,0,true],[1,1,false],[1,1,false],[1,1,false],[1,1,false],[1,1,false],[1,1,false],[4,0,true],[1,0,true],[0,0,true]];
const caseIssues={3:'READING_ORDER_REVIEW',4:'READING_ORDER_REVIEW',6:'DESBORDE',7:'GLIFO_NO_VISIBLE',13:'TEXT_GAP_REVIEW',14:'ENCRYPTED_BLOCK',15:'SIGNED_BLOCK'};
const assert=require('node:assert/strict');
for(const [idx,[f,find,repl,cs,whole=true]] of cases.entries()){const bytes=fs.readFileSync(path.join(fixtures,`benchmark-${f}.pdf`)); const file=new Blob([bytes]);element('matchCase').checked=cs;const d=mu.Document.openDocument(bytes,'application/pdf');let candidates=0;for(let i=0;i<d.countPages();i++){const p=d.loadPage(i); candidates+=extractLines(p,true).reduce((n,l)=>n+findMatches(l.text,compilePairs([{find,repl}],whole,cs)).length,0);p.destroy()}d.destroy();try{const result=await processFile({name:f,file},[{find,repl}],whole,cs,false,null);const out=Buffer.from(await result.blob.arrayBuffer());console.log(JSON.stringify({f,find,repl,cs,candidates,matches:result.matches,status:result.verification.status,issues:result.verification.pages,unchanged:bytes.equals(out)}));assert.deepEqual([candidates,result.matches,bytes.equals(out)],expected[idx]);if(idx===16){assert.equal(result.verification.status,'unchanged');assert.ok(!result.verification.pages.some(n=>n.code==='EVOLUTION_OUTSIDE_TARGET'));}if(caseIssues[idx])assert.ok(result.verification.pages.some(n=>n.code===caseIssues[idx]),caseIssues[idx]);if(process.env.OUT)fs.writeFileSync(path.join(process.env.OUT,`${f}-${cases.findIndex(c=>c[0]===f&&c[1]===find&&c[2]===repl&&c[3]===cs)}.pdf`),out)}catch(e){console.log(JSON.stringify({f,find,error:e.stack}));process.exitCode=1;}}
// Existing OCR text must never be converted into a visible replacement.
for(const name of ['hidden','transparent','hidden-multipage'])for(const faithful of [true,false]){
  const bytes=fs.readFileSync(path.join(fixtures,`benchmark-${name}.pdf`));
  element('preserveOriginalDesign').checked=faithful;
  const result=await processFile({name,file:new Blob([bytes])},[{find:'ALFA',repl:'BETA'}],true,true,false,null);
  const outputBytes=Buffer.from(await result.blob.arrayBuffer());
  const unchanged=bytes.equals(outputBytes);
  assert.equal(result.matches,0);assert.ok(unchanged);
  assert.equal(result.verification.status,'failed');
  assert.ok(result.verification.pages.some(p=>p.code==='HIDDEN_TEXT_BLOCK'),JSON.stringify(result.verification));
  if(process.env.OUT)fs.writeFileSync(path.join(process.env.OUT,`${name}-${faithful}.pdf`),outputBytes);
  console.log(JSON.stringify({unit:`${name} faithful=${faithful} original protected`,pass:true}));
}
// Check the genuine processing pipeline with a synthetic OCR recognition result.
// Only the OCR recognizer is substituted; image redaction, text insertion and verification are real.
const originalScanner=scannedReplacements;
try {
  element('preserveOriginalDesign').checked=false;
  scannedReplacements=async()=>[{box:[30,20,100,50],text:'BETA',background:[1,1,1],direction:[1,0],width:70,
    style:{origin:[30,45],size:20,family:'Helvetica',bold:false,italic:false,color:[0,0,0]}}];
  const input=fs.readFileSync(path.join(fixtures,'benchmark-ocr-image.pdf'));
  const result=await processFile({name:'ocr-simulated',file:new Blob([input])},[{find:'ALFA',repl:'BETA'}],true,true,true,null);
  assert.equal(result.matches,1,JSON.stringify(result.verification));
  assert.equal(result.verification.status,'review');
  assert.ok(result.verification.pages.some(p=>p.code==='OCR_VISUAL_REVIEW'));
  assert.ok(!result.verification.pages.some(p=>p.code==='VERIFICATION_FAILED'));
  const edited=await result.blob.arrayBuffer();
  if(process.env.OUT)fs.writeFileSync(path.join(process.env.OUT,'ocr-simulated.pdf'),Buffer.from(edited));
  const out=mu.Document.openDocument(edited,'application/pdf');
  const page=out.loadPage(0);try{assert.equal(extractLines(page,true).map(l=>l.text).join(''),'BETA');}finally{page.destroy();out.destroy();}
  console.log(JSON.stringify({unit:'OCR simulated: complete processFile without source glyphs',pass:true}));
} finally {scannedReplacements=originalScanner;}
// The Type3 outline handling must remain functional after adding hidden-text checks.
for(const [name,dest,status,issue] of [['outline','IL','verified',null],['outline-missing','IL','review','OUTLINES_REVIEW'],['outline','IX','review','OUTLINES_REVIEW'],['outline-unused','IL','failed','OUTLINES_INVISIBLE']])for(const faithful of [true,false]){
  element('preserveOriginalDesign').checked=faithful;
  const bytes=fs.readFileSync(path.join(fixtures,`benchmark-${name}.pdf`));
  const result=await processFile({name,file:new Blob([bytes])},[{find:'LI',repl:dest}],true,true,false,null);
  const out=Buffer.from(await result.blob.arrayBuffer());
  assert.equal(result.verification.status,status,JSON.stringify(result.verification));
  assert.equal(result.matches,status==='verified'?1:0);
  if(issue){assert.ok(result.verification.pages.some(p=>p.code===issue));assert.ok(bytes.equals(out));}
  else if(process.env.OUT)fs.writeFileSync(path.join(process.env.OUT,`outline-${faithful}.pdf`),out);
  console.log(JSON.stringify({unit:`${name} ${dest} faithful=${faithful}`,pass:true}));
}
element('preserveOriginalDesign').checked=true;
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
// Old diagnostics remain bound to the original options and the exact PDF bytes.
{
  element('ruleBlock').value='months';
  element('monthBlocks').querySelectorAll=()=>[{value:'8'}];
  element('matchCase').checked=false; element('ocrEnabled').checked=false;
  element('alignHeader43').checked=true; element('wholeWord').checked=false;
  const config=reviewConfig();
  const key=settingsKey(config,monthlyPairs(config,true),true);
  assert.equal(await hashText45(key),'2d46f05e04e7ca22a9b4e68e18b56627faca073ca7804844817721c59be3cb43');
  const blob=new Blob([fs.readFileSync(path.join(fixtures,'benchmark-base.pdf'))]);
  const salt='synthetic-test',entry={path:'base.pdf',read:async()=>blob};
  const report={schemaVersion:2,appVersion:'4.7',binding:{salt,settings:await hashText45(salt+'|config|'+key),onlySpacing:false},documents:[{documentKey:await fileKey45(blob,salt),status:'review',group:'review',pageCount:2,issues:[{page:1,code:'EVOLUTION_OUTSIDE_TARGET'}]}]};
  report.checksum=await hashText45(JSON.stringify(report));
  assert.equal((await bind45(report,[entry],config)).length,1);
  element('wholeWord').checked=true;
  await assert.rejects(()=>bind45(report,[entry],reviewConfig()),/opciones no coinciden/);
  element('wholeWord').checked=false;
  await assert.rejects(()=>bind45(report,[{...entry,read:async()=>new Blob(['changed'])}],reviewConfig()),/No coinciden los PDF/);
  element('wholeWord').checked=true; element('ruleBlock').value='manual';
  element('monthBlocks').querySelectorAll=()=>[];
  console.log(JSON.stringify({unit:'legacy 4.7 settings hash and synthetic diagnostic binding; wrong settings/bytes rejected',pass:true}));
}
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
