// Preanálisis de solo lectura. Caché limitada a la sesión activa y al Blob exacto.
// No conserva páginas, fuentes ni objetos WASM; nunca se usa para verificar la salida.
function createPreflightCache49(maxGlyphs=60000,maxPages=256){
 let files=new WeakMap();let count=0,peak=0,hits=0,stored=0,pageCount=0;
 return {
  get(file,index){const item=files.get(file)?.get(index);if(!item)return null;hits++;const lines=structuredClone(item.lines);extractedPageCache.set(lines,{});return {lines,largeImage:item.largeImage};},
  put(file,index,lines,largeImage){const n=lines.reduce((sum,l)=>sum+l.glyphs.length,0);if(n>maxGlyphs-count||pageCount>=maxPages)return;let map=files.get(file);if(!map){map=new Map();files.set(file,map);}if(map.has(index))return;map.set(index,{lines:structuredClone(lines),largeImage,n});count+=n;pageCount++;peak=Math.max(peak,count);stored++;},
  release(file){const map=files.get(file);if(map){for(const item of map.values())count-=item.n;pageCount-=map.size;}files.delete(file);},
  clear(){files=new WeakMap();count=0;pageCount=0;},
  stats(){return {hits,stored,glyphs:count,peak,pages:pageCount};}
 };
}
let activePreflightCache49=null;
function extractOriginalPage49(page,file,index,cache){
 const cached=cache?.get(file,index);if(cached)return cached;
 const [left,top,right,bottom]=page.getBounds(),area=(right-left)*(bottom-top);
 let largeImage=false;
 const lines=extractLines(page,true,(box,_matrix,image)=>{
  try{const w=Math.max(0,Math.min(right,box[2])-Math.max(left,box[0])),h=Math.max(0,Math.min(bottom,box[3])-Math.max(top,box[1]));if(w*h>=area*.25)largeImage=true;}finally{image.destroy();}
 });
 cache?.put(file,index,lines,largeImage);return {lines,largeImage};
}
// Huella aproximada de distribución, sin contenido de texto. Solo agrupa en el informe;
// no reutiliza geometría, reglas ni codificación entre documentos.
function layoutFingerprint49(page,lines){
 const bins=new Set(),q=v=>Math.round(v/12);for(const l of lines){const g=l.glyphs[0];if(g)bins.add([q(g.origin[0]),q(g.origin[1]),Math.round(g.size),normalizedFont(g.fontName||'')].join(':'));}
 // Hash no criptográfico: una colisión solo afecta al contador orientativo.
 const data=JSON.stringify([page.getBounds().map(q),[...bins].sort()]);
 let hash=2166136261;for(let i=0;i<data.length;i++)hash=Math.imul(hash^data.charCodeAt(i),16777619);
 return `${data.length}:${hash>>>0}`;
}
async function preflightFont49(state,original){
 if(!state.fontAttempted){state.fontAttempted=true;try{state.fontDoc=await PDFLib.PDFDocument.load(original,{updateMetadata:false});state.fontPages=state.fontDoc.getPages();}catch{state.fontDoc=null;}}
 return state.fontDoc;
}
async function measureRun49(state,resources,run,faithful){
 if(run.reflow541) return {status:'possible',required:run.required541,available:verifiedTextRoom(run),original:run.width,room:run.roomInfo,reason:run.shift541?'Se desplaza el resto de la línea '+run.shift541.toFixed(2)+' pt. Revisa el resultado.':'Se ajustan los espacios dentro de la fecha. Se conserva la posición de la hora.'};
 if(run.expectedFonts541) return {status:'possible',required:run.width,available:run.width,original:run.width};
 if(!run.text)return {status:'possible',required:0,available:verifiedTextRoom(run),original:run.width};
 if(run.glyphs?.some(isOutlineFont))return {status:'review',reason:'Contornos de texto'};
 if(!resources)return {status:'review',reason:'Recursos de fuente no disponibles'};
 try{
  const {style,text}=run;
  const exact=measureNativeFont(resources,style,text,state.encodings);
  let width=exact?.width;
  let sameFont=!!exact;
  if(!exact){
   if(faithful&&!isBase14Font(style.fontName))return {status:'review',reason:'Fuente original no comprobada'};
   const {family,bold,italic,size}=style;
   const name=family==='Times'?(bold?(italic?'Times-BoldItalic':'Times-Bold'):(italic?'Times-Italic':'Times-Roman')):family+(bold?(italic?'-BoldOblique':'-Bold'):(italic?'-Oblique':''));
   if(!state.fonts.has(name))state.fonts.set(name,await state.fontDoc.embedFont(name));
   const font=state.fonts.get(name),mixed=measureMixedDateFont(resources,run,font,state.encodings);
   width=mixed?mixed.width:font.widthOfTextAtSize(text,size);
   sameFont=mixed?mixed.allNative:normalizedFont(style.fontName||'')===normalizedFont(name);
  }
  if(!Number.isFinite(width)||width<0)return {status:'review',reason:'Métrica no concluyente'};
  const available=verifiedTextRoom(run);
  const tip=faithful && width>available+.09 && byId('ruleBlock')?.value==='months' &&
    !byId('reflowDates541')?.checked && / de /i.test(run.source) && dateLike45(run.source)
    ? 'Prueba «Ampliar fechas escritas si hay espacio» y vuelve a escanear el lote.' : undefined;
  const fit=faithful&&width>available+.09?Fit54.candidate(run,width,available,sameFont):null;
  return {status:width>available+.09?(fit?'possible':faithful?'overflow':'review'):'possible',required:width,available,original:run.width,room:run.roomInfo,
   adaptiveReduction:fit?.reduction||0,reason:fit?`Reducción uniforme prevista ${fit.reduction.toFixed(2)} % · requiere revisión final`:tip};
 }catch{return {status:'review',reason:'Codificación o métrica no comprobada'};}
}
function newPreflight49(){return {pages:0,readPages:0,raw:0,measured:0,possible:0,overflow:0,review:0,reviewPages:0,details:[],notes:[],layouts:new Set(),encodings:new Map(),fonts:new Map(),fontAttempted:false,profile:Profile53.create()};}
async function preflightFile49(entry,file,pairs,flags){
 const state=newPreflight49();
 try{
  const result=await processPass5({name:entry.path,file},pairs,...flags,null,state);
  if(result?.verification){state.blocked=true;state.pages=result.verification.pageCount||state.pages;state.notes.push(...result.verification.pages);}
 }catch(e){state.error=e.message||'Error de lectura';}
 // No retener recursos, texto completo de páginas o referencias PDFLib en el informe.
 const {pages,readPages,raw,measured,possible,overflow,review,reviewPages,details,notes,layouts,blocked,error,profile}=state;
 return {pages,readPages,raw,measured,possible,overflow,review,reviewPages,details,notes,layouts:[...layouts],blocked,error,profile:Profile53.finish(profile)};
}
async function scanBatch49(entries,pairs,flags,progress,flow=null){
 const results=new Map(),files=new Map(),layoutDocs=new Map();
 for(const [i,entry] of entries.entries()){
  progress(i,entries.length);if(flow)await flow.checkpoint();else await yieldToPage();
  let result;try{const file=await entry.read();files.set(entry.path,file);result=await preflightFile49(entry,file,pairs,flags);}
  catch(e){result={pages:0,readPages:0,raw:0,measured:0,possible:0,overflow:0,review:0,reviewPages:0,details:[],notes:[],layouts:[],error:e.message||'No legible'};}
  // Cada PDF conserva una muestra acotada por categoría, también al final del lote.
  result.details=samplePreflightDetails49(result.details);
  results.set(entry.path,result);
  for(const signature of result.layouts){if(!layoutDocs.has(signature))layoutDocs.set(signature,0);layoutDocs.set(signature,layoutDocs.get(signature)+1);}
  delete result.layouts;
  if(flow){flow.recordScan(result);flow.check();}
 }
 return {results,files,sharedLayouts:[...layoutDocs.values()].filter(n=>n>1).length};
}
function samplePreflightDetails49(details){
 const selected=[];
 for(const status of ['overflow','review','possible']){
  const sample=details.find(d=>d.status===status);if(sample)selected.push(sample);
 }
 for(const detail of details){if(selected.length>=3)break;if(!selected.includes(detail))selected.push(detail);}
 return selected;
}
// La unidad transaccional es el PDF completo, no una coincidencia aislada.
function classifyPreflight491(r){
 if(r.error||r.blocked)return 'blocked';
 if(r.overflow)return 'overflow';
 if(r.profile?.adaptive||r.review||r.reviewPages||r.notes.some(n=>['DATE_FONT_REVIEW','DATE_REFLOW_REVIEW','TARGET_DAY_UNAVAILABLE','INVALID_CALENDAR_DATE','DATE_SCOPE_REVIEW','EVOLUTION_DATE_AMBIGUOUS','MIXED_TYPOGRAPHY_REVIEW','MIXED_IMAGE_REVIEW','SCAN_NOT_CHECKED'].includes(n.code)))return 'review';
 return r.possible?'possible':'none';
}
function renderPreflight49(scan,open=false){
 const list=byId('previewBatchList'),box=byId('previewBatchBox');list.replaceChildren();box.hidden=false;box.open=open;
 let pages=0,totalPages=0,possible=0,overflow=0,review=0,reviewPages=0,raw=0,measured=0,errors=0;
 const groups={blocked:0,overflow:0,review:0,possible:0,none:0};
 const labels={blocked:'Bloqueado o análisis incompleto',overflow:'Desbordamiento previsto: posible conservación íntegra del original',review:'Revisión necesaria',possible:'Candidato a edición (sin garantía final)',none:'Sin candidatos editables'};
 const reasons={DATE_FONT_REVIEW:'La fecha usa dos fuentes. Comprueba las cifras',DATE_REFLOW_REVIEW:'Ampliación de la fecha dentro de la línea',TARGET_DAY_UNAVAILABLE:'Día inexistente en destino; no se sustituye',INVALID_CALENDAR_DATE:'Fecha inválida en origen',HISTORICAL_DATE_REVIEW:'Referencia histórica protegida'};
 for(const [name,r] of scan.results){
  pages+=r.readPages;totalPages+=r.pages;raw+=r.raw;measured+=r.measured;possible+=r.blocked?0:r.possible;overflow+=r.overflow;review+=r.review;reviewPages+=r.reviewPages;errors+=!!(r.error||r.blocked);
  const group=classifyPreflight491(r);groups[group]++;
  const notes=[...new Set(r.notes.map(n=>reasons[n.code]||n.code))].join(', ');
  const row=rvNode('li',`${name}: ${labels[group]} · ${r.readPages}/${r.pages} páginas · ${r.raw} coincidencias literales · ${r.measured} candidatos medidos · ${r.blocked?0:r.possible} ajustes geométricamente posibles · ${r.overflow} desbordamientos · ${r.review} no concluyentes · ${r.reviewPages} páginas para revisión${r.error?' · '+r.error:''}${notes?' · '+notes:''}`);
  const detail=document.createElement('ul');
  if(r.profile){const p=r.profile;detail.append(rvNode('li',`Perfil automático: ${p.fonts.length} fuentes · tamaños ${p.sizes.slice(0,12).join(', ')||'—'} pt · ${p.adaptive||0} reducciones uniformes previstas · ${p.dates} fechas de origen detectadas en líneas · ${p.excluded} fuera del calendario de destino (solo propuesta) · déficit máximo medido ${p.maxMissing.toFixed(2)} pt · plan: ${ {preserve:'conservar',review:'revisión y controles existentes', 'verify-edit':'evaluar edición y verificar'}[action53(r)]}.`));}
  if(r.profile?.pages.length){const group=document.createElement('details');group.append(rvNode('summary','Parámetros por página ('+r.profile.pages.length+')'));const ul=document.createElement('ul');for(const pg of r.profile.pages)ul.append(rvNode('li',`Pág. ${pg.page}: ${pg.width.toFixed(2)} × ${pg.height.toFixed(2)} pt · ${pg.dates} fechas detectadas / ${pg.excluded} excluidas · ${pg.possible} posibles / ${pg.overflow} desbordamientos / ${pg.review} no concluyentes · ${pg.adaptive||0} reducciones previstas · déficit máx. ${pg.maxMissing.toFixed(2)} pt`));group.append(ul);detail.append(group);}
  for(const d of r.details){
   const metric=Typography52.assess(d);
   const deficit=metric?.missing||0;
   const cause=d.status==='overflow'&&d.room?roomDescription491(d.room):'';
   detail.append(rvNode('li',`Pág. ${d.page}: ${d.status==='overflow'?'Desborde previsto':d.status==='possible'?'Posible':'Revisión'}${d.required!=null?' · original '+d.original.toFixed(2)+' pt / requerido '+d.required.toFixed(2)+' pt / disponible '+(d.available??0).toFixed(2)+' pt':''}${deficit?' · faltan '+deficit.toFixed(2)+' pt ('+metric.mm.toFixed(2)+' mm)':''}${cause?' · límite: '+cause:''}${cause&&Number.isFinite(d.room.gap)?' · distancia al límite '+d.room.gap.toFixed(2)+' pt':''}${d.reason?' · '+d.reason:''}`));}
  if(detail.childNodes.length)row.append(detail);list.append(row);
 }
 byId('stats55').textContent=`Preanálisis: ${scan.results.size} PDF · ${pages}/${totalPages} páginas leídas · ${raw} coincidencias literales · ${measured} candidatos medidos · ${possible} ajustes posibles · ${overflow} desbordamientos · ${review} no concluyentes · ${reviewPages} páginas para revisión · ${errors} PDF bloqueados o con error`;
 byId('previewBatchSummary').textContent='Ver detalles del escaneo';
 box.dataset.summary55=rvNum(measured,'candidato medido','candidatos medidos')+' · '+rvNum(raw,'coincidencia literal','coincidencias literales')+(errors?' · PDF con error: '+errors:'')+(reviewPages?' · Páginas por revisar: '+reviewPages:'')+(overflow?' · Desbordamientos: '+overflow:'');
 list.prepend(rvNode('li',`Por PDF: ${groups.possible} candidatos a edición · ${groups.overflow} con desbordamiento · ${groups.review} requieren revisión · ${groups.none} sin candidatos · ${groups.blocked} bloqueados. Los candidatos individuales no garantizan que el PDF completo pueda editarse.`));
 list.append(rvNode('li',`${scan.sharedLayouts} huellas de distribución repetidas entre PDF (solo diagnóstico). Hasta 3 mediciones representativas por PDF. Las coincidencias literales no equivalen a los candidatos tras reglas de contexto. La verificación final prevalece sobre la estimación.`));
}
