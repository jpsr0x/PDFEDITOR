byId('folderBtn').addEventListener('click', () => byId('folderInput').click());

byId('browseBtn').addEventListener('click', () => byId('fileInput').click());
byId('fileInput').addEventListener('change', event => {
  const selected = [...event.target.files];
  event.target.value = '';
  importSources(selected.map(asSource).filter(Boolean));
});
byId('folderInput').addEventListener('change', event => {
  const sources = fromFolderPicker(event.target.files);
  event.target.value = '';
  importSources(sources);
});
drop.addEventListener('dragover', event => {
  event.preventDefault();
  if (!busy) drop.classList.add('over');
});
drop.addEventListener('dragleave', event => {
  if (!drop.contains(event.relatedTarget)) drop.classList.remove('over');
});
drop.addEventListener('drop', async event => {
  event.preventDefault();
  drop.classList.remove('over');
  const transfer = event.dataTransfer;
  const fallback = [...transfer.files].map(asSource).filter(Boolean);
  const sources = await Promise.all([...transfer.items].filter(item => item.kind === 'file').map(async item => {
    const entry = item.webkitGetAsEntry?.();
    const file = item.getAsFile();
    if (entry?.isFile && file) return asSource(file);
    const handle = await item.getAsFileSystemHandle?.().catch(() => null);
    if (handle?.kind === 'directory') return {name: handle.name, load: () => readDirectoryHandle(handle)};
    if (entry?.isDirectory) return {name: entry.name, load: () => readDroppedDirectory(entry)};
    return file ? asSource(file) : null;
  }));
  const recognized = sources.filter(Boolean);
  importSources(recognized.length ? recognized : fallback);
});
byId('clearFiles').addEventListener('click', () => {
  groups.length = 0;
  importIssues = [];
  showMessage(byId('fileError'), '');
  invalidateOutput();
  renderSources();
  refresh();
});
byId('importBtn').addEventListener('click', () => byId('importInput').click());
function renderPresetPreview() {
  const list=byId('presetPreview');
  list.replaceChildren();
  if (byId('presetRules').hidden || !byId('previewRules').open) return;
  const items=document.createDocumentFragment();
  const config=dateConfig(), executable=new Set(getPairs(config).map(p=>p.find));
  for (const {find,repl} of monthlyPairs(config,false,true)) {
    items.append(rvNode('li',find+' → '+repl+(executable.has(find)?'':' · Propuesta de calendario (no se aplica)')));
  }
  list.append(items);
}
function dateOptionsChanged(event) {
  const manual = byId('ruleBlock').value === 'manual';
  byId('manualRules').hidden = !manual;
  byId('manualDateFormat').hidden = !manual;
  if (event.target === byId('ruleBlock')) byId('dateOptions').open = !manual;
  byId('presetRules').hidden = manual;
  invalidateOutput();
  renderPresetPreview();
  refresh();
}
for (const id of ['ruleBlock','monthBlocks','targetMonthGrid','slashOrder','reviewOrder']) {
  byId(id).addEventListener('change', dateOptionsChanged);
}
for (const id of ['sourceYear','targetYear']) {
  byId(id).addEventListener('input', dateOptionsChanged);
}
byId('previewRules').addEventListener('toggle',renderPresetPreview);
byId('importInput').addEventListener('change', event => {
  const [file] = event.target.files;
  event.target.value = '';
  importRuleFile(file);
});
byId('addPairBtn').addEventListener('click', () => {
  const input = addPairRow();
  input.focus();
  refresh();
});
byId('clearPairs').addEventListener('click', () => {
  pairsEl.replaceChildren();
  addPairRow();
  showMessage(byId('rulesStatus'), '');
  invalidateOutput();
  refresh();
});
function cleanDateInput(input) {
  const cleaned = dateListValue(input.value);
  if (cleaned === input.value) return false;
  input.value = cleaned;
  return true;
}
pairsEl.addEventListener('input', event => {
  // Al escribir, esperar a que se confirme el campo para admitir segundos.
  if (!event.isComposing && (event.inputType==='insertFromPaste' || event.data?.length>1)) {
    cleanDateInput(event.target);
  }
  invalidateOutput();
  refresh();
});
pairsEl.addEventListener('change', event => {
  if (!cleanDateInput(event.target)) return;
  invalidateOutput();
  refresh();
});
for (const id of ['wholeWord', 'matchCase', 'ocrEnabled', 'preserveOriginalDesign', 'reflowDates541', 'alignHeader43']) {
  byId(id).addEventListener('change', () => {
    invalidateOutput();
    refresh();
  });
}
byId('fitMode54').addEventListener('change',()=>{
  byId('designHelp').textContent=({faithful:'Conserva la fuente y el diseño. Si el cambio no cabe, mantiene el original.',adaptive:'Reduce el tamaño de la letra hasta el límite elegido. Revisa los ajustes.',flexible:'Permite variar la tipografía. Revisa el resultado antes de usarlo.'})[byId('fitMode54').value];
  byId('preserveOriginalDesign').checked=byId('fitMode54').value!=='flexible';
  byId('fitLimitBox54').hidden=byId('fitMode54').value!=='adaptive';
  invalidateOutput();refresh();
});
byId('fitLimit54').addEventListener('change',()=>{invalidateOutput();refresh();});
byId('largeArchiveMode').addEventListener('change',()=>{byId('archiveLimits').textContent=archiveLimitsText();});
byId('cancel50').addEventListener('click',cancelFlow50);
byId('runBtn').addEventListener('click',()=>runBatch());
byId('previewBatchBtn').addEventListener('click',()=>previewBatch());
byId('spacing43').addEventListener('click',()=>runBatch(true));
byId('zipBtn').addEventListener('click', () => downloadBatch());
byId('diagnosticBtn').addEventListener('click', downloadDiagnostic);
byId('diagnosticPdfBtn').addEventListener('click', downloadDiagnosticPdf);
byId('locateForm').addEventListener('submit', locateDocument);
byId('ruleConflicts').addEventListener('toggle', () => showRuleConflicts(getPairs()));
window.addEventListener('DOMContentLoaded', () => {
  const copy = document.documentElement.cloneNode(true);
  cleanPage = '<!doctype html>\n' + copy.outerHTML;
  initDateControls();
  initCalendar51();
  Validation52.init();
  byId('archiveLimits').textContent = archiveLimitsText();
  addPairRow();
  refresh();
}, {once: true});
byId('downloadToolBtn').addEventListener('click', () => {
  download(new Blob([cleanPage], {type: 'text/html;charset=utf-8'}), 'Editor PDF 5.5.1.html');
});
