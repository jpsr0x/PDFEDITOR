// Diagnóstico portátil. El informe delimita la búsqueda, nunca aporta texto para escribir.
const reportFile45='diagnostico-v2.json';
const reportLimit45=24*1024*1024;
const hashText45=s=>reviewHash(new TextEncoder().encode(s));
const blobDigests45=new WeakMap();
async function fileKey45(file,salt){
 if(!file)return null;
 if(!blobDigests45.has(file))blobDigests45.set(file,await reviewHash(await file.arrayBuffer()));
 return hashText45(salt+'|pdf|'+blobDigests45.get(file));
}
async function boundReport45(){
 const r=diagnosticData();
 if(!output)return r;
 const salt=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
 const settings=await hashText45(salt+'|config|'+reviewConfig().key);
 r.schemaVersion=2;
 r.binding={salt,settings,onlySpacing:!!output.onlySpacing};
 let i=0;
 for(const result of output.results.values()){
  const d=r.documents[i++];
  d.documentKey=await fileKey45(result.blob||result.originalFile,salt);
  d.skip=!!result.notSelected;
  if(i%20===0)await yieldToPage();
 }
 r.checksum=await hashText45(JSON.stringify(r));
 return r;
}
class ReportNotice45 extends Error{}
function refuse45(reason){throw new ReportNotice45(reason+' No se aplicaron cambios.')}
function legacy45(count){
 refuse45('Informe anterior'+(count?' · '+count+' PDF':'')+'. No tiene una huella por archivo. Carga los PDF y pulsa «Realizar revisión» para comprobarlos de nuevo.');
}
async function parseReport45(file,mu){
 if(!file.size||file.size>48*1024*1024)refuse45('El archivo está vacío o supera 48 MB.');
 const bytes=new Uint8Array(await file.arrayBuffer());
 const parse=data=>{
  if(!data.length||data.length>reportLimit45)refuse45('El diagnóstico está vacío o supera 24 MB.');
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(data));
 };
 if(!/\.pdf$/i.test(file.name))return parse(bytes);
 let doc,attachments,buffer;
 try{
  doc=mu.Document.openDocument(bytes,'application/pdf');
  if(!doc.isPDF()||doc.needsPassword()||!doc.countPages())refuse45('No se puede leer este PDF.');
  attachments=doc.getEmbeddedFiles();
  const fileSpec=attachments[reportFile45];
  if(!fileSpec){
   const page=doc.loadPage(0);
   let text;
   try{
    text=page.toStructuredText();
    const front=text.asText().replace(/\s+/g,' ');
    if(/CONTROL DE PDF.*Informe de revisi[oó]n/i.test(front))legacy45(Number(front.match(/PDF PROCESADOS (\d+)/i)?.[1]));
   }finally{text?.destroy();page.destroy()}
   refuse45('Elige un informe PDF descargado con el editor. No se encontró el diagnóstico adjunto.');
  }
  buffer=doc.getEmbeddedFileContents(fileSpec);
  return parse(buffer.asUint8Array());
 }finally{
  buffer?.destroy();
  for(const f of Object.values(attachments||{}))f.destroy();
  doc?.destroy();
 }
}
const eligibleIssue45=new Set(['RULE5_PENDING','EVOLUTION_OUTSIDE_TARGET','EVOLUTION_DETAIL_CHECK']);
function pages45(d){
 const pages=new Set();
 if(d.issues.some(issue=>issue.code==="CLOCK_FORMAT_47"))return pages;
 if(d.skip||d.status!=='review'||d.group!=='review'||!Number.isSafeInteger(d.pageCount))return pages;
 for(const issue of d.issues){
  if(eligibleIssue45.has(issue.code)&&Number.isSafeInteger(issue.page)&&issue.page>0&&issue.page<=d.pageCount)
    pages.add(issue.page);
 }
 for(const issue of d.issues){
  if(/HIDDEN_TEXT_BLOCK|FONT_MISSING_47|UNSAFE_TEXT_REMOVAL|SIGNED|SCAN|OCR|MIXED_IMAGE|ADMISSION_(?!PROTECTED)|RULE5_REVERT|PROTECTED_DRIFT|FIELD_LOST|CLOCK_DRIFT|NARROW_DATE|NARROW_TEXT|OUTLINES_REVIEW|DESTINATION_DRIFT|AUDIT_INCOMPLETE/.test(issue.code)){
   if(!issue.page)pages.clear();else pages.delete(issue.page);
  }
 }
 return pages;
}
async function bind45(report,entries,config){
 if(!Array.isArray(report?.documents))refuse45('El archivo no es un diagnóstico del editor.');
 if(report.schemaVersion===1)legacy45(report.documents.length);
 if(report.schemaVersion!==2||!['4.5','4.6','4.7','4.8','4.8.1','4.8.2','4.8.3','4.8.4','4.8.5','4.8.6','4.9.0','4.9.1','4.9.2','5.0.0','5.1.0','5.2.0','5.3.0','5.4.0','5.4.1','5.5.0','5.5.1'].includes(report.appVersion)||!report.binding)refuse45('Versión de informe no compatible.');
 const {checksum,...body}=report;
 if(await hashText45(JSON.stringify(body))!==checksum)refuse45('El diagnóstico ha cambiado o está incompleto.');
 const {salt,settings,onlySpacing}=report.binding;
 if(onlySpacing||output?.onlySpacing)refuse45('El lote se preparó únicamente para ajustar espacios.');
 if(!entries.length||entries.length!==report.documents.length)refuse45('Carga los mismos PDF de salida del informe. La cantidad es diferente.');
 const legacy=['4.5','4.6','4.7'].includes(report.appVersion);
 if(legacy&&(config.sourceYear!==LEGACY_YEAR||config.targetYear!==LEGACY_YEAR))
   refuse45('El informe anterior requiere el año '+LEGACY_YEAR+' en origen y destino.');
 const key=legacy?settingsKey(config,config.manual?getPairs(config):monthlyPairs(config,true),true):config.key;
 if(config.problem||settings!==await hashText45(salt+'|config|'+key))
   refuse45('Las reglas, los años, el mes o las opciones no coinciden con las del informe.');
 const byHash=new Map(),local=output?diagnosticData():null;
 const details=d=>JSON.stringify([d.status,d.group,d.pageCount,d.issues,d.appliedReplacements,d.alignedBlocks,!!d.skip]);
 for(const d of report.documents){
  if(!Array.isArray(d.issues))refuse45('Faltan datos de verificación.');
  if(!d.documentKey){
   if(d.group==='error'&&local?.reportId===report.reportId&&d.documentKey===null)continue;
   refuse45('Falta la huella de un PDF. Revisa la importación.');
  }
  const list=byHash.get(d.documentKey)||[];
  list.push(d);
  byHash.set(d.documentKey,list);
 }
 const matched=[];
 for(const [i,e] of entries.entries()){
  const old=output?.results.get(e.path);
  if(old?.error&&!old.blob&&!old.originalFile&&report.documents[i].documentKey===null&&report.documents[i].group==='error'){
   matched.push({entry:e,old,doc:report.documents[i],pages:new Set(),file:null});
   continue;
  }
  const file=old?.blob||old?.originalFile||await e.read();
  const list=byHash.get(await fileKey45(file,salt));
  if(!list?.length)refuse45('No coinciden los PDF o el informe ya no está actualizado. Selecciona el último ZIP de salida.');
  const current=local?.documents[i];
  let index=0;
  if(current){
   const key=details({...current,skip:!!old?.notSelected});
   index=list.findIndex(d=>details(d)===key);
   if(index===-1)refuse45('Los resultados del lote cambiaron. Genera el informe de nuevo.');
  }else if(list.length>1&&list.some(d=>details(d)!==details(list[0]))){
   refuse45('Hay PDF idénticos con avisos distintos. Utiliza el lote original para distinguirlos.');
  }
  const [doc]=list.splice(index,1);
  matched.push({entry:e,old,doc,pages:pages45(doc),file});
  if(i%20===0)await yieldToPage();
 }
 return matched;
}
function restrict45(rec,pages,selected){
 const allowed=new Set(rec.rows.filter(r=>r.proposal&&pages.has(r.page)&&!r.repair&&r.iso&&
  r.iso!==r.to&&active5.has(r.kind)&&!r.tags.some(t=>['doubt','issues','history','protectedDates'].includes(t))).map(r=>r.id));
 // Una referencia vinculada nunca se edita parcialmente.
 let changed;
 do{
  changed=false;
  for(const r of rec.rows)if(allowed.has(r.id)&&r.linked?.some(id=>!allowed.has(id))){allowed.delete(r.id);changed=true}
 }while(changed);
 for(const r of rec.rows)if(r.proposal){
  if(allowed.has(r.id))selected.add(r.id);
  else{
   delete r.proposal;delete r.to;delete r.linked;
   r.tags=r.tags.filter(t=>t!=='suggest');
   if(!r.tags.includes('doubt'))r.tags.push('doubt');
   r.why='Fuera del alcance del informe o vinculada a otra fecha sin confirmar. Se conserva para revisión.';
  }
 }
}
function reconcile45(checked,items){
 const result=checked.result,v=result.verification;
 const done=new Set(items.map(t=>t.page));
 const remaining=checked.rows.filter(r=>r.proposal||r.tags.includes('doubt')||r.tags.includes('issues'));
 v.pages=v.pages.filter(n=>!['RULE5_PENDING','REPORT_REPAIR_REVIEW'].includes(n.code)||!done.has(n.page)||remaining.some(r=>r.page===n.page));
 if(!v.pages.length&&v.checkedPages===v.pageCount)v.status='verified';
 if(result.rule5){
  const findings=result.rule5.findings.slice();
  for(const page of done)addIssue43(findings,page,'REPORT_ADJUSTMENT');
  result.rule5={...result.rule5,findings,status:v.pages.some(n=>n.code==='RULE5_PENDING')?'pending':'repaired',fromReport:items.length};
 }
}
async function reviewFromReport45(file=null){
 if(busy||!file&&!output)return;
 const status=byId('readReportStatus45'),progress=byId('progress');
 clearEvolutionReview();
 setBusy(true);
 try{
  showMessage(status,'Comprobando informe, reglas y archivos…');
  const {default:mu}=await (mupdfModule??=loadLocalMuPDF());
  const report=file?await parseReport45(file,mu):await boundReport45();
  const entries=entriesNow().filter(e=>!e.directory&&isPdf(e.path)),config=reviewConfig();
  const bound=await bind45(report,entries,config);
  if(!bound.some(item=>item.pages.size)){
   showMessage(status,'Informe comprobado · '+bound.length+' PDF. No hay páginas con ajustes automáticos pendientes. Los avisos de revisión se conservan.');
   return;
  }
  const records=[],selected=new Set();
  progress.hidden=false;
  for(const [i,item] of bound.entries()){
   const {entry,old,pages}=item;
   if(i%4===0||i+1===bound.length){
    showMessage(status,'Verificando el PDF '+(i+1)+' de '+bound.length+'…');
    progress.value=100*(i+1)/bound.length;
    await yieldToPage();
   }
   if(old&&!pages.size){
    // El lote activo ya tiene sus resultados. No volver a pasar el OCR por archivos ajenos al aviso.
    records.push({entry,number:i+1,code:'A'+String(i+1).padStart(4,'0'),result:old,rows:[],count:old.verification?.pageCount||0});
    continue;
   }
   records.push(await readCandidate46(item,i,config,mu,selected));
  }
  if(config.key!==reviewConfig().key)refuse45('Las reglas cambiaron durante la lectura.');
  const notice='Regla 5 · '+rvNum(bound.filter(item=>item.pages.size).length,'PDF con avisos revisado','PDF con avisos revisados')+'. '+(selected.size?
   rvNum(selected.size,'ajuste seleccionado','ajustes seleccionados')+'. Comprueba la selección y pulsa «Aplicar ajustes del informe».':
   'Ninguna fecha pendiente cumple todas las condiciones para corregirse automáticamente.');
  evolutionReview={config,records,job:output,fromReport:true,tab:selected.size?'suggest':null,selected,query:'',offset:0,notice};
  showMessage(status,notice);
  showEvolutionReview();
 }catch(e){
  showMessage(status,e instanceof ReportNotice45?e.message:'No se pudo comprobar el informe o uno de sus PDF. No se aplicaron cambios.',true);
 }finally{progress.hidden=true;setBusy(false)}
}
byId('readReport45').addEventListener('click',()=>byId('readReportFile45').click());
byId('readReportFile45').addEventListener('change',()=>{
 const input=byId('readReportFile45'),file=input.files?.[0];
 input.value='';
 if(file)return reviewFromReport45(file);
});
byId('currentReport45').addEventListener('click',()=>reviewFromReport45());


