// Un único ciclo por clic. Las operaciones manuales conservan su alcance anterior.
let running46=null;
function preferences46(){
 return {repair:byId('repair46').checked,zip:byId('zip46').checked};
}
function sync46(){
 const opts=preferences46(),run=byId('runBtn');
 run.setAttribute('aria-busy',String(!!running46));
 run.title=output?'Al repetir se usan los PDF originales.':'';
 run.textContent=running46?'Procesando…':'Aplicar cambios';
 for(const id of ['repair46','zip46'])byId(id).disabled=busy;
 byId('mode46').textContent=opts.repair&&opts.zip?'Automático':opts.repair||opts.zip?'Personalizado':'Manual';
 byId('flow46').hidden=!running46;







 byId('zipBtn').hidden=!output||!!running46||!!preparedArchive?.full;
 byId('outcome46').hidden=!output||!!running46||!output.flow46;
 if(!byId('outcome46').hidden){
  const flow=output.flow46, results=[...output.results.values()];
  const total=results.reduce((n,r)=>n+(r.spacingOnly?0:r.matches||0),0);
  byId('counts46').textContent=rvNum(total,'reemplazo','reemplazos')+' · '+output.changed+' de '+output.total+' PDF con cambios';
  const audit=byId('audit46');
  audit.textContent=flow.warning||(flow.checked?
    (flow.applied?'Regla 5 · '+rvNum(flow.applied,'ajuste adicional','ajustes adicionales')+' al revisar el informe.':'Regla 5 · Informe revisado sin cambios adicionales.'):'');
  audit.hidden=!audit.textContent;
  const parts=[];
  const pending=results.filter(r=>resultGroup(r)==='review').length;
  const blocked=results.filter(r=>['error','blocked'].includes(resultGroup(r))).length;
  if(pending)parts.push(rvNum(pending,'PDF para revisión','PDF para revisión'));
  if(blocked)parts.push(rvNum(blocked,'PDF bloqueado o con error','PDF bloqueados o con error'));
  const message=byId('pending46');
  message.hidden=!parts.length&&!flow.warning;
  message.textContent=parts.join(' · ')+(parts.length?'. ':'')+
   (flow.failed?'Se conservó la copia previa donde falló el ajuste.':flow.warning?'Consulta las opciones de revisión manual.':'Consulta el detalle por grupo.');
 }
}
function step46(step,message,value){
 const order=['preflight','edit','read','apply','zip'];
 for(const [i,key] of order.entries()){
  const el=byId('flow46'+key);
  el.hidden=key==='zip'?!running46.zip:key==='read'||key==='apply'?!running46.repair:false;
  el.className=key===step?'active':i<order.indexOf(step)?'done':'';
 }
 byId('runStatus').textContent=message;
 byId('progress').value=value;
}
function current46(job,config){
 if(output!==job||config.key!==reviewConfig().key)throw Error('El lote o las reglas cambiaron durante el proceso.');
}
// Comparte las garantías de lectura y las mismas propuestas que el lector manual.
async function readCandidate46(item,i,config,mu,selected){
 const {entry,old,doc,pages,file:input}=item;
 const rec=await reviewRecord({...entry,read:async()=>input},i+1,old,config,mu);
 rec.entry=entry;
 rec.reportPages=pages;
 if(pages.size&&rec.count!==doc.pageCount)refuse45('La cantidad de páginas no coincide con el informe.');
 restrict45(rec,pages,selected);
 return rec;
}
async function autoReview46(job,pdfs,config){
 const flow=job.flow46;
 step46('read','Preparando el informe del lote…',55);
 await yieldToPage();
 current46(job,config);
 const report=await boundReport45();
 step46('read','Comprobando los PDF y las reglas del informe…',60);
 const bound=await bind45(report,pdfs,config);
 current46(job,config);
 const targets=bound.map((item,i)=>({item,i})).filter(({item})=>item.pages.size);
 flow.checked=true;
 step46('apply',targets.length?'Revisando fechas pendientes…':'Sin ajustes pendientes del informe.',64);
 if(!targets.length)return;
 const {default:mu}=await (mupdfModule??=loadLocalMuPDF());
 const replacements=new Map();
 for(const [index,{item,i}] of targets.entries()){
  const {entry,old}=item;
  step46('apply','Verificando pendientes · PDF '+(index+1)+' de '+targets.length+'…',
   64+(running46.zip?16:35)*index/targets.length);
  await yieldToPage();
  try{
   const selected=new Set();
   const rec=await readCandidate46(item,i,config,mu,selected);
   if(rec.readIssue)throw Error('No se pudo verificar el PDF.');
   const items=rec.rows.filter(r=>r.proposal&&selected.has(r.id));
   if(!items.length)continue;
   if(items.some(r=>r.linked?.some(id=>!selected.has(id))))throw Error('Grupo de fechas incompleto.');
   const checked=await reviewOneSelection(rec,items,config,mu);
   const next=checked.result;
   // El paso de selección ya comprueba su entrada. Comparar también contra el original del lote.
   const source=await readFields5(await (old.originalFile||item.file).arrayBuffer(),mu);
   const target=await readFields5(await next.blob.arrayBuffer(),mu);
   const audit=inspect5(source,target,next,config,{review:{items}});
   const unresolved=items.some(t=>!target.rows.some(r=>r.page===t.page&&r.kind===t.kind&&r.iso===t.to&&!r.why&&rvHit(r.box,t.box)));
   if(unresolved)throw Error('El resultado no coincide con la sugerencia.');
   if(audit.problems.length||next.verification.checkedPages!==source.pages)throw Error('Comprobación final incompleta.');
   reconcile45(checked,items);
   replacements.set(entry.path,next);
   flow.applied+=items.length;
  }catch{
   // Un fallo en un PDF no descarta el trabajo comprobado en los demás.
   const pages=old.verification.pages.slice(),findings=[...(old.rule5?.findings||[])];
   for(const page of item.pages){
    addIssue43(pages,page,'REPORT_REPAIR_REVIEW');
    addIssue43(findings,page,'REPORT_REPAIR_REVIEW');
   }
   const rule5={...old.rule5,findings,status:'pending'};
   replacements.set(entry.path,{...old,rule5,verification:{...old.verification,status:'review',pages},
    retryMessage:'Se conservó la copia anterior porque el ajuste no superó la comprobación'});
   flow.failed++;
  }
 }
 current46(job,config);
 for(const [path,result] of replacements)job.results.set(path,result);
}
async function finish46(job,pdfs,config){
 const flow=job.flow46={checked:false,applied:0,failed:0,warning:''};
 if(running46.repair){
  try{await autoReview46(job,pdfs,config)}
  catch{
   flow.applied=0;flow.failed=0;flow.checked=false;
   flow.warning='No se pudo verificar el informe. Se conservaron los resultados de la primera pasada.';
  }
 }
 refreshResults(job);
 const status=byId('runStatus');
 if(flow.warning||job.readFailures){
  status.textContent=job.readFailures?'Hay archivos ilegibles. Revisa el lote antes de descargar.':'La descarga automática se detuvo para que revises los resultados.';
 }else if(running46.zip){
  current46(job,config);
  step46('zip','Preparando el ZIP con las copias finales…',80);
  await yieldToPage();
  await makeZip46(job,job.entries,null,'PDF-reemplazados.zip',null,true);
 }else{
  byId('progress').value=100;
  status.textContent='Proceso terminado. Puedes revisar los resultados o descargar el ZIP.';
 }
}
for(const id of ['repair46','zip46'])byId(id).addEventListener('change',sync46);


