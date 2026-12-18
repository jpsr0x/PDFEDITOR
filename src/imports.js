async function readDirectoryHandle(handle, path = handle.name, entries = []) {
  entries.push(directoryEntry(path));
  for await (const child of handle.values()) {
    const childPath = `${path}/${child.name}`;
    if (child.kind === 'directory') await readDirectoryHandle(child, childPath, entries);
    else entries.push(deferredFileEntry(childPath, () => child.getFile()));
  }
  return entries;
}

async function readDroppedDirectory(directory, path = directory.name, entries = []) {
  const reader = directory.createReader();
  entries.push(directoryEntry(path));
  for (;;) {
    const batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
    if (!batch.length) break;
    for (const child of batch) {
      const childPath = `${path}/${child.name}`;
      if (child.isDirectory) await readDroppedDirectory(child, childPath, entries);
      else entries.push(deferredFileEntry(childPath, () => new Promise((resolve, reject) => child.file(resolve, reject))));
    }
  }
  return entries;
}

function fromFolderPicker(selected) {
  const roots = new Map();
  for (const file of selected) {
    const path = file.webkitRelativePath;
    if (!path.includes('/')) continue;
    const root = path.split('/')[0];
    if (!roots.has(root)) roots.set(root, []);
    roots.get(root).push(fileEntry(path, file));
  }
  return [...roots].map(([name, entries]) => ({name, load: () => entries}));
}

function entriesNow() {
  return groups.flatMap(group => group.entries);
}

function indexPaths(entries) {
  const files = new Map();
  const directories = new Map();
  const folder = path => {
    const key = path.normalize('NFC').toLowerCase();
    if (files.has(key) || (directories.has(key) && directories.get(key) !== path)) {
      throw new Error(`Ya existe una ruta que coincide con «${path}».`);
    }
    directories.set(key, path);
  };
  for (const entry of entries) {
    const parts = entry.path.split('/');
    for (let i = 1; i < parts.length; i++) folder(parts.slice(0, i).join('/'));
    if (entry.directory) {
      folder(entry.path);
    } else {
      const key = entry.path.normalize('NFC').toLowerCase();
      if (files.has(key) || directories.has(key)) {
        throw new Error(`Ya existe una ruta que coincide con «${entry.path}».`);
      }
      files.set(key, entry.path);
    }
  }
  return directories;
}

function showMessage(element, message, error = false) {
  element.textContent = message;
  element.hidden = !message;
  element.classList.toggle('error', error);
}

function readError(error) {
  if (error?.name === 'EncodingError' || /URI supplied to the API|Data URL/i.test(error?.message ?? '')) {
    return 'El navegador no pudo leer esta ruta. Usa «Elegir carpeta» o carga la carpeta en un ZIP.';
  }
  return error?.message;
}

function diagnosticIssue(error, defaultCode) {
  if (error instanceof ArchiveLimitError) return 'ARCHIVE_LIMIT';
  const message = error?.message ?? '';
  if (error?.name === 'EncodingError' || /URI supplied to the API|Data URL/i.test(message)) return 'BROWSER_PATH_ERROR';
  if (['NotReadableError', 'NotFoundError', 'NotAllowedError'].includes(error?.name)) return 'FILE_READ_ERROR';
  if (message.includes('varios destinos')) return 'AMBIGUOUS_REPLACEMENT';
  if (message.includes('cargar el motor PDF')) return 'PDF_ENGINE_UNAVAILABLE';
  if (message.includes('fuera del reemplazo o dejó parte')) return 'UNSAFE_TEXT_REMOVAL';
  if (message.includes('No se encontraron PDF')) return 'NO_PDFS_FOUND';
  if (message.includes('Ya existe una ruta')) return 'DUPLICATE_PATH';
  return defaultCode;
}

async function importSources(sources) {
  if (busy || !sources.length) return;
  setBusy(true);
  showMessage(byId('fileError'), '');
  importIssues = [];
  const errors = [];
  try {
    for (const source of sources) {
      byId('runStatus').textContent = `Leyendo ${source.name}…`;
      await yieldToPage();
      try {
        const entries = await source.load();
        if (!entries.some(entry => !entry.directory && isPdf(entry.path))) {
          throw new Error('No se encontraron PDF.');
        }
        indexPaths([...entriesNow(), ...entries]);
        groups.push({name: source.name, entries});
        invalidateOutput();
      } catch (error) {
        const reason = readError(error) || 'Revisa que el archivo esté completo y sin contraseña.';
        errors.push(`${source.name} · ${reason}`);
        importIssues.push(diagnosticIssue(error, 'IMPORT_FAILED'));
      }
    }
  } finally {
    showMessage(byId('fileError'), errors.join('\n'), true);
    renderSources();
    setBusy(false);
  }
}

function renderSources() {
  const container = byId('fileList');
  container.replaceChildren();
  for (const group of groups) {
    const source = document.createElement('div');
    source.className = 'source';
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    const name = document.createElement('span');
    name.className = 'source-summary';
    name.textContent = group.name;
    const count = document.createElement('span');
    count.className = 'source-count';
    const pdfs = group.entries.filter(entry => !entry.directory && isPdf(entry.path));
    count.textContent = `${pdfs.length} PDF`;
    summary.append(name, count);
    details.append(summary);
    details.addEventListener('toggle', () => {
      if (!details.open || details.childElementCount > 1) return;
      const paths = document.createElement('ul');
      paths.className = 'paths';
      for (const entry of pdfs) {
        const item = document.createElement('li');
        item.textContent = entry.path;
        paths.append(item);
      }
      details.append(paths);
    });
    const remove = document.createElement('button');
    remove.className = 'quiet source-remove';
    remove.type = 'button';
    remove.textContent = 'Quitar';
    remove.setAttribute('aria-label', `Quitar ${group.name}`);
    remove.disabled = busy;
    remove.addEventListener('click', () => {
      groups.splice(groups.indexOf(group), 1);
      invalidateOutput();
      renderSources();
      refresh();
    });
    source.append(details, remove);
    container.append(source);
  }
  container.hidden = groups.length === 0;
}

function addPairRow(find = '', repl = '', container = pairsEl) {
  const row = document.createElement('div');
  row.className = 'row';
  const before = document.createElement('input');
  before.type = 'text';
  before.className = 'findBox';
  before.placeholder = 'Texto original';
  before.setAttribute('aria-label', 'Buscar');
  before.value = dateListValue(find);
  const after = document.createElement('input');
  after.type = 'text';
  after.className = 'replBox';
  after.placeholder = 'Texto nuevo';
  after.setAttribute('aria-label', 'Reemplazar con');
  after.value = dateListValue(repl);
  for (const input of [before, after]) {
    input.autocapitalize = 'off';
    input.setAttribute('autocorrect', 'off');
    input.spellcheck = false;
  }
  const arrow = document.createElement('span');
  arrow.className = 'arrow';
  arrow.setAttribute('aria-hidden', 'true');
  arrow.textContent = '→';
  const remove = document.createElement('button');
  remove.className = 'removePair';
  remove.type = 'button';
  remove.textContent = '×';
  remove.setAttribute('aria-label', 'Eliminar esta regla');
  remove.addEventListener('click', () => {
    row.remove();
    if (!pairsEl.children.length) addPairRow();
    invalidateOutput();
    refresh();
  });
  row.append(before, arrow, after, remove);
  container.append(row);
  return before;
}

function isHeaderLike(a, b) {
  return /^(buscar|find|search|old|antes)$/i.test(a) &&
    /^(reemplazar( con| por)?|replace( with)?|new|despu[eé]s)$/i.test(b);
}
