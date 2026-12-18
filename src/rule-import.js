// Una lista nunca se aplica parcialmente. Las filas vacías se omiten, pero un
// destino ausente no se puede interpretar como una orden de borrar texto.
const RULE_LIMITS = Object.freeze({fileMiB: 8, unpackedMiB: 32, rows: 2000, cell: 4096});

function ruleSeparator(line) {
  let quoted = false;
  let separator = ',';
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '"') {
      if (quoted && line[i + 1] === '"') i++;
      else quoted = !quoted;
    } else if (!quoted) {
      if (line[i] === '\t') return '\t';
      if (line[i] === ';') separator = ';';
    }
  }
  return separator;
}

function splitLine(line, delimiter = ruleSeparator(line)) {
  const parts = [];
  let field = '', quoted = false, closed = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (line[i+1] === '"') { field += '"'; i++; }
      else { quoted = false; closed = true; }
    } else if (ch === delimiter) {
      if (parts.length) throw new Error('Cada fila debe tener dos columnas.');
      parts.push(field.trim());
      field = '';
      closed = false;
    } else if (ch === '"') {
      if (closed || field.trim()) throw new Error('Las comillas deben encerrar todo el valor.');
      quoted = true;
    } else if (closed && ch.trim()) {
      throw new Error('Hay texto inesperado después de las comillas.');
    } else {
      field += ch;
    }
    if (field.length > RULE_LIMITS.cell) throw new Error('Usa valores de hasta 4.096 caracteres.');
  }
  if (quoted) throw new Error('Hay comillas sin cerrar en la lista.');
  parts.push(field.trim());
  return parts;
}

function textRuleRows(buffer, tsv) {
  let text;
  try {
    text = new TextDecoder('utf-8', {fatal: true}).decode(buffer);
  } catch {
    throw new Error('Guarda la lista de texto en UTF-8.');
  }
  const rows = [];
  let delimiter = tsv ? '\t' : null;
  for (const [line] of text.matchAll(/[^\r\n]+/g)) {
    if (!line.trim()) continue;
    if (rows.length > RULE_LIMITS.rows) throw new Error('La lista supera las 2.000 reglas.');
    delimiter ??= ruleSeparator(line);
    rows.push(splitLine(line, delimiter));
  }
  return rows;
}

// Solo se ejecuta en el Worker local. Los bytes del libro se transfieren como
// datos, nunca se concatenan con el código de la biblioteca.
function spreadsheetWorker() {
  self.onmessage = ({data: {buffer, maxRows}}) => {
    try {
      const book = XLSX.read(buffer, {
        type: 'array', sheets: 0, sheetRows: maxRows + 2, cellHTML: false
      });
      const sheet = book.Sheets[book.SheetNames[0]];
      if (!sheet || !sheet['!ref']) throw Error();
      const range = XLSX.utils.decode_range(sheet['!fullref'] || sheet['!ref']);
      if (range.e.r > maxRows) {
        self.postMessage({error: 'La primera hoja supera las 2.001 filas, incluida la cabecera.'});
        return;
      }
      if (range.e.c - range.s.c !== 1) {
        self.postMessage({error: 'La primera hoja debe tener dos columnas.'});
        return;
      }
      // sheet_to_json puede omitir celdas de error o fórmulas sin resultado.
      // Una celda omitida nunca debe convertirse en una orden de borrado.
      for (const [address, cell] of Object.entries(sheet)) {
        if (address.startsWith('!')) continue;
        const {r, c} = XLSX.utils.decode_cell(address);
        if (r < range.s.r || r > range.e.r || c < range.s.c || c > range.e.c ||
            cell.t === 'e' || (cell.f && cell.v == null)) {
          self.postMessage({error: 'La hoja contiene una celda fuera de rango o sin resultado válido.'});
          return;
        }
      }
      const rows = XLSX.utils.sheet_to_json(sheet, {header: 1, raw: false, blankrows: false});
      self.postMessage({rows});
    } catch {
      self.postMessage({error: 'No se pudo leer la primera hoja. Comprueba el formato y la contraseña.'});
    }
  };
}