async function previewBatch(){
 if(busy)return;
 const entries=entriesNow().filter(e=>!e.directory&&isPdf(e.path)),pairs=getPairs();
 if(!entries.length||!pairs.length)return;
 clearPlan53();
 const key=reviewConfig(pairs).key;
 const flags=['wholeWord','matchCase','ocrEnabled'].map(id=>byId(id).checked);
 setBusy(true);
 const flow=startFlow50('preview',entries.length);let message='No se pudo completar el preanálisis.';
 try{
   flow.transition('preflight');
   activePreflightCache49=createPreflightCache49(flow.snapshot().policy.maxGlyphs,flow.snapshot().policy.maxPages);
   const scan=await scanBatch49(entries,pairs,flags,(i,n)=>{byId('runStatus').textContent=`Escaneando ${i+1} de ${n}…`;},flow);
   flow.check();renderPreflight49(scan);
   if(scan.results.size!==entries.length||key!==reviewConfig(pairs).key)throw Error("Plan incompleto o configuración modificada");
   preparedPlan53={entries:[...entries],key,scan,cache:activePreflightCache49};flow.transition('done');
   message=byId('previewBatchBox').dataset.summary55;
 }catch(e){clearPlan53();const cancelled=e instanceof Cancelled50;flow.transition(cancelled?'cancelled':'failed');if(cancelled)message='Preanálisis cancelado. No se ha editado ningún PDF.';}
 finally{if(!preparedPlan53)activePreflightCache49?.clear();activePreflightCache49=null;closeFlow50(flow);setBusy(false);byId('runStatus').textContent=message;}
}

