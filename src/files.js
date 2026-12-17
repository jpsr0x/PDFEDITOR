function resultGroup(result) {
  if (result.error) {
    return ['AMBIGUOUS_REPLACEMENT', 'UNSAFE_TEXT_REMOVAL'].includes(result.code) ? 'blocked' : 'error';
  }
  if (result.verification.status === 'failed') return 'blocked';
  if (result.verification.status === 'review' || result.ocrFailed || result.noText) return 'review';
  return result.matches ? 'changed' : 'unmatched';
}

function safePath(name, directory = false) {
  const normalized = name.replaceAll('\\', '/');
  const path = directory ? normalized.replace(/\/+$/, '') : normalized;
  const parts = path.split('/');
  if (parts.some(part => !part || part === '.' || part === '..' || /[:\u0000-\u001f]/.test(part))) {
    throw new Error(`Ruta inválida: ${name}`);
  }
  return path;
}

function fileEntry(path, file) {
  return {path: safePath(path), directory: false, read: () => Promise.resolve(file), date: new Date(file.lastModified)};
}

function deferredFileEntry(path, getFile) {
  const entry = {path: safePath(path), directory: false};
  entry.read = async () => {
    const file = await getFile();
    entry.date = new Date(file.lastModified);
    return file;
  };
  return entry;
}

function directoryEntry(path) {
  return {path: safePath(path, true), directory: true};
}