function diagnosticData() {
  const calendar=dateConfig();
  // Allowlist technical fields. Do not serialize the job, inputs, rules or error messages.
  const report = {
    schemaVersion: 1,
    appVersion: '5.5.1',
    reportId: output?.reportId ?? null,
    ruleBlock: calendar.manual ? 'manual' : calendar.months.join(','),
    slashOrder: calendar.manual ? null : calendar.dateOrder,
    dateOrder: calendar.dateOrder,
    sourceYear: calendar.sourceYear,
    targetYear: calendar.targetYear,
    targetMonth: calendar.targetMonth,
    importIssues: [...importIssues],
    zipStatus: output?.zipStatus ?? 'not_generated',
    zipIssue: output?.zipIssue ?? null,
    documents: output ? [...output.results.values()].map((result, i) => {
      const check = result.verification;
      return {
        document: i + 1,
        group: resultGroup(result),
        status: check?.status ?? 'failed',
        pageCount: check?.pageCount ?? null,
        checkedPages: check?.checkedPages ?? 0,
        evolutionDates: check?.evolutionDates ?? null,
        attemptedReplacements: check?.attempted ?? 0,
        appliedReplacements: result.spacingOnly?0:result.matches??0,
        alignedBlocks:result.aligned||0,
        rule5:result.rule5||null,
        typography: check?.typography ?? null,
        issues: check ? check.pages.map(({page, code}) => ({page, code}))
          : [{page: result.page ?? null, code: result.code}],
      };
    }) : [],
  };
  return report;
}

async function downloadDiagnostic() {
  if(busy||(!output&&!importIssues.length))return;
  setBusy(true);
  try{
    showMessage(byId('reportStatus'),'Preparando el diagnóstico…');
    const report=await boundReport45();
    download(new Blob([JSON.stringify(report,null,2)+'\n'],{type:'application/json;charset=utf-8'}),'diagnostico-pdf.json');
    showMessage(byId('reportStatus'),'');
  }catch{showMessage(byId('reportStatus'),'No se pudo crear el diagnóstico. Comprueba el lote.',true)}
  finally{setBusy(false)}
}