async function runBatch(onlySpacing=false) {
  const previousJob=onlySpacing?output:null;
  if (busy || dateConfig().yearError) return;
  const entries = entriesNow();
  const pdfs = entries.filter(entry => !entry.directory && isPdf(entry.path));
  const pairs = onlySpacing?[]:getPairs();
  if (!pdfs.length || !onlySpacing&&!pairs.length) return;
  if(!onlySpacing&&!planCurrent53(pdfs,pairs))return;
  const approved=onlySpacing?null:preparedPlan53;
  preparedPlan53=null; // transferir los Blobs sin vaciarlos al limpiar el estado visual
  invalidateOutput();
  const config=reviewConfig(pairs);
  running46=onlySpacing?null:preferences46();
  // Las listas de texto libre sin fechas siguen su flujo ordinario, incluida la exportación.
  if(running46&&(config.problem||!config.rules.size))running46.repair=false;
  setBusy(true);
  const progress=byId('progress');
  progress.value=0;
  progress.hidden=false;
  if(running46)step46('preflight','Analizando el lote completo sin editar…',0);
  const job = {entries, results: new Map(), total: pdfs.length, matches: 0, changed: 0, errors: 0, readFailures: 0,
    verified: 0, review: 0, zipStatus: 'not_generated', zipIssue: null};
  job.onlySpacing=onlySpacing;
  const flags = ['wholeWord', 'matchCase', 'ocrEnabled'].map(id => byId(id).checked);
  let scan=null,cancelled=false;
  const flow=startFlow50(onlySpacing?'spacing':'batch',pdfs.length);
  try {
    if(!onlySpacing){
      flow.transition('preflight');
      activePreflightCache49=approved.cache;
      scan=approved.scan;
      for(const r of scan.results.values()){flow.recordScan(r);flow.check();}
      renderPreflight49(scan,byId('previewBatchBox').open);
      job.preflight=scan.results;
      step46('edit','Preanálisis terminado. Aplicando y verificando copias…',20);
    }
    flow.check();flow.transition('edit');
    for (const [index, entry] of pdfs.entries()) {
      byId('runStatus').textContent = `Procesando PDF ${index + 1} de ${pdfs.length}…`;
      await flow.checkpoint();
      let result;
      let file;
      try {
        const prior=previousJob?.results.get(entry.path);
        file = prior?.blob || scan?.files.get(entry.path) || await entry.read();
        if(prior?.error||prior?.verification?.status==='failed')result=prior;
        else if(scan?.results.get(entry.path)?.error){
          result={error:'Preanálisis incompleto. Se conserva el original.',readFailed:false,matches:0,blob:file,code:'PREFLIGHT_INCOMPLETE',page:null};
        }else if(scan&&action53(scan.results.get(entry.path))==='preserve'){
          const r=scan.results.get(entry.path);
          const note=r.notes[0];
          result=safetyOriginal({name:entry.path,file},note?.code||'PREFLIGHT_INCOMPLETE',r.pages,note?.page||null);
        }else {
          result = await processFile({name: entry.path, file},pairs,...flags,onlySpacing?{onlySpacing:true}:null);
          if(prior){
            if(result.verification.status==='failed'){prior.retryMessage='No se pudo verificar el ajuste de espacios. Se conserva la copia previa';result=prior;}else if(!result.matches&&!result.verification?.pages.length)result=prior;
            else {
              try {await combineCorrections(prior,result,true);}
              catch {
                prior.retryMessage='El ajuste final no superó la comparación con el original. Se conserva la copia previa';
                result=prior;
              }
            }
          }
        }
      } catch (error) {
        const readFailed = !file || ['EncodingError', 'NotReadableError', 'NotFoundError'].includes(error?.name);
        result = {error: readError(error) || 'No se pudo procesar este PDF', readFailed, matches:0,
          blob: readFailed ? null : file,
          code: diagnosticIssue(error, readFailed ? 'FILE_READ_ERROR' : 'PROCESSING_FAILED'),
          page: Number.isInteger(error?.pageNumber) && error.pageNumber > 0 ? error.pageNumber : null};
      }
      activePreflightCache49?.release(file);
      scan?.files.delete(entry.path);
      job.results.set(entry.path,result);
      flow.recordResult(resultGroup(result));flow.check();
      const limit=running46?.repair?55:running46?.zip?80:100;
      progress.value=scan?20+(index+1)*(limit-20)/pdfs.length:(index+1)*limit/pdfs.length;
    }
    if(activePreflightCache49){job.preflightCache=activePreflightCache49.stats();flow.recordCache(job.preflightCache);}
    flow.check();flow.transition('finalize');
    job.reportId=crypto.getRandomValues(new Uint32Array(1))[0].toString(16).padStart(8,'0').toUpperCase();
    output=job;
    if(running46)await finish46(job,pdfs,config);
    else{
      refreshResults(job);
      byId('runStatus').textContent=resultSummary(job);
    }
    const finalCounts={};for(const r of job.results.values()){const group=resultGroup(r);finalCounts[group]=(finalCounts[group]||0)+1;}
    flow.recordFinal(finalCounts,job.zipStatus);flow.transition('done');
  }catch(e){
    cancelled=e instanceof Cancelled50;flow.transition(cancelled?'cancelled':'failed');
    if(output===job)refreshResults(job);
    byId('runStatus').textContent='No se pudo completar el proceso. Revisa los resultados antes de exportar.';
  }finally{
    if(scan){for(const file of scan.files.values())activePreflightCache49?.release(file);scan.files.clear();}
    activePreflightCache49?.clear();
    if(activePreflightCache49)flow.recordCache(activePreflightCache49.stats());
    activePreflightCache49=null;
    closeFlow50(flow);
    running46=null;
    byId('resultList').hidden=!output;
    progress.hidden=true;
    setBusy(false);
    if(cancelled)byId('runStatus').textContent='Lote cancelado. No se exportaron copias; los originales siguen intactos.';
    else if(flow.snapshot().stage==='failed')byId('runStatus').textContent='No se pudo completar el proceso. Revisa los resultados antes de exportar.';
  }
}

