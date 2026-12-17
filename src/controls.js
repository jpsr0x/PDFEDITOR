function showRuleConflicts(pairs) {
  const alternatives = new Map();
  const matchCase = byId('matchCase').checked;
  for (const {find, repl} of pairs) {
    const key = matchCase ? find : find.toLowerCase();
    if (!alternatives.has(key)) alternatives.set(key, {find, destinations: new Set()});
    alternatives.get(key).destinations.add(repl);
  }
  const conflicts = [...alternatives.values()].filter(rule => rule.destinations.size > 1);
  const details = byId('ruleConflicts');
  details.hidden = !conflicts.length;
  byId('ruleConflictsTitle').textContent = conflicts.length === 1
    ? 'Una regla tiene varios destinos' : `${conflicts.length} reglas tienen varios destinos`;
  const list = byId('ruleConflictsList');
  list.replaceChildren();
  if (details.open) {
    for (const {find, destinations} of conflicts) {
      const item = document.createElement('li');
      item.textContent = `${find} → ${[...destinations].map(value => value || '(vacío)').join(' / ')}`;
      list.append(item);
    }
  }
}

async function importRuleFile(file) {
  if (busy || !file) return;
  setBusy(true);
  try {
    let rows;
    if (/\.xlsx?$/i.test(file.name)) {
      const book = XLSX.read(await file.arrayBuffer(), {type: 'array'});
      rows = XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]], {header: 1, raw: false});
    } else {
      rows = (await file.text()).split(/\r?\n/).filter(line => line.trim()).map(splitLine);
    }
    const imported = rows.map((row, index) => ({index, find: String(row[0] ?? '').trim(), repl: String(row[1] ?? '').trim(),
      columns: row.length})).filter(row => row.columns >= 2 && row.find &&
        !(row.index === 0 && isHeaderLike(row.find, row.repl)));
    if (!imported.length) throw new Error('No se encontraron reglas de reemplazo en la lista.');
    if (pairsEl.children.length === 1 &&
        !pairsEl.querySelector('.findBox').value && !pairsEl.querySelector('.replBox').value) {
      pairsEl.replaceChildren();
    }
    for (const pair of imported) addPairRow(pair.find, pair.repl);
    invalidateOutput();
    showMessage(byId('rulesStatus'), `${imported.length} reglas importadas de ${file.name}.`);
  } catch (error) {
    showMessage(byId('rulesStatus'), error.message || 'No se pudo leer la lista.', true);
  } finally {
    setBusy(false);
  }
}

function invalidateOutput() {
  clearPlan53();
  if(!activeFlow50&&byId('health50'))byId('health50').hidden=true;
  clearPreparedZip();
  clearEvolutionReview();
  output = null;
  byId('locateForm').hidden = true;
  byId('locateNumber').value = '';
  byId('locateNote').textContent = '';
  byId('reportStatus').hidden = true;
  showMessage(byId('readReportStatus45'),'');
  byId('previewBatchBox').hidden=true;
  byId('previewBatchList').replaceChildren();
  byId('resultList').replaceChildren();
  byId('resultList').hidden = true;
  byId('progress').hidden = true;
}