async function excelRuleRows(buffer, xlsx) {
  const bytes = new Uint8Array(buffer);
  if (xlsx) {
    if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new Error('El archivo no tiene formato XLSX.');
    let total = 0;
    const entries = await zipEntries(buffer, {
      checkCount(n) {
        if (n > ARCHIVE_LIMITS.entries) throw new Error('El XLSX contiene demasiadas entradas.');
      },
      addSize(size) {
        if (!Number.isSafeInteger(size) || size < 0) throw new Error('Tamaño de entrada XLSX inválido.');
        total += size;
        if (total > RULE_LIMITS.unpackedMiB * 2**20) throw new Error('El XLSX supera 32 MiB descomprimidos.');
      }
    });
    if (!entries.some(e => e.path === '[Content_Types].xml' && !e.directory)) {
      throw new Error('El archivo no tiene formato XLSX.');
    }
    // Validar también los tamaños reales y CRC antes de pasar el contenedor a SheetJS.
    for (const item of entries) if (!item.directory) await item.read();
  } else {
    const ole = [0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1].every((b,i) => bytes[i] === b);
    const biff = bytes[0] === 0x09 && [0,2,4,8].includes(bytes[1]);
    if (!ole && !biff) throw new Error('El archivo no tiene formato XLS.');
  }
  const code = new Blob([byId('sheetjs').textContent, '\n(', spreadsheetWorker.toString(), ')();'],
    {type: 'text/javascript'});
  const url = URL.createObjectURL(code);
  let worker, timer;
  try {
    worker = new Worker(url);
    return await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error('Se agotó el tiempo de lectura de Excel. Divide la lista.')), 30000);
      worker.onerror = event => {
        event.preventDefault();
        reject(new Error('No se pudo iniciar el lector local de Excel.'));
      };
      worker.onmessage = ({data}) => data.error ? reject(new Error(data.error)) : resolve(data.rows);
      worker.postMessage({buffer, maxRows: RULE_LIMITS.rows}, [buffer]);
    });
  } finally {
    clearTimeout(timer);
    worker?.terminate();
    URL.revokeObjectURL(url);
  }
}

async function readRulePairs(file) {
  if (!/\.(?:xlsx?|txt|csv|tsv)$/i.test(file.name)) throw new Error('Elige un archivo TXT, CSV, TSV, XLS o XLSX.');
  if (!file.size || file.size > RULE_LIMITS.fileMiB * 2**20) throw new Error('La lista está vacía o supera 8 MiB.');
  const buffer = await file.arrayBuffer();
  const rows = /\.xlsx?$/i.test(file.name)
    ? await excelRuleRows(buffer, /\.xlsx$/i.test(file.name))
    : textRuleRows(buffer, /\.tsv$/i.test(file.name));
  const pairs = [];
  for (const [i, row] of rows.entries()) {
    const find = String(row[0] ?? '').trim(), repl = String(row[1] ?? '').trim();
    if (!i && isHeaderLike(find, repl) && row.length === 2) continue;
    if (row.length !== 2 || !find || row[1] == null) {
      throw new Error('Cada fila debe tener dos columnas y un texto que buscar. Revisa la fila ' + (i + 1) + '.');
    }
    if ([find, repl].some(s => s.length > RULE_LIMITS.cell || /[\r\n\0]/.test(s))) {
      throw new Error('Usa valores de una línea de hasta 4.096 caracteres. Revisa la fila ' + (i + 1) + '.');
    }
    pairs.push({find, repl});
  }
  if (!pairs.length) throw new Error('No se encontraron reglas de reemplazo en la lista.');
  if (pairs.length + getPairs().length > RULE_LIMITS.rows) throw new Error('La importación supera las 2.000 reglas.');
  return pairs;
}

async function importRuleFile(file) {
  if (busy || !file) return;
  setBusy(true);
  try {
    const pairs = await readRulePairs(file);
    const fragment = document.createDocumentFragment();
    for (const {find, repl} of pairs) addPairRow(find, repl, fragment);
    if (pairsEl.children.length === 1 &&
        !pairsEl.querySelector('.findBox').value && !pairsEl.querySelector('.replBox').value) {
      pairsEl.replaceChildren();
    }
    pairsEl.append(fragment);
    invalidateOutput();
    const count = pairs.length === 1 ? '1 regla importada' : pairs.length + ' reglas importadas';
    showMessage(byId('rulesStatus'), count + ' de ' + file.name + '.');
  } catch (error) {
    showMessage(byId('rulesStatus'), error.message || 'No se pudo leer la lista.', true);
  } finally {
    setBusy(false);
  }
}