async function downloadBatch(state) {
  if (busy || !output) return;
  const job = output;
  const entries = state ? job.entries.filter(entry => {
    const outcome = job.results.get(entry.path);
    return outcome && resultGroup(outcome) === state;
  }) : job.entries;
  if (!entries.length) return;
  clearPreparedZip();
  const archiveName = state ? resultGroups[state][1] : 'PDF-reemplazados.zip';
  // Request the save destination while the click still has browser user activation.
  let saveHandle = null;
  if (typeof window.showSaveFilePicker === 'function') {
    try {
      saveHandle = await window.showSaveFilePicker({suggestedName: archiveName,
        types: [{description:'Archivo ZIP', accept:{'application/zip':['.zip']}}]});
    } catch (error) {
      if (error?.name === 'AbortError') return;
      // Continue with the visible manual-download fallback.
    }
  }
  if (busy || output!==job) return;
  setBusy(true);
  const progress=byId('progress');
  progress.hidden=false;
  progress.value=0;
  byId('runStatus').textContent='Preparando el ZIP…';
  const pdfEntries=entries.filter(e=>!e.directory&&isPdf(e.path));
  const flow=startFlow50('export',pdfEntries.length);
  try{
    flow.transition('finalize');
    const ok=await makeZip46(job,entries,state,archiveName,saveHandle,false);
    const counts={};for(const e of pdfEntries){const result=job.results.get(e.path);if(result){const group=resultGroup(result);counts[group]=(counts[group]||0)+1;}}
    flow.recordFinal(counts,ok?'verified':'failed');flow.transition('done');
  }catch{flow.transition('failed');byId('runStatus').textContent='No se pudo preparar el ZIP. Se conservan los resultados.';}
  finally{closeFlow50(flow);progress.hidden=true;setBusy(false)}
}