function refresh() {
  const entries = entriesNow();
  const pdfCount = entries.filter(entry => !entry.directory && isPdf(entry.path)).length;
  const calendar = dateConfig();
  const pairs = getPairs(calendar);
  const config = reviewConfig(pairs);
  const dateError = calendar.yearError || config.periodError || '';
  if (dateError) byId('dateOptions').open = true;
  showMessage(byId('yearError'),dateError,true);
  for (const id of ['sourceYear','targetYear']) byId(id).setAttribute('aria-invalid',String(!calendar[id]));
  const pairCount = pairs.length;
  showRuleConflicts(pairs);
  syncReviewControls(config,pdfCount);
  byId('pdfCount').textContent = pdfCount;
  byId('folderCount').textContent = indexPaths(entries).size;
  byId('pairCount').textContent = pairCount;
  const canScan=!busy && !!pdfCount && !!pairCount && !calendar.yearError;
  const ready=planCurrent53(entries.filter(e=>!e.directory&&isPdf(e.path)),pairs);
  byId('runBtn').disabled = !canScan || !ready;
  byId('previewBatchBtn').disabled=!canScan;
  byId('resultsCard').classList.toggle('ready55',ready);
  byId('spacing43').disabled=busy||!pdfCount||!!calendar.yearError;
  byId('alignHeader43').disabled=busy;
  byId('zipBtn').disabled = busy || !output;
  for (const button of document.querySelectorAll('.result-group-download, .correct-pdf, .correct-group')) {
    button.disabled = busy || !output;
  }
  byId('diagnosticBtn').disabled = busy || (!output && !importIssues.length);
  byId('diagnosticPdfBtn').disabled = byId('diagnosticBtn').disabled;
  byId('currentReport45').disabled=busy||!output||!!output.onlySpacing;
  byId('readReport45').disabled=busy||!!calendar.yearError;
  byId('locateForm').hidden = !output;
  byId('locateBtn').disabled = busy;
  byId('locateNumber').disabled = busy;
  byId('clearFiles').hidden = !groups.length;
  byId('clearPairs').hidden = !pairCount && pairsEl.children.length <= 1;
  if (!busy && !output) {
    byId('runStatus').textContent = calendar.yearError || config.periodError || samePeriod(calendar) ? config.problem
      : !pdfCount ? 'Añade un PDF para empezar.'
      : !pairCount ? (byId('ruleBlock').value === 'manual' ? 'Añade o importa los reemplazos.' : 'Selecciona un mes de origen para continuar.') : ready?'Escaneo completo.':'Todo listo para escanear.';
  }
}

function setBusy(value) {
  if(!value&&ocrReady43)void closeReader43();
  busy = value;
  for (const element of document.querySelectorAll(
    '#folderBtn,#browseBtn,#largeArchiveMode,#clearFiles,#clearPairs,#importBtn,#addPairBtn,#ruleBlock,#sourceYear,#targetYear,#monthBlocks input,#targetMonthGrid input,#reviewOrder,#slashOrder,#fitMode54,#fitLimit54,#reflowDates541,#cal51Policy,#cal51Month,#cal51Order,#cal51Run,#cal51Input,.source-remove,.row input,.removePair,.options input'
  )) element.disabled = value;
  byId('cal51Day').disabled=value||byId('cal51Policy').value!=='manual';
  refresh();
}

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// Fallback for browsers that block an automatic download after asynchronous ZIP generation.

let preparedArchive = null;
function clearPreparedZip(){
  const item=preparedArchive;
  if(!item)return;
  preparedArchive=null;
  byId('zipBtn').hidden=!output||!!running46;
  if(!item.started)URL.revokeObjectURL(item.url);
  for(const anchor of item.links)anchor.remove();
}
function offerZipDownload(blob,name,auto=false,full=true){
  clearPreparedZip();
  const item=preparedArchive={url:URL.createObjectURL(blob),started:false,links:[],full};
  for(const [container,id] of [['readyHost','zipReady'],['rvReadyHost','rvZipReady']]){
    const link=document.createElement('a');
    link.id=id;link.href=item.url;link.download=name;
    link.className=auto?'button secondary full':'button primary full';
    link.textContent=auto?'Guardar ZIP':'Guardar ZIP preparado · '+name;
    link.style.cssText='margin:8px 0;display:block;text-align:center;text-decoration:none;overflow-wrap:anywhere';
    byId(container).append(link);item.links.push(link);
    link.addEventListener('click',()=>{
      if(item.started)return;
      item.started=true;
      setTimeout(()=>{
        URL.revokeObjectURL(item.url);
        if(preparedArchive===item)clearPreparedZip();
      },60000);
    });
  }
}

function makeResultGroups() {
  const container = byId('resultList');
  const sections = new Map();
  for (const state of ['error','blocked','review','changed','unmatched']) {
    const [label]=resultGroups[state];
    const group = document.createElement('details');
    group.className = 'result-group';
    group.dataset.state = state;
    group.hidden = true;
    const summary = document.createElement('summary');
    const count = document.createElement('span');
    count.className = 'result-group-count';
    count.textContent = '0';
    summary.append(document.createTextNode(label), count);
    const body = document.createElement('div');
    body.className = 'result-group-body';
    if (state !== 'changed') {
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'button secondary compact correct-group';
      retry.textContent = 'Revisar y corregir este grupo';
      retry.setAttribute('aria-label', 'Revisar y corregir los PDF de ' + label);
      retry.disabled = true;
      retry.addEventListener('click', () => correctPending(state));
      body.append(retry);
    }
    const list = document.createElement('div');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'quiet result-group-download';
    button.textContent = 'Descargar ZIP de este grupo';
    button.setAttribute('aria-label', `Descargar ZIP de PDF ${label.toLowerCase()}`);
    button.disabled = true;
    button.addEventListener('click', () => downloadBatch(state));
    body.append(list, button);
    group.append(summary, body);
    container.append(group);
    sections.set(state, {group, count, list});
  }
  return sections;
}

