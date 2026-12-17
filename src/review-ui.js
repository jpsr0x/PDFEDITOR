const rvTabs={
  admissions:['Ingreso y última evolución','Se comparan día, mes y año. Se conserva el ingreso. Si las fechas entran en conflicto se mantiene el PDF original para revisión.'],
  layout:['Espaciado','Revisa la posición de la fecha y la hora. En Resultados, «Ajustar solo espacios» conserva las fechas del lote.'],
  suggest:['Sugeridas','Cada propuesta corresponde a una regla activa y una posición concreta del PDF.'],
  doubt:['Dudosas','Fechas incompletas, discrepancias y reglas que requieren verificación individual.'],
  outside:['Fuera del período','Fechas que no coinciden con el mes y año de destino. Verifica si corresponde modificarlas.'],
  notes:['Fechas relacionadas','Compara cada fecha de detalle con su registro de referencia.'],
  medical:['Encabezado y detalle','Compara la fecha del encabezado con el registro más reciente de la sección.'],
  changes:['Cambios realizados','Comprueba la fecha anterior y el resultado. Abre la página para comparar el texto y la tipografía.'],
  issues:['Sin verificar','Documentos que requieren comprobación manual por falta de texto, errores de lectura o firmas digitales.'],
  protectedDates:['Fechas protegidas','Fechas de los meses de origen en registros anteriores. Abre la página para comparar la fecha y la hora con el encabezado. No se aplican en bloque.'],
  history:['Registros anteriores','Fechas de registros anteriores que se conservan sin cambios.'],
  refs:['Otras referencias','Fechas de contexto y períodos que se conservan sin cambios.'],
  ok:['En el período','Fechas del mes y año de destino sin discrepancias detectadas en el campo.']
};
const rvNode=(tag,text,cls)=>{
  const el=document.createElement(tag);
  if(text!=null)el.textContent=String(text);
  if(cls)el.className=cls;
  return el;
};
const rvNum=(n,s,p)=>n+' '+(n===1?s:p);
function clearEvolutionReview(){
  evolutionReview=null;
  reviewConfigCache=null;
  for(const id of ['rvTabs','rvRows','rvSummary'])byId(id).replaceChildren();
  for(const id of ['reviewStatus','rvNotice','rvCount','rvScope','rvSource'])byId(id).textContent='';
  byId('reviewView').hidden=true;
  byId('editorView').hidden=false;
  byId('resumeReview').hidden=true;
  byId('rvQuery').value='';
}
function syncReviewControls(cfg,pdfCount){
  sync46();
  byId('reviewBtn').disabled=busy||!pdfCount||!!cfg.problem;
  byId('reviewScope').textContent=cfg.problem||((output?'PDF de salida':'Originales')+' · '+cfg.summary);
  byId('resumeReview').hidden=!evolutionReview;
  byId('resumeReview').disabled=busy;
  if(evolutionReview){
    byId('reviewStatus').textContent=evolutionReview.records.length+' PDF revisados · '+evolutionReview.buckets.doubt.length+' filas dudosas';
    refreshReviewChoice();
  }
}
function rvBuckets(state){
  const buckets=Object.fromEntries(Object.keys(rvTabs).map(k=>[k,[]]));
  for(const rec of state.records)for(const row of rec.rows)for(const tag of row.tags)buckets[tag].push({rec,row});
  state.buckets=buckets;
  if(!state.tab)state.tab=(state.job?['changes','suggest','doubt','issues']:['suggest','doubt','issues']).concat(Object.keys(rvTabs)).find(k=>buckets[k].length)||'issues';
}
function showEvolutionReview(){
  const state=evolutionReview;
  if(!state||state.job!==output||state.config.key!==reviewConfig().key)return;
  byId('editorView').hidden=true;byId('reviewView').hidden=false;
  byId('rvQuery').value=state.query;
  byId('rvNotice').textContent=state.notice||'';
  renderEvolutionReview();
  byId('rvTitle').focus({preventScroll:true});
  window.scrollTo(0,0);
}
function closeEvolutionReview(){
  if(busy)return;
  byId('reviewView').hidden=true;byId('editorView').hidden=false;
  byId('resumeReview').focus();
  byId('resumeReview').scrollIntoView({block:'center'});
}
function refreshReviewChoice(){
  const state=evolutionReview;
  if(!state?.buckets)return;
  const n=state.buckets.suggest.length;
  const docs=new Set(state.buckets.suggest.filter(x=>state.selected.has(x.row.id)).map(x=>x.rec.number));
  byId('rvApply').textContent=state.fromReport?'Aplicar ajustes del informe':'Aplicar seleccionadas';
  byId('rvTally').textContent=rvNum(state.selected.size,'fecha en','fechas en')+' '+docs.size+' PDF';
  byId('rvAll').textContent='Seleccionar todas las sugeridas ('+n+')';
  byId('rvAll').disabled=busy||!n||state.selected.size===n;
  byId('rvNone').disabled=byId('rvApply').disabled=busy||!state.selected.size;
  for(const id of ['rvBack','rvPrint','rvClear','rvQuery'])byId(id).disabled=busy;
  byId('rvZip').hidden=!output;byId('rvZip').disabled=busy||!output;
  for(const b of byId('rvRows').querySelectorAll('input,button'))b.disabled=busy;
  for(const b of byId('rvTabs').querySelectorAll('button'))b.disabled=busy;
  byId('rvPrev').disabled=busy||!state.offset;
  byId('rvNext').disabled=busy||state.offset+80>=(state.total||0);
}
function rvCountFiles(items){return new Set(items.map(v=>v.rec.number)).size;}
function renderEvolutionReview(){
  const state=evolutionReview;
  rvBuckets(state);
  const b=state.buckets;
  const stats=byId('rvSummary');
  const metrics=[[state.records.length,'PDF'],[state.records.reduce((a,r)=>a+r.count,0),'páginas'],[b.suggest.length,'sugeridas'],[b.doubt.length,'dudosas'],[b.changes.length,'cambios'],[b.protectedDates.length,'fechas protegidas'],[rvCountFiles(b.issues),'PDF por verificar']];
  stats.replaceChildren();
  for(const [number,label] of metrics){
    const chip=rvNode('span');chip.append(rvNode('b',number),' '+label);stats.append(chip);
  }
  byId('rvScope').textContent=state.config.summary;
  byId('rvSource').textContent=state.job?'PDF de salida · Lote '+state.job.reportId:'Originales · Sin cambios aplicados';
  const nav=byId('rvTabs');nav.replaceChildren();
  for(const [key,[label]] of Object.entries(rvTabs)){
    const el=rvNode('button',label,'rv-tab');el.type='button';el.dataset.view=key;
    el.append(rvNode('b',rvCountFiles(b[key])));
    el.setAttribute('aria-pressed',String(state.tab===key));
    el.onclick=()=>{
      if(busy)return;
      state.tab=key;state.offset=0;state.query='';byId('rvQuery').value='';
      for(const btn of nav.children)btn.setAttribute('aria-pressed',String(btn.dataset.view===key));
      renderReviewTable();
    };
    nav.append(el);
  }
  renderReviewTable();
}
async function compareReviewDate(rec,row){
  if(busy||!rec.file||!row.page||!rec.count)return;
  const result=rec.result||{};
  const edit=result.edits?.find(e=>e.page===row.page&&rvHit(e.box,row.box));
  const focus={page:row.page,box:comparisonBounds(row.box,edit?.box),preview:comparisonBounds(row.preview,edit?.preview)};
  byId('comparison').classList.toggle('rv-single',!rec.result?.matches);
  const title=byId('compareTitle'),caption=byId('compareBefore').parentElement.parentElement.querySelector('figcaption');
  const single=!rec.result?.matches;
  if(single){
    title.textContent='Vista del documento';caption.textContent='Original';
    byId('comparison').addEventListener('close',()=>{
      title.textContent='Antes y después';caption.textContent='Antes · Original';byId('comparison').classList.remove('rv-single');
    },{once:true});
  }
  await showComparison(rec.entry,{...result,originalFile:result.originalFile||rec.file,blob:rec.file,
    verification:result.verification||{pageCount:rec.count,pages:[]}},focus);
}
function rvRowView(rec,row,state){
  const tr=rvNode('tr'),name=rvNode('td'),page=rvNode('td'),field=rvNode('td'),ref=rvNode('td'),action=rvNode('td');
  const parts=rec.entry.path.split('/'),leaf=parts.pop();
  name.append(rvNode('b',parts.join('/')||'Carpeta principal'),rvNode('small',leaf));
  if(row.page&&rec.count){
    const btn=rvNode('button','Pág. '+row.page,'quiet');btn.type='button';
    btn.setAttribute('aria-label','Abrir '+rec.code+' página '+row.page);
    btn.onclick=()=>compareReviewDate(rec,row);page.append(btn);
    if(rec.result?.matches)page.append(rvNode('small','Comparar'));
  }else page.textContent='—';
  field.append(rvNode('b',row.label));
  if(row.raw)field.append(rvNode('small',row.raw));
  if(row.proposal)ref.append(rvNode('div','→ '+row.proposal,'rv-yes'));
  if(row.detail)ref.append(rvNode(row.proposal?'small':'div',row.detail));
  if(!row.detail&&!row.proposal)ref.textContent='—';
  action.append(rvNode('span',row.why,row.tags.includes('doubt')||row.tags.includes('issues')?'rv-warn':''));
  if(row.linked?.length)action.append(rvNode('small','Coincide con otra fecha del mismo registro. Se aplican juntas.'));
  if(row.proposal){
    const label=rvNode('label'),check=rvNode('input');
    check.type='checkbox';check.checked=state.selected.has(row.id);check.dataset.pick=row.id;
    check.setAttribute('aria-label','Seleccionar '+rec.code+' página '+row.page+' para '+row.proposal);
    check.onchange=()=>{
      if(busy)return;
      const sameRecord=new Set([row.id]),waiting=[row];
      while(waiting.length){
        const current=waiting.pop();
        for(const key of current.linked||[]){
          const other=rec.rows.find(r=>r.id===key&&r.proposal);
          if(!sameRecord.has(key)&&other){sameRecord.add(key);waiting.push(other);}
        }
      }
      for(const key of sameRecord){
        if(check.checked)state.selected.add(key);else state.selected.delete(key);
      }
      for(const other of byId('rvRows').querySelectorAll('input[data-pick]'))other.checked=state.selected.has(other.dataset.pick);
      refreshReviewChoice();
    };
    label.append(check,'Seleccionar');action.append(label);
  }
  tr.append(rvNode('td',rec.code),name,page,field,ref,action);
  return tr;
}
function renderReviewTable(printAll=false){
  const state=evolutionReview;
  if(!state)return;
  const [label,help]=rvTabs[state.tab],query=rvText(state.query);
  byId('rvSection').textContent=state.tab==='outside'?'Fuera de '+state.config.name:label;
  byId('rvExplain').textContent=help;
  const rows=state.buckets[state.tab].filter(({rec,row})=>!query||rvText([rec.code,rec.entry.path,row.label,row.raw,row.detail,row.proposal,row.why,row.iso,rvDate(row.iso)].join(' ')).includes(query));
  state.total=rows.length;
  const from=printAll?0:state.offset;
  const shown=printAll?rows:rows.slice(from,from+80);
  byId('rvRows').replaceChildren(...shown.map(({rec,row})=>rvRowView(rec,row,state)));
  byId('rvEmpty').hidden=!!rows.length;
  byId('rvCount').textContent=rvCountFiles(rows)+' PDF · '+rvNum(rows.length,'fila','filas');
  byId('rvNumber').textContent=rows.length?(from/80+1)+' / '+Math.ceil(rows.length/80):'0 / 0';
  byId('rvScroll').scrollTop=0;
  refreshReviewChoice();
}
byId('reviewBtn').onclick=startEvolutionReview;
byId('resumeReview').onclick=showEvolutionReview;
byId('rvBack').onclick=closeEvolutionReview;
byId('rvAll').onclick=()=>{
  if(!evolutionReview||busy)return;
  for(const {row} of evolutionReview.buckets.suggest)evolutionReview.selected.add(row.id);
  renderReviewTable();
};
byId('rvNone').onclick=()=>{evolutionReview.selected.clear();renderReviewTable();};
byId('rvApply').onclick=applyEvolutionSelection;
byId('rvZip').onclick=async()=>{
  if(!output||busy)return;
  byId('rvNotice').textContent='Preparando el ZIP de todo el lote…';
  await downloadBatch();
  byId('rvNotice').textContent=byId('runStatus').textContent;
};
byId('rvQuery').oninput=e=>{evolutionReview.query=e.target.value;evolutionReview.offset=0;renderReviewTable();};
byId('rvClear').onclick=()=>{byId('rvQuery').value='';evolutionReview.query='';evolutionReview.offset=0;renderReviewTable();};
byId('rvPrev').onclick=()=>{evolutionReview.offset=Math.max(0,evolutionReview.offset-80);renderReviewTable();};
byId('rvNext').onclick=()=>{evolutionReview.offset+=80;renderReviewTable();};
byId('rvPrint').onclick=()=>{renderReviewTable(true);try{window.print();}finally{renderReviewTable();}};
