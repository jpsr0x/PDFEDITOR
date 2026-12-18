// Control posterior. Las instantáneas de campos nunca se exportan al diagnóstico.
// La revisión y el motor comparten los campos que nunca son destinos de edición.
const fixed5=new Set(['admission','birth','history','context','visit']);
const active5=new Set(['last','session','main','note']);
async function readFields5(bytes,mu){
 const pauseIfNeeded = makePagePause();
 const doc=mu.Document.openDocument(bytes,'application/pdf'),rows=[];
 try{
  for(let page=1;page<=doc.countPages();page++){
   await pauseIfNeeded();
   const p=doc.loadPage(page-1);
   try{
    const lines=extractLines(p,true);
    const fields=reviewFields(lines,page,rvOrder());
    for(const f of fields){
     if(!fixed5.has(f.kind)&&!active5.has(f.kind))continue;
     const {kind,raw,iso,why,clock,box,y,label}=f;
     const glyph=f.glyphs.find(g=>g.char.trim());
     rows.push({page,kind,raw,iso,why,clock,box,y,label,style:glyph?[glyph.fontName,glyph.size.toFixed(2),...glyph.color]:[]});
    }
   }finally{p.destroy()}
  }
  return {rows,pages:doc.countPages()};
 }finally{doc.destroy()}
}
// Una coincidencia textual no autoriza un cambio de fecha por sí sola.
function dateLike45(value){
 const s=rvText(value||'');
 return /\d/.test(s)&&(/(?:\d\s*[-./‐‑‒–—−⁄∕]\s*\d|\d{1,4}\s+\d{1,2}\s+\d{1,4})/.test(s)||
   /\b(?:ene|feb|mar|abr|may|jun|jul|ago|sep|set|oct|nov|dic)[a-z]*\b/.test(s));
}
function checkBoundaries45(fields,rows){
 for(const row of rows){
  const index=new Map();
  row.map.forEach((g,i)=>{if(g)index.set(g,i)});
  for(const field of fields){
   if(!active5.has(field.kind)||field.why||!field.glyphs.length)continue;
   const a=index.get(field.glyphs[0]),b=index.get(field.glyphs.at(-1));
   if(a===undefined||b===undefined)continue;
   const left=row.text.slice(0,a),right=row.text.slice(b+1);
   if(/[\p{L}\d_#]$|[\p{L}\d][./-]$/u.test(left)||!/^\d{1,2}:\d\d/.test(right)&&/^(?:[\p{L}\d_#]|[./-][\p{L}\d])/u.test(right)||
      /\b(?:factura|codigo|orden|vencimiento|firma|serie|emision|referencia|autorizacion|impresion|anterior|previa|historica|antecedentes?)\b/.test(left.split('|').at(-1))){
    field.why='La fecha está unida a un identificador o a otra referencia.';
   }
  }
 }
 return fields;
}
function filterDates45(lines,page,runs,notes,config){
 if(!runs.length)return runs;
 const fields=reviewFields(lines,page,config.order);
 const dates=new Set();
 for(const row of mappedRows(lines,true)){
  for(const t of reviewDateParser.tokens(row.text,config.order))
   for(const g of row.map.slice(t.from,t.to))if(g)dates.add(g);
 }
 return runs.filter(r=>{
  const overlap=fields.filter(f=>r.glyphs.some(g=>f.glyphs.includes(g)));
  // protectBlocks43 bloquea estos glifos. El control de ingreso necesita conocer el intento.
  if(overlap.some(f=>fixed5.has(f.kind)))return true;
  if(!overlap.length&&!r.glyphs.some(g=>dates.has(g))&&!dateLike45(r.source)&&!dateLike45(r.text))return true;
  const f=overlap.length===1?overlap[0]:null;
  const stop=code=>{addIssue43(notes,page,code);return false};
  if(!f||!active5.has(f.kind))return stop('DATE_SCOPE_REVIEW');
  if(f.iso&&!sourceDate(config,f.iso))return stop('HISTORICAL_DATE_REVIEW');
  if(!f.iso||f.why)return stop(f.why?.includes('primera cifra')?'EVOLUTION_DATE_AMBIGUOUS':'INVALID_CALENDAR_DATE');
  if(f.kind==='note'){
   const anchor=fields.slice(0,fields.indexOf(f)).reverse().find(t=>rvHeading(t)||t.kind==='history');
   if(!anchor||anchor.kind==='history'||anchor.why||anchor.iso!==f.iso)return stop('EVOLUTION_DETAIL_CHECK');
  }
  const spans=f.glyphs.filter(g=>g.char.trim());
  if(!spans.length||!spans.every(g=>r.glyphs.includes(g))||
    !r.glyphs.every(g=>!g.char.trim()||spans.includes(g)||spans.some(t=>t.char===g.char&&Math.abs(t.origin[0]-g.origin[0])<.8&&Math.abs(t.origin[1]-g.origin[1])<.8)))
    return stop('DATE_SCOPE_REVIEW');
  const dest=reviewRuleDate(r.text,config.order),rule=rvMatch(config,f);
  if(config.problem||!dest?.iso||dest.why||dest.raw.trim()!==r.text.trim()||
     !rule.to||rule.to!==dest.iso||rule.to===f.iso)return stop('DATE_SCOPE_REVIEW');
  return true;
 });
}

function inspect5(source,target,result,config,correction){
 const problems=[],pending=[],notes=result.verification.pages;
 const warn=(f,code)=>addIssue43(problems,f.page,code);
 if(source.pages!==target.pages)warn({page:1},'PAGE_COUNT_CHANGED');
 const remaining=new Set(target.rows);
 for(const f of source.rows){
  const protectedField=fixed5.has(f.kind);
  const touched=result.edits.some(e=>!e.layout&&e.page===f.page&&rvHit(e.box,f.box));
  const choices=target.rows.filter(t=>remaining.has(t)&&f.kind===t.kind&&t.page===f.page&&Math.abs(t.y-f.y)<3&&Math.abs(t.box[0]-f.box[0])<(protectedField?1:38));
  choices.sort((a,b)=>Math.abs(a.box[0]-f.box[0])-Math.abs(b.box[0]-f.box[0]));
  const g=choices[0]; if(g)remaining.delete(g);
  if(protectedField){
   if(!g||f.iso!==g.iso||f.raw!==g.raw||f.clock!==g.clock||JSON.stringify(f.style)!==JSON.stringify(g.style))warn(f,'PROTECTED_DRIFT');
   continue;
  }
  if(!g){if(f.iso&&!f.why||correction?.review)warn(f,'FIELD_LOST');continue}
  if(correction?.review&&!touched&&(g.raw!==f.raw||g.iso!==f.iso||g.clock!==f.clock))warn(f,'FIELD_LOST');
  if(f.clock&&f.clock!==g.clock)warn(f,'CLOCK_DRIFT');
  if(correction?.onlySpacing){
   if(f.iso!==g.iso)warn(f,'FIELD_LOST');
   continue;
  }
  const selected=correction?.review?.items.find(t=>t.page===f.page&&rvHit(t.box,f.box));
  const rule=selected?{to:selected.to,text:selected.proposal}:config&&!config.problem&&f.iso&&!f.why?rvMatch(config,f):null;
  if(touched&&rule?.to&&(rule.to!==g.iso||g.why))warn(f,'DESTINATION_DRIFT');
  if(!touched&&f.iso&&f.iso!==g.iso)warn(f,'FIELD_LOST');
  if(!correction?.review&&rule?.to&&f.iso===g.iso&&rule.to!==f.iso&&!g.why&&!touched&&
     (!correction?.pages?.size||correction.pages.has(f.page))&&
     !correction?.edits?.some(e=>e.page===f.page&&!e.layout&&rvHit(e.box,f.box))&&
     !notes.some(n=>(!n.page||n.page===f.page)&&!['EVOLUTION_OUTSIDE_TARGET','EVOLUTION_DETAIL_CHECK','ADMISSION_PROTECTED'].includes(n.code))&&
     ['last','main','session'].includes(f.kind)){
    pending.push({...f,proposal:rule.text,to:rule.to,sourceISO:f.iso});
  }
 }
 for(const t of remaining)if(fixed5.has(t.kind))warn(t,'PROTECTED_DRIFT');
 for(const n of admissionChecks43(target.rows,null).warnings)if(result.matches)warn(n,n.code);
 return {problems,pending};
}
function retryRuns5(lines,page,runs,repair){
 const fields=reviewFields(lines,page,rvOrder());
 const locked=new Set(fields.filter(f=>fixed5.has(f.kind)).flatMap(f=>f.glyphs));
 const safe=runs.filter(r=>!r.glyphs.some(g=>locked.has(g)));
 const items=repair.items.filter(f=>f.page===page&&!safe.some(r=>r.glyphs.some(g=>rvHit(f.box,glyphBox(g.quad)))));
 if(items.length){
  const more=reviewReplacements(lines,page,{items,config:repair.config});
  for(const run of more)if(readyStyle47(run)&&!run.glyphs.some(g=>locked.has(g)))safe.push(run);
 }
 return safe;
}
function safetyOriginal(entry,code,pageCount=0,page=null,geometry=null) {
 return {name:entry.name,originalFile:entry.file,blob:entry.file,edits:[],matches:0,aligned:0,
  verification:{status:'failed',pageCount,checkedPages:0,attempted:0,pages:[{page,code,...(geometry?{geometry}:{})}],typography:{originalFont:0,substituteFont:0,clearance:0,narrow:0}}};
}
// An unrelated manual text rule must not audit the document against a target month.
// The protected-date checks and calendar rules remain active regardless.
function auditsDestination(pairs, correction) {
  return byId('ruleBlock').value!=='manual' || !!correction?.review ||
    pairs.some(p=>dateLike45(p.find)||dateLike45(p.repl));
}
async function processFile(entry,pairs,wholeWord,matchCase,ocrEnabled,correction){
 const args=[entry,pairs,wholeWord,matchCase,ocrEnabled];
 let first,recovered=null;
 try{first=await processPass5(...args,correction)}
 catch(error){
  if(error.safetyCode)return safetyOriginal(entry,error.safetyCode,error.pageCount||0,error.pageNumber,error.geometry);
  if(!error.fragment47&&!error.font47&&!error.outline)throw error;
  recovered={page:error.pageNumber||1,code:error.outline?'OUTLINES_REVIEW':error.font47?'FONT_MISSING_47':'UNSAFE_TEXT_REMOVAL'};
  if(error.fragment47){
   try{first=await processPass5(...args,{...correction,fragments47:true,wasCorrection47:!!correction})}
   catch(second){if(second.safetyCode)return safetyOriginal(entry,second.safetyCode,second.pageCount||0,second.pageNumber,second.geometry);if(!second.fragment47&&!second.font47)throw second;recovered={page:second.pageNumber||1,code:second.font47?'FONT_MISSING_47':'UNSAFE_TEXT_REMOVAL'}}
  }
  if(!first){
   const {default:mu}=await mupdfModule,bytes=await entry.file.arrayBuffer();
   const source=await readFields5(bytes,mu);
   const verification={status:'review',checkedPages:0,pageCount:source.pages,attempted:0,pages:[recovered],typography:{originalFont:0,substituteFont:0,clearance:0,narrow:0}};
   await auditTargetDates(bytes,verification,mu,auditsDestination(pairs,correction));
   return {name:entry.name,originalFile:entry.file,blob:entry.file,edits:[],matches:0,aligned:0,verification,
    rule5:{status:'pending',attempts:error.fragment47?2:1,checkedPages:source.pages,protectedCount:source.rows.filter(f=>fixed5.has(f.kind)).length,findings:[recovered]}};
  }
 }
 let tries47=2;
 if(recovered&&first.verification.status==='failed'&&first.verification.pages.some(t=>t.code==='PIXELS_OUTSIDE_TARGET_CHANGED')){
  tries47++;
  try{first=await processPass5(...args,{...correction,fragments47:true,calibrate47:true,wasCorrection47:!!correction})}catch{}
 }
 const v=first.verification;
 if(v.pages.some(n=>['SIGNED_BLOCK','ENCRYPTED_BLOCK','PAGE_RASTER_LIMIT','DESBORDE','GLIFO_NO_VISIBLE','FUENTE_NO_VERIFICADA','HIDDEN_TEXT_BLOCK','STRUCTURE_CHANGED'].includes(n.code)))return first;
 if(v.pages.some(n=>n.code==='CLOCK_FORMAT_47')){
   first.rule5={status:'pending',attempts:1,checkedPages:0,protectedCount:0,findings:v.pages.filter(n=>n.code==='CLOCK_FORMAT_47')};
   return first;
 }
 const audit={status:'checked',attempts:1,checkedPages:0,protectedCount:0,findings:[]};
 if(recovered){audit.attempts=tries47;audit.status=first.matches&&v.status!=='failed'?'repaired':'pending';audit.findings=[recovered]}
 first.rule5=audit;
 const fail=(reason,page=1)=>{
  const notes=v.pages.slice();
  for(const f of audit.findings) addIssue43(notes,f.page,f.code);
  addIssue43(notes,page,reason);
  audit.status='reverted';
  return {...first,blob:entry.file,edits:[],matches:0,aligned:0,spacingOnly:false,
   verification:{...v,status:'failed',pages:notes,typography:{originalFont:0,substituteFont:0,clearance:0,narrow:0}}};
 };
 try{
  const {default:mu}=await mupdfModule;
  const original=await entry.file.arrayBuffer();
  const source=await readFields5(original,mu);
  const config=correction?.review?.config||(pairs.length?reviewConfig(pairs):null);
  audit.protectedCount=source.rows.filter(f=>fixed5.has(f.kind)).length;
  // El mismo Blob es inmutable. Una salida escrita siempre se vuelve a leer.
  const inspect=async r=>inspect5(source, r.blob===entry.file ? source :
    await readFields5(await r.blob.arrayBuffer(),mu),r,config,correction);
  let check;
  try{check=await inspect(first)}
  catch{check={problems:[{page:null,code:'RULE5_UNREADABLE'}],pending:[]}}
  audit.checkedPages=source.pages;
  const unsafe=check.problems.length>0||v.status==='failed';
  if(!unsafe&&!check.pending.length)return first;
  audit.findings=check.problems.slice();
  if(v.status==='failed')for(const n of v.pages)addIssue43(audit.findings,n.page,n.code);
  for(const f of check.pending)addIssue43(audit.findings,f.page,'RULE5_PENDING');
  const retryAllowed=!recovered&&!v.pages.some(n=>n.code==='CLOCK_FORMAT_47')&&!v.pages.some(n=>/^(ADMISSION_AFTER|ADMISSION_CHANGE|ADMISSION_UNCLEAR|OCR_|SCAN_|MIXED_IMAGE|SIGNED_)/.test(n.code));
  if(retryAllowed){
   audit.attempts=2;
   try{
    const next=await processPass5(...args,{...correction,repair5:{config,items:check.pending,initialCorrection:!!correction}});
    if(next.verification.status!=='failed'&&next.matches){
     const final=await inspect(next);
     const preserved=first.edits.filter(e=>!e.layout).every(e=>next.edits.some(n=>!n.layout&&e.page===n.page&&rvHit(e.box,n.box)&&e.after===n.after)||
       source.rows.some(f=>fixed5.has(f.kind)&&f.page===e.page&&rvHit(f.box,e.box)));
     if(!final.problems.length&&!final.pending.length&&preserved&&next.verification.checkedPages===source.pages){
      audit.status='repaired';
      next.rule5=audit;
      return next;
     }
    }
   }catch{ /* El borrador del segundo intento nunca se exporta. */ }
  }
  if(unsafe)return fail('RULE5_REVERT',audit.findings[0]?.page||1);
  audit.status='pending';
  v.status='review';
  for(const f of check.pending)addIssue43(v.pages,f.page,'RULE5_PENDING');
  return first;
 }catch{return fail('RULE5_REVERT')}
}
function rule5Summary(job){
 const items=[...job.results.values()].filter(r=>r.rule5);
 if(!items.length)return '';
 const n=s=>items.filter(r=>r.rule5.status===s).length;
 return ' Regla 5 · '+rvNum(items.length,'comprobado','comprobados')+' · '+rvNum(n('repaired'),'reparado','reparados')+' · '+rvNum(n('reverted'),'revertido','revertidos')+' · '+rvNum(n('pending'),'pendiente','pendientes')+' de reparación.';
}

// PDFLib usa 1.7 incluso cuando solo añade texto y operadores básicos. Usar
// la tabla clásica de referencias, válida también para los PDF anteriores a
// 1.5, y conservar la versión leída. No regenerar apariencias de formularios.
async function saveTextChanges(doc) {
  const header = doc.context.header;
  const version = header.major + '.' + header.minor;
  if (version === '1.7') return doc.save({updateFieldAppearances:false});
  // La compresión Flate de los flujos de texto existe desde PDF 1.2.
  if (!/^(?:1\.[2-6]|2\.0)$/.test(version)) throw Error('Versión PDF no compatible con la escritura de texto.');
  class OriginalVersionWriter extends PDFLib.PDFWriter {
    async computeBufferSize() {
      const layout = await super.computeBufferSize();
      if (header.sizeInBytes() !== layout.header.sizeInBytes()) throw Error('Cabecera PDF no compatible.');
      return {...layout, header};
    }
  }
  await doc.flush();
  return new OriginalVersionWriter(doc.context, 50).serializeToBuffer();
}

async function processPass5(entry, pairs, wholeWord, matchCase, ocrEnabled, correction, preflight=null) {
  const pauseIfNeeded = makePagePause();
  const config=correction?.review?.config||reviewConfig(pairs);
  const original = await entry.file.arrayBuffer();
  const {default: mupdf} = await (mupdfModule ??= loadLocalMuPDF().catch(error => {
    mupdfModule = undefined;
    throw new Error('No se pudo cargar el motor PDF. Vuelve a abrir la página.');
  }));
  const rules = batchCompiledRules(pairs, wholeWord, matchCase, correction?.repair5?.initialCorrection??correction?.wasCorrection47??!!correction);
  const plans = [], streamState541=preflight||{};
  const scanNotes = [], headerMeta=[],layoutPages=[];
  const layoutOnly=!!correction?.onlySpacing, doAlign=layoutOnly||!!byId('alignHeader43').checked;
  const signed=hasSignatureHint(original);
  let matches = 0;
  let pageCount = 0;
  let noTextPages = 0;
  let ocrFailed = false;
  let bytes = original;
  const document = mupdf.Document.openDocument(original, 'application/pdf');
  try {
    if (!document.isPDF()) throw new Error('PDF no compatible.');
    const trailer=document.getTrailer();
    const encryption=trailer.get('Encrypt');
    const encrypted=!encryption.isNull();
    encryption.destroy();trailer.destroy();
    if (encrypted || document.needsPassword()) return safetyOriginal(entry,'ENCRYPTED_BLOCK');
    pageCount = document.countPages();
    if(preflight)preflight.pages=pageCount;
    if(signed) return safetyOriginal(entry,'SIGNED_BLOCK',pageCount);
    for(let i=0;i<pageCount;i++) {
      await pauseIfNeeded();
      const page=document.loadPage(i);
      let widgets;
      try {
        widgets=page.getWidgets();
        if(widgets.some(w=>w.getFieldType()==='signature')) return safetyOriginal(entry,'SIGNED_BLOCK',pageCount);
        if(!canRasterizePage(page,2)) return safetyOriginal(entry,'PAGE_RASTER_LIMIT',pageCount,i+1);
      } finally {
        widgets?.forEach(w=>w.destroy());
        page.destroy();
      }
    }
    for (let pageNumber = 0; pageNumber < pageCount; pageNumber++) {
      await pauseIfNeeded();
      const excluded=correction?.pages?.size && !correction.pages.has(pageNumber+1);
      const page = document.loadPage(pageNumber);
      try {
        const [, , right] = page.getBounds();
        const {lines,largeImage}=extractOriginalPage49(page,entry.file,pageNumber,activePreflightCache49);
        if(preflight){
          preflight.readPages++;
          preflight.layouts.add(layoutFingerprint49(page,lines));
          Profile53.page(preflight.profile,lines,pageNumber+1,page.getBounds(),config);
        }
        const scanned = visibleGlyphs(lines).length === 0;
        let replacements;
        const num=pageNumber+1;
        if(excluded){
          if(!scanned)protectBlocks43(lines,num,[],scanNotes,headerMeta,correction);
          continue;
        }
        if (correction?.review) {

          if (scanned || largeImage) throw new Error('Esta página requiere revisión visual.');
          replacements = reviewReplacements(lines, pageNumber+1, correction.review);
        } else if (scanned) {
          noTextPages++;
          if (preflight) {
            preflight.reviewPages++;addIssue43(scanNotes,num,'SCAN_NOT_CHECKED');continue;
          }
          if (!ocrEnabled) {
            scanNotes.push({page: pageNumber + 1, code: 'SCAN_NOT_CHECKED'});
            continue;
          }
          try {
            const readOnly=layoutOnly||pairs.some(p=>dateLike45(p.find)||dateLike45(p.repl))||!!byId('preserveOriginalDesign')?.checked;
            const parsed={};
            replacements=await scannedReplacements(page,rules,mupdf,parsed,readOnly);
            const dates=ocrFields43(parsed.lines||[],num,rvOrder());
            const header=dates.filter(f=>f.kind==='last'||f.kind==='admission');
            if(header.length){
              headerMeta.push(...header);
              addIssue43(scanNotes,num,'OCR_HEADER_CHECK');
              replacements=[];
            }
            addIssue43(scanNotes,num,readOnly?'SCAN_REQUIRES_RETOUCH':'OCR_VISUAL_REVIEW');
          } catch (error) {
            if (String(error?.message ?? error).includes('varios destinos')) throw error;
            ocrFailed = true;
            scanNotes.push({page: pageNumber + 1, code: 'OCR_FAILED'});
            continue;
          }
        } else {
          if (largeImage) scanNotes.push({page: pageNumber + 1, code: 'MIXED_IMAGE_REVIEW'});
          replacements = layoutOnly?[]:textReplacements(lines,rules,preflight);
          if(!layoutOnly)replacements=calendarReplacements(lines,replacements,scanNotes,num,correction,config);
          if(!layoutOnly&&pairs.length)joinedHeaders43(lines,num,replacements,config);
          if(correction?.repair5)replacements=retryRuns5(lines,num,replacements,correction.repair5);
        }
        if (byId('preserveOriginalDesign')?.checked ?? true) {
          replacements = filterUnsafeTypographyRuns(replacements, scanNotes, pageNumber + 1);
        }
        if (correction?.edits?.length) {
          const previous = correction.edits.filter(edit=>!edit.layout&&edit.page===pageNumber+1);
          replacements = replacements.filter(run=>{
            const box=replacementArea(run,[]);
            return !previous.some(({box:b})=>box[0]<b[2] && box[2]>b[0] && box[1]<b[3] && box[3]>b[1]);
          });
        }
        if(!scanned){
          if(replacements.length)replacements=filterDates45(lines,num,replacements,scanNotes,config);
          replacements=protectBlocks43(lines,num,replacements,scanNotes,headerMeta,correction);
          for(const r of replacements)literalText43(lines,r);
          findDateClearance(page, lines, replacements, mupdf);
          if(doAlign&&!largeImage&&headerBlocks43(lines,num,rvOrder()).some(b=>{
            if(!b.iso||b.why||!intendedBlock43(headerMeta,num,b))return false;
            if(!layoutOnly)return true;
            const plan=spacingPlan43(b,right);
            return plan?.unsafe||plan?.moves?.size;
          }))layoutPages.push(num);
        }
        if (!replacements.length) continue;
        if (!scanned) {
          // Do not edit an existing invisible text layer, even with faithful mode off.
          const issue=hiddenTargetIssue(page,replacements.flatMap(r=>r.glyphs||[]),mupdf);
          if(issue){
            if(preflight){preflight.blocked=true;addIssue43(scanNotes,num,issue);}
            else return safetyOriginal(entry,issue,pageCount,num);
          }
        }
        const direct541=(!scanned&&!largeImage&&!layoutOnly)
          ?await DateStreams541.prepare(streamState541,original,pageNumber,page,lines,replacements,mupdf):null;
        if(direct541) {
          replacements=direct541.runs;
          if(replacements.some(r=>r.reflow541))addIssue43(scanNotes,num,'DATE_REFLOW_REVIEW');
          if(replacements.some(r=>r.alternate541))addIssue43(scanNotes,num,'DATE_FONT_REVIEW');
        }
        if(preflight){
          const pdf=await preflightFont49(preflight,original);
          let resources=null;try{if(pdf)resources=fontResources(preflight.fontPages[pageNumber]);}catch{}
          for(const run of replacements){
            const metric=await measureRun49(preflight,resources,run,byId('preserveOriginalDesign')?.checked??true);
            preflight.measured++;preflight[metric.status]++;
            Profile53.metric(preflight.profile,metric);
            if(preflight.details.filter(d=>d.status===metric.status).length<3)preflight.details.push({page:num,...metric});
          }
          continue; // jamás modificar los flujos ni guardar en el preanálisis
        }
        const selected = new Set(replacements.flatMap(replacement => replacement.glyphs || []));
        const remaining = visibleGlyphs(lines).filter(glyph => !selected.has(glyph));
        const intoPdf = mupdf.Matrix.invert(page.getTransform());
        let inline = false;
        if(direct541) {
          DateStreams541.apply(document,page,direct541);
          plans.push({pageNumber,replacements,intoPdf,remaining,inline:true,direct541:true});
          matches+=replacements.length;
          continue;
        }
        if (!scanned && replacements.some(r=>r.glyphs.some(isOutlineFont))) {
          // Nunca escribir sobre una capa invisible sin retirar los dibujos.
          if (!await editOutlineWords(document,page,lines,replacements,intoPdf)) {
            throw Object.assign(new Error('No se pudieron asociar el texto y los contornos.'),{outline:true});
          }
          inline = true;
        } else if (!scanned) {
          inline = await editSimpleWords(document,page,lines,replacements,remaining,mupdf);
        }
        if (inline) {
          plans.push({pageNumber, replacements, intoPdf, remaining, inline:true});
          matches += replacements.length;
          continue;
        }
        // A failed stream edit gets a second attempt by position, with the same final checks.
        const retryWithFallback = correction?.retryBlocked && !(byId('preserveOriginalDesign')?.checked ?? true);
        const removed = scanned || retryWithFallback ? new Set() : tryRemovingTextInStreams(document, page, lines, replacements);
        const pending = replacements.filter(replacement => !removed.has(replacement));
        const positionedRemoved = pending.length && !scanned &&
          (removePositionedRuns(document,page,pending,remaining,mupdf) ||
          (correction?.fragments47 && removeFragments47(document,page,pending,remaining,correction.calibrate47)));
        if (pending.length && (scanned || !positionedRemoved)) {
          if (byId('preserveOriginalDesign')?.checked ?? true) {
            throw Object.assign(new Error('No se pudo retirar el texto directamente del contenido PDF.'),{fragment47:true});
          }
          removeGlyphs(page, pending, mupdf, scanned);
        }
        if (!scanned) {
          try {
            assertSameGlyphs(remaining, visibleGlyphs(extractLines(page, false)));
          } catch (positionError) {
            try { restoreNeighborPositions(page, remaining); } catch { throw positionError; }
          }
        }
        plans.push({pageNumber, replacements, intoPdf, remaining});
        matches += replacements.length;
      } catch (error) {
        if(preflight){preflight.reviewPages++;preflight.error='Una o más páginas no pudieron analizarse completamente';addIssue43(scanNotes,pageNumber+1,'PREFLIGHT_PAGE_ERROR');continue;}
        const pageError = new Error(`Página ${pageNumber + 1} · ${error.message}`);
        pageError.safetyCode=error.safetyCode;pageError.outline=error.outline;pageError.fragment47=error.fragment47;pageError.pageNumber = pageNumber + 1;
        pageError.pageCount=pageCount;pageError.geometry=error.geometry;pageError.font47=error.font47;
        throw pageError;
      } finally {
        page.destroy();
      }
    }
    const guard=admissionChecks43(headerMeta,null);
    for(const {a,l,code} of guard.pairs){
      if(a.protectedHit&&!code&&(!l||!a.candidate||byId('ruleBlock').value==='manual'))addIssue43(scanNotes,a.page,'ADMISSION_PROTECTED');
    }
    if(guard.warnings.length||scanNotes.some(n=>n.code==='CLOCK_FORMAT_47')){
      for(const issue of guard.warnings){
        addIssue43(scanNotes,issue.page,issue.code);
        if(issue.lastPage)addIssue43(scanNotes,issue.lastPage,issue.code);
      }
      plans.length=0;matches=0;layoutPages.length=0;
    }
    if(preflight){
      preflight.notes.push(...scanNotes);
      if(guard.warnings.length||scanNotes.some(n=>n.code==='CLOCK_FORMAT_47'))preflight.blocked=true;
      return null;
    }
    if (plans.length) {
      // A full save discards the old streams and unreferenced PDF objects.
      // Los nombres Type 3 de MuPDF incluyen el número de objeto de la fuente.
      const outlines = plans.some(plan=>plan.replacements.some(r=>r.outlined));
      const saved = document.saveToBuffer(outlines?'garbage=1,compress':'garbage=4,compress');
      try {
        bytes = saved.asUint8Array().slice();
      } finally {
        saved.destroy();
      }
    }
  } finally {
    document.destroy();
  }
  // Si solo hubo borrados, MuPDF ya dejó la página terminada. Evitar
  // reescribir el documento con PDFLib salvo que quede tinta o fondo por añadir.
  const pendingWrite = plans.filter(plan=>!plan.inline && plan.replacements.some(r=>r.text || r.background));
  if (pendingWrite.length) {
    const edited = await PDFLib.PDFDocument.load(bytes, {updateMetadata: false});
    try { await writeNewText(edited, pendingWrite, mupdf,correction?.fontChoice47); }
    catch(error){ error.pageCount=pageCount; throw error; }
    for(const plan of plans)if(plan.replacements.some(r=>r.chosenFont47))addIssue43(scanNotes,plan.pageNumber+1,'FONT_REVIEW_47');
    bytes = await saveTextChanges(edited);
  }
  const verification = await verifyEditedPdf(original, bytes, pageCount, plans, scanNotes, mupdf);
  if (verification.status === 'failed') {
    bytes = original;
    matches = 0;
  }
  verification.typography = {originalFont: 0, substituteFont: 0, clearance: 0, narrow: 0, adaptive: 0, maxReduction: 0};
  if (verification.status !== 'failed') {
    for (const plan of plans) {
      if(plan.replacements.some(item=>item.typography?.adaptiveReduction>0)){
        addIssue43(verification.pages,plan.pageNumber+1,'ADAPTIVE_SIZE_REVIEW');
        verification.status='review';
      }
      if(plan.replacements.some(item=>item.gapReview))addIssue43(verification.pages,plan.pageNumber+1,'TEXT_GAP_REVIEW');
      if (plan.replacements.some(item => item.typography?.narrow)) {
        verification.status = 'review';
        verification.pages.push({page: plan.pageNumber + 1, code: plan.replacements.some(r=>r.typography?.narrow&&!dateLike45(r.source))?'NARROW_TEXT_REVIEW':'NARROW_DATE_REVIEW'});
      }
      for (const {typography} of plan.replacements) {
        if (!typography) continue;
        verification.typography[typography.originalFont ? 'originalFont' : 'substituteFont']++;
        if (typography.usedClearance) verification.typography.clearance++;
        if (typography.narrow) verification.typography.narrow++;
        if(typography.adaptiveReduction>0){verification.typography.adaptive++;verification.typography.maxReduction=Math.max(verification.typography.maxReduction,typography.adaptiveReduction);}
      }
    }
  }
  const adjusted=layoutPages.length&&verification.status!=='failed'?await alignFile43(bytes,layoutPages,mupdf,verification.pages,headerMeta):null;
  if(!adjusted&&matches&&verification.pages.some(n=>n.code==='LAYOUT_REVIEW')&&headerMeta.some(f=>f.edited)){
    bytes=original;
    matches=0;
    verification.status='failed';
  }
  if(adjusted){
    bytes=adjusted.data;
    verification.checkedPages=adjusted.count;
    if(verification.status==='unchanged')verification.status='verified';
  }
  if(verification.status==='failed') return {...safetyOriginal(entry,verification.pages[0]?.code||'VERIFICATION_FAILED',pageCount),verification};
  if(matches && (byId('preserveOriginalDesign')?.checked ?? true) && verification.pages.some(n=>/^(MIXED_TYPOGRAPHY_REVIEW|DATE_SCOPE_REVIEW|EVOLUTION_DATE_AMBIGUOUS|INVALID_CALENDAR_DATE|SCAN_|OCR_|MIXED_IMAGE|OUTLINES_REVIEW|FONT_MISSING_47)/.test(n.code))) {
    return {...safetyOriginal(entry,'PARTIAL_EDIT_BLOCK',pageCount),verification:{...verification,status:'failed',pages:[...verification.pages,{page:null,code:'PARTIAL_EDIT_BLOCK'}]}};
  }
  if(!layoutOnly)await auditTargetDates(bytes,verification,mupdf,auditsDestination(pairs,correction));
  if(verification.pages.length&&verification.status!=='failed')verification.status='review';
  const edits = matches ? plans.flatMap(plan => plan.replacements.map(run => ({
    page: plan.pageNumber + 1, box: run.verifiedBox, areas:run.verifiedAreas, ...reviewEditLabel(run)
  }))) : [];
  if(adjusted){
    for(const e of adjusted.edits){
      const same=edits.find(d=>d.page===e.page&&rvHit(d.box,e.box));
      if(same){
        same.areas=[...(same.areas||[same.box]),e.box];
        same.box=comparisonBounds(same.box,e.box);
        same.aligned=true;
        same.preview=e.preview;
      }else edits.push(e);
    }
    if(!matches)matches=adjusted.edits.length;
    if(plans.length){
      const final=await verifyCombinedOutput(original,bytes,pageCount,edits,mupdf);
      if(final.status!=='verified')return {...safetyOriginal(entry,'VERIFICATION_FAILED',pageCount),verification:final};
    }
  }
  return {name: entry.name, originalFile: entry.file, edits, aligned:adjusted?.edits.length||0, spacingOnly:!!adjusted&&!plans.length, blob: matches ? new Blob([bytes], {type: 'application/pdf'}) : entry.file, matches, verification,
    noText: noTextPages > 0 && !ocrEnabled, ocrFailed};
}