function renderResult(entry, result, documentNumber, section, groupCount) {
  const item = document.createElement('div');
  item.className = 'result-item';
  item.id = 'pdf-result-' + documentNumber;
  item.tabIndex = -1;
  const path = document.createElement('div');
  path.className = 'result-path';
  path.textContent = `${documentNumber}. ${entry.path}`;
  const meta = document.createElement('div');
  meta.className = 'result-meta';
  const status = document.createElement('span');
  if (result.error) {
    status.className = 'failed';
    status.textContent = result.readFailed ? result.error : `${result.error} · Se conservará el original`;
  } else if (result.verification.status === 'failed') {
    status.className = 'failed';
    status.textContent = Validation52.status(result.verification);
  } else {
    status.className = result.ocrFailed ? 'failed' : result.matches ? 'changed' : '';
    const retained=result.verification?.pages?.some(note=>note.code==='HISTORICAL_DATE_REVIEW');
    status.textContent = result.matches ? `${result.matches} reemplazo${result.matches === 1 ? '' : 's'}` : result.notSelected ? 'Sin cambios seleccionados' : result.rule5?.status==='pending'?'Original conservado':retained ? 'Sin cambios · Fecha de referencia protegida' : 'Sin coincidencias';
    if(result.aligned)status.textContent=(result.spacingOnly?'Solo espaciado':status.textContent)+' · '+result.aligned+(result.aligned===1?' bloque alineado':' bloques alineados');
    if (result.ocrFailed) status.textContent += ' · OCR incompleto';
    else if (result.noText) status.textContent += ' · Páginas sin texto';
    else if (result.verification.status === 'review') status.textContent += ' · Revisión visual pendiente';
    else if (result.verification.status === 'verified') status.textContent += ' · Verificado';
    if (result.verification.typography?.substituteFont) status.textContent += ' · Fuente similar en algunos cambios';
  }
  if (result.verification?.evolutionDates !== undefined) status.textContent += result.verification.evolutionDates
    ? ' · Fechas revisadas · ' + result.verification.evolutionDates
    : ' · Sin fechas identificadas en los campos de referencia';
  if(result.rule5){
    const r=result.rule5;
    status.textContent+=' · Regla 5 · '+({checked:'Comparado',repaired:'Reparado y comprobado',pending:'Pendiente de reparación',reverted:'Copia descartada'}[r.status]);
    if(r.protectedCount)status.textContent+=' · Campos protegidos comprobados '+r.protectedCount;
    if(r.status==='repaired')status.textContent+=' · '+[...new Set(r.findings.map(f=>(f.code==='UNSAFE_TEXT_REMOVAL'?'Fragmentos reconstruidos':blockCodes[f.code]?.[0]||'Comprobación técnica')+(f.page?' · pág. '+f.page:'')))].join(' / ');
  }
  const reviewLabels = {EVOLUTION_DETAIL_CHECK:'Comparar la fecha principal y el detalle',INVALID_CALENDAR_DATE:'Comprobar la fecha con el original', HISTORICAL_DATE_REVIEW:'Referencia protegida. Consulta Registros anteriores en Revisión de fechas',
    TARGET_DAY_UNAVAILABLE: 'El día no existe en el mes de destino. Se conserva la fecha original',
    EVOLUTION_OUTSIDE_TARGET: 'Fecha fuera del mes o año de destino', EVOLUTION_OUTSIDE_SEPTEMBER: 'Fecha fuera de septiembre', EVOLUTION_OUTSIDE_OCTOBER: 'Fecha fuera de octubre',
    EVOLUTION_DATE_AMBIGUOUS: 'Confirmar orden de día y mes',
    MIXED_IMAGE_REVIEW: 'Comprobar texto en la imagen', NARROW_DATE_REVIEW: 'Comprobar ancho de la fecha',
    OUTLINES_INVISIBLE: 'El cambio no es visible. Se conserva el original',
    OUTLINES_REVIEW: 'No se pudieron editar juntos el texto y sus contornos. Se conserva el original',
    DESBORDE: 'El texto no cabe sin deformarse. Original conservado',
    GLIFO_NO_VISIBLE: 'Glifo sin tinta. Original conservado',
    HIDDEN_TEXT_BLOCK: 'Capa de texto invisible: original conservado',
    FUENTE_NO_VERIFICADA: 'No se pudo verificar el glifo real',
    STRUCTURE_CHANGED: 'Cambió la estructura del PDF',
    PARTIAL_EDIT_BLOCK: 'Se bloqueó el archivo completo para evitar cambios parciales',
    ENCRYPTED_BLOCK: 'PDF cifrado. Original conservado',
    TEXT_GAP_REVIEW: 'Revisar hueco tras un reemplazo corto',
    READING_ORDER_REVIEW: 'Revisar el orden interno de lectura del texto',
    ADAPTIVE_SIZE_REVIEW: 'Ajuste uniforme limitado aplicado; revisar tamaño y legibilidad',
    NARROW_TEXT_REVIEW: 'Revisar el ancho del texto',
    TYPOGRAPHY_CHANGED: 'El estilo de salida no coincide con el previsto',
    FONT_REVIEW_47: 'Se usó Helvetica por solicitud individual. Comprueba las cifras en Antes y después',
    FONT_MISSING_47: 'Faltan caracteres en la fuente original. Se conserva el PDF para revisión',
    UNSAFE_TEXT_REMOVAL: 'No se pudo aislar el texto original. Comprueba la página indicada',
    MIXED_TYPOGRAPHY_REVIEW: 'El texto mezcla fuentes, tamaños o colores',
    SCAN_REQUIRES_RETOUCH: 'Escaneo sin editar: requiere retoque de imagen',
    SCAN_NOT_CHECKED: 'Escaneo sin OCR', OCR_VISUAL_REVIEW: 'Comprobar lectura OCR', OCR_FAILED: 'Falló el OCR'};
  for(const [code,[name]] of Object.entries(blockCodes))reviewLabels[code]=name;
  for (const [code, label] of Object.entries(reviewLabels)) {
    const pages = result.verification?.pages?.filter(note => note.code === code).map(note => note.page);
    if (pages?.length) status.textContent += ` · ${label} (pág. ${[...new Set(pages)].join(', ')})`;
  }
  for (const {geometry:g} of result.verification?.pages||[]) {
    if(g&&[g.original,g.required,g.available].every(Number.isFinite)) status.textContent +=
      ` · Ancho original: ${g.original.toFixed(2)} pt; requerido: ${g.required.toFixed(2)} pt; disponible comprobado: ${g.available.toFixed(2)} pt${g.room?' · límite: '+roomDescription491(g.room):''}${Validation52.description(g)}`;
  }
  if (result.verification?.pages.some(n=>n.code === 'EVOLUTION_AUDIT_INCOMPLETE')) status.textContent += ' · Búsqueda final incompleta';
  if (result.retryMessage) status.textContent += ' · ' + result.retryMessage;
  meta.append(status);
  const state = section.group.dataset.state;
  if (state !== 'changed') {
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'quiet correct-pdf';
    const useCompatible47=state==='review'&&!result.matches&&result.verification?.pages?.some(t=>t.code==='FONT_MISSING_47')&&getPairs().length>0&&getPairs().every(p=>/^[0-9./-]{8,10}$/.test(p.find)&&/^[0-9./-]{8,10}$/.test(p.repl));
    retry.textContent = useCompatible47?'Usar Helvetica y revisar':'Corregir este PDF';
    if(useCompatible47)retry.title='Solo para este PDF. Se comprueban el tamaño, la posición y el color. El resultado queda para revisión visual.';
    retry.setAttribute('aria-label',retry.textContent+' · '+entry.path);
    retry.disabled = true;
    retry.addEventListener('click', () => correctPending(state, entry.path, useCompatible47));
    meta.append(retry);
  }
  if (result.originalFile && result.verification?.pageCount) {
    const compare = document.createElement('button');
    compare.type = 'button';
    compare.className = 'quiet compare-button';
    compare.textContent = 'Antes y después';
    compare.addEventListener('click', () => showComparison(entry,result));
    meta.append(compare);
  }
  if (result.blob) {
    const link = document.createElement('button');
    link.type = 'button';
    link.className = 'quiet download-link';
    link.textContent = result.error || !result.matches ? 'Original' : 'PDF';
    link.setAttribute('aria-label', `Descargar ${entry.path}`);
    link.addEventListener('click', () => download(result.blob, entry.path.split('/').at(-1)));
    meta.append(link);
  }
  item.append(path, meta);
  section.list.append(item);
  section.count.textContent = groupCount;
  section.group.hidden = false;
}