async function makeZip46(job,entries,state,archiveName,saveHandle,auto){
  const progress=byId('progress');
  let failureCode = 'ZIP_BUILD_FAILED';
  try {
    const zip = new JSZip();
    const roots = new Set(entries.map(entry=>entry.path.split('/')[0].toLowerCase()));
    let reports = 'Reportes';
    for (let n=2; roots.has(reports.toLowerCase()); n++) reports = 'Reportes ('+n+')';
    zip.folder(reports);
    const reportEntries = [{path:reports,directory:true}];
    let processed=0;
    for (const entry of entries) {
      progress.value=(auto?80:0)+(auto?10:50)*++processed/entries.length;
      if (entry.directory) {
        zip.folder(entry.path);
        continue;
      }
      const result = job.results.get(entry.path);
      let blob = result?.blob;
      if (!blob) {
        try {
          blob = await entry.read();
        } catch (error) {
          failureCode = 'ZIP_SOURCE_READ_FAILED';
          throw new Error(`${entry.path} · ${readError(error) || 'Error de lectura'}`);
        }
      }
      zip.file(entry.path, blob, {date: entry.date ?? new Date(), createFolders: true});
      if (result?.edits?.length) {
        byId('runStatus').textContent='Generando imágenes de antes y después · '+processed+' de '+entries.length+'…';
        await addChangeImages(zip,reports+'/'+entry.path,result,reportEntries);
      }
    }
    const manifest=entries.filter(e=>!e.directory&&isPdf(e.path)).map(e=>{
      const r=job.results.get(e.path);
      return {ruta:e.path,estado:r?resultGroup(r):'no_procesado',aplicados:r?.matches||0,
        comprobacion:r?.verification?.status||'error',motivos:[...new Set([r?.code,...(r?.verification?.pages||[]).map(n=>n.code)].filter(Boolean))]};
    });
    const csvCell=v=>{let s=String(v);if(/^[=+@\-\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
    const csv='\ufeff'+['ruta;estado;aplicados;comprobacion;motivos',...manifest.map(r=>[r.ruta,r.estado,r.aplicados,r.comprobacion,r.motivos.join('|')].map(csvCell).join(';'))].join('\r\n');
    for(const [name,data] of [['manifiesto.json',JSON.stringify(manifest,null,2)],['manifiesto.csv',csv]]){
      const path=reports+'/'+name;zip.file(path,data);reportEntries.push({path,directory:false});
    }
    byId('runStatus').textContent='Generando el ZIP…';
    const archive = await zip.generateAsync({type:'blob',compression:'STORE'},
      meta=>{progress.value=(auto?90:50)+(auto?8:46)*meta.percent/100});
    byId('runStatus').textContent = 'Verificando el contenido y las rutas del ZIP…';
    await yieldToPage();
    failureCode = 'ZIP_INTEGRITY_FAILED';
    const reopened = await JSZip.loadAsync(await archive.arrayBuffer(), {checkCRC32: true});
    const expectedEntries = [...entries,...reportEntries];
    const expected = new Map([...indexPaths(expectedEntries).values()].map(path => [`${path}/`, true]));
    for (const entry of expectedEntries) {
      if (!entry.directory) expected.set(entry.path, false);
    }
    const packaged = Object.values(reopened.files);
    if (packaged.length !== expected.size || packaged.some(item => expected.get(item.name) !== item.dir)) {
      failureCode = 'ZIP_STRUCTURE_MISMATCH';
      throw new Error('El ZIP no coincide con la estructura original.');
    }
    progress.value=100;
    if (!state) {
      job.zipStatus = 'verified';
      job.zipIssue = null;
    }
    if (saveHandle) {
      const writable = await saveHandle.createWritable();
      await writable.write(archive);
      await writable.close();
      byId('runStatus').textContent = `${resultSummary(job)} ${state ? 'ZIP del grupo' : 'ZIP completo'} verificado y guardado.`;
    } else if(auto){
      // Una descarga por lote. Si el navegador la bloquea, el enlace usa el mismo ZIP ya verificado.
      offerZipDownload(archive,archiveName,true,true);
      let requested=false;
      try{download(archive,archiveName);requested=true}catch{}
      byId('runStatus').textContent=requested?resultSummary(job)+' ZIP verificado. Si la descarga no comienza, pulsa «Guardar ZIP».':resultSummary(job)+' ZIP verificado. Pulsa «Guardar ZIP» para descargarlo.';
    } else {
      offerZipDownload(archive, archiveName,false,!state);
      byId('runStatus').textContent = `${resultSummary(job)} ZIP verificado y preparado. Pulsa «Guardar ZIP preparado» para descargarlo.`;
    }
    return true;
  } catch (error) {
    if (!state) {
      job.zipStatus = 'failed';
      job.zipIssue = failureCode;
    }
    byId('runStatus').textContent='No se pudo generar el ZIP. Se conservaron los resultados. Puedes reintentar la descarga o descargar por grupos.';
    return false;
  }
}