function resultSummary(job){return baseSummary5(job)+rule5Summary(job)}
function baseSummary5(job) {
  const aligned=[...job.results.values()].reduce((n,r)=>n+(r.aligned||0),0);
  if(aligned||job.onlySpacing){
    const replaced=[...job.results.values()].reduce((sum,r)=>sum+(r.spacingOnly?0:r.matches||0),0);
    return job.changed+' de '+job.total+' PDF con cambios. '+(replaced?replaced+(replaced===1?' reemplazo. ':' reemplazos. '):'')+aligned+(aligned===1?' bloque alineado.':' bloques alineados.')+(job.readFailures?' Revisa los archivos que no se pudieron leer.':'');
  }
  return `${job.matches} ${job.matches===1?'reemplazo':'reemplazos'} en ${job.changed} de ${job.total} PDF.` +
    (job.readFailures ? ' Vuelve a cargar los archivos que el navegador no pudo leer.' : '');
}

function countResult(job, result) {
  job.matches += result.matches;
  if (result.matches) job.changed++;
  if (result.verification?.status === 'verified') job.verified++;
  if (result.verification?.status === 'review') job.review++;
  if (result.error || result.verification?.status === 'failed') job.errors++;
  if (result.readFailed) job.readFailures++;
}

function refreshResults(job) {
  byId('locateNote').textContent = 'Lote ' + job.reportId;
  byId('locateNumber').value = '';
  const container = byId('resultList');
  const top = container.scrollTop;
  const expanded = new Set([...container.querySelectorAll('details[open]')].map(el => el.dataset.state));
  container.replaceChildren();
  const sections = makeResultGroups();
  Object.assign(job, {matches:0, changed:0, verified:0, review:0, errors:0, readFailures:0});
  let number = 0;
  for (const entry of job.entries) {
    const result = job.results.get(entry.path);
    if (!result) continue;
    countResult(job, result);
    const section = sections.get(resultGroup(result));
    renderResult(entry, result, ++number, section, section.list.childElementCount + 1);
  }
  const visible = [...sections.values()].filter(section => !section.group.hidden);
  for (const {group} of visible) group.open = visible.length === 1 || expanded.has(group.dataset.state);
  container.scrollTop = top;
}

async function combineCorrections(previous, next, spacingPass=false) {
  const prior = previous.verification;
  const check = next.verification;
  if(previous.matches && next.matches) {
    const {default:mu}=await mupdfModule;
    const final=await verifyCombinedOutput(await previous.originalFile.arrayBuffer(),await next.blob.arrayBuffer(),
      prior.pageCount,[...previous.edits,...next.edits],mu);
    if(final.status!=='verified')throw Error('La copia final difiere del original fuera de las ediciones verificadas.');
    check.checkedPages=final.checkedPages;
  }
  if(previous.rule5&&next.rule5&&next.rule5.status==='checked'&&previous.rule5.status==='repaired')next.rule5=previous.rule5;
  next.originalFile = previous.originalFile || next.originalFile;
  next.edits = [...(previous.edits || []), ...next.edits];
  const replacements=(previous.spacingOnly?0:previous.matches)+(next.spacingOnly?0:next.matches);
  if(replacements){next.matches=replacements;next.spacingOnly=false;}
  else{next.matches+=previous.matches;next.spacingOnly=next.matches>0;}
  next.aligned=(next.aligned||0)+(previous.aligned||0);
  if(previous.matches&&!previous.spacingOnly)next.spacingOnly=false;
  if(!prior)return;
  if(spacingPass){
    check.evolutionDates=prior.evolutionDates;
    check.checkedPages=Math.max(check.checkedPages,prior.checkedPages||0);
    if(check.status==='unchanged')check.status=prior.status;
  }
  check.attempted += prior.attempted;
  for (const key of Object.keys(check.typography)) {
    const old=prior.typography?.[key]||0;
    check.typography[key]=key==='maxReduction'?Math.max(check.typography[key],old):check.typography[key]+old;
  }
  // The final audit recomputes date findings. Keep earlier visual and protected-field warnings.
  for (const note of prior.pages) {
    if (!spacingPass && (note.code.startsWith('EVOLUTION_') || note.code === 'OCR_FAILED')) continue;
    if (note.code==='LAYOUT_REVIEW'&&next.edits.some(e=>e.page===note.page&&(e.layout||e.aligned)))continue;
    if (!check.pages.some(n => n.page === note.page && n.code === note.code)) check.pages.push(note);
  }
  if (check.pages.length) check.status = 'review';
}

async function correctPending(state, path, useCompatible47=false) {
  if (busy || !output || state === 'changed') return;
  const job = output;
  const targets = job.entries.filter(entry => {
    const result = job.results.get(entry.path);
    return result && (!path || entry.path === path) && resultGroup(result) === state;
  });
  if (!targets.length) return;
  const pairs = job.onlySpacing?[]:getPairs();
  clearPreparedZip();
  clearEvolutionReview();
  const flags = ['wholeWord','matchCase','ocrEnabled'].map(id => byId(id).checked);
  setBusy(true);
  const progress = byId('progress');
  progress.hidden = false;
  progress.value = 0;
  let corrected = 0, added = 0, failed = 0;
  try {
    for (const [index,entry] of targets.entries()) {
      byId('runStatus').textContent = `Revisando PDF ${index + 1} de ${targets.length}…`;
      await yieldToPage();
      const previous = job.results.get(entry.path);
      const pages = new Set();
      if (state === 'review') {
        for (const note of previous.verification.pages) if (note.page) pages.add(note.page);
      }
      try {
        const file = previous.blob || await entry.read();
        const next = await processFile({name:entry.path, file}, pairs, ...flags,
          {pages, onlySpacing:job.onlySpacing, edits:previous.edits, retryBlocked:state === 'blocked', fontChoice47:!!(path&&useCompatible47&&previous.verification?.pages?.some(t=>t.code==='FONT_MISSING_47'))});
        if (next.verification.status === 'failed') {
          failed++;
          previous.retryMessage = 'La corrección no pasó la verificación. Se conserva el resultado anterior';
        } else if (!next.matches && (state === 'review' || state === 'blocked')) {
          previous.retryMessage = 'Revisado sin cambios adicionales';
        } else {
          const count=next.matches;
          next.retryMessage = next.matches ? 'Corrección aplicada y comprobada' : 'Revisado sin cambios adicionales';
          await combineCorrections(previous, next,job.onlySpacing);
          added += count;
          if (count) corrected++;
          if(useCompatible47&&next.matches&&next.verification.pages.some(t=>t.code==='FONT_REVIEW_47')){
            next.verification.pages=next.verification.pages.filter(t=>t.code!=='FONT_MISSING_47'||!next.verification.pages.some(u=>u.code==='FONT_REVIEW_47'&&u.page===t.page));
            next.verification.status='review';
          }
          job.results.set(entry.path, next);
          if (next.blob !== previous.blob && (next.matches || previous.error)) {
            job.zipStatus = 'not_generated';
            job.zipIssue = null;
          }
        }
      } catch (error) {
        failed++;
        previous.retryMessage = previous.code === 'AMBIGUOUS_REPLACEMENT'
          ? 'Revisa la regla con varios destinos' : 'No se pudo corregir. Se conserva el resultado anterior';
      }
      progress.value = (index + 1) * 100 / targets.length;
    }
    refreshResults(job);
    byId('runStatus').textContent = `Revisados: ${targets.length} PDF · Corregidos: ${corrected} · Cambios nuevos: ${added}` +
      (failed ? ` · No se pudieron corregir: ${failed}` : '') + '. ' + resultSummary(job);
  } finally {
    progress.hidden = true;
    setBusy(false);
  }
}
