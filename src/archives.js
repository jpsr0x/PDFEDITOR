// Límites conjuntos para los ZIP y RAR cargados, incluidos los archivos auxiliares.
const ARCHIVE_LIMITS = Object.freeze({entries: 2000, packedMiB: 128, unpackedMiB: 256});
const LARGE_ARCHIVE_PACKED_MIB = 256;
function activeArchiveLimits(){
  return {...ARCHIVE_LIMITS, packedMiB: byId('largeArchiveMode')?.checked ? LARGE_ARCHIVE_PACKED_MIB : ARCHIVE_LIMITS.packedMiB};
}
const archiveUsage = new WeakMap();
class ArchiveLimitError extends Error {}

function archiveLimitsText() {
  const {entries, packedMiB, unpackedMiB} = activeArchiveLimits();
  return `ZIP y RAR por lote · Hasta ${entries} archivos y carpetas, ${packedMiB} MiB comprimidos y ${unpackedMiB} MiB descomprimidos. Sin contraseña ni volúmenes divididos.`;
}

function archiveBudget(file) {
  const {entries, packedMiB, unpackedMiB} = activeArchiveLimits();
  let available = entries, packed = packedMiB * 2**20, unpacked = unpackedMiB * 2**20;
  // Solo cuentan las importaciones aceptadas que el usuario aún conserva.
  for (const group of groups) {
    const usage = archiveUsage.get(group.entries);
    if (!usage) continue;
    available -= group.entries.length;
    packed -= usage.packed;
    unpacked -= usage.unpacked;
  }
  if (file.size > packed) {
    const mib = n => (n/2**20).toFixed(1);
    throw new ArchiveLimitError(`El lote supera los ${packedMiB} MiB comprimidos (archivo: ${mib(file.size)} MiB; presupuesto restante: ${mib(Math.max(0,packed))} MiB). ${packedMiB < LARGE_ARCHIVE_PACKED_MIB ? 'Puedes activar el modo de archivos grandes antes de cargarlo, si dispones de memoria suficiente, o elegir la carpeta descomprimida.' : 'Divide el lote o elige la carpeta descomprimida.'}`);
  }
  let total = 0;
  return {
    checkCount(count) {
      if (count > available) throw new ArchiveLimitError(`El lote supera los ${entries} archivos y carpetas en ZIP y RAR. Divide el lote.`);
    },
    addSize(bytes) {
      if (!Number.isSafeInteger(bytes) || bytes < 0) throw new Error('Tamaño descomprimido inválido.');
      total += bytes;
      if (total > unpacked) throw new ArchiveLimitError(`El lote supera los ${unpackedMiB} MiB descomprimidos. Divide el lote.`);
    },
    finish(items) {
      archiveUsage.set(items, {packed: file.size, unpacked: total});
      return items;
    }
  };
}

// JSZip construye todos los objetos antes de devolver la lista. Comprobar primero
// el número real de registros del directorio central, incluso si hay duplicados.
function checkZipDirectory(buffer, budget) {
  const data = new DataView(buffer);
  const u16 = offset => data.getUint16(offset, true);
  const u32 = offset => data.getUint32(offset, true);
  const invalid = new Error('El directorio del ZIP está incompleto o dañado.');
  let end = data.byteLength - 22;
  const first = Math.max(0, end - 65535); // Longitud máxima del comentario.
  while (end >= first && u32(end) !== 0x06054b50) end--;
  if (end < first || end + 22 + u16(end + 20) !== data.byteLength) throw invalid;
  if (u16(end + 4) || u16(end + 6) || u16(end + 8) !== u16(end + 10)) {
    throw new Error('No se admiten archivos ZIP divididos en volúmenes.');
  }
  let count = u16(end + 10), length = u32(end + 12);
  if (count === 0xffff || length === 0xffffffff || u32(end + 16) === 0xffffffff) {
    // ZIP64 de un volumen con registros de fin y localizador estándar.
    if (end < 76 || u32(end - 20) !== 0x07064b50 || u32(end - 76) !== 0x06064b50) throw invalid;
    end -= 76;
    if (data.getBigUint64(end + 4, true) !== 44n || data.getBigUint64(end + 64, true) !== BigInt(end)) throw invalid;
    if (u32(end + 16) || u32(end + 20) || u32(end + 60) || u32(end + 72) !== 1 ||
        data.getBigUint64(end + 24, true) !== data.getBigUint64(end + 32, true)) {
      throw new Error('No se admiten archivos ZIP divididos en volúmenes.');
    }
    count = Number(data.getBigUint64(end + 32, true));
    length = Number(data.getBigUint64(end + 40, true));
  }
  budget.checkCount(count);
  let cursor = end - length;
  for (let i = 0; i < count; i++) {
    if (cursor < 0 || cursor + 46 > end || u32(cursor) !== 0x02014b50) throw invalid;
    if (u16(cursor + 8) & 1) throw new Error('El ZIP tiene archivos protegidos con contraseña.');
    // JSZip sustituye las entradas declaradas vacías por una promesa sin CRC.
    // Rechazar las incoherencias antes de que se pierdan esos metadatos.
    const size = u32(cursor + 24);
    if (size === 0 && u32(cursor + 16) !== 0) throw new Error('El CRC de una entrada vacía del ZIP no coincide.');
    if (u16(cursor + 10) === 0 && size !== u32(cursor + 20) &&
        size !== 0xffffffff && u32(cursor + 20) !== 0xffffffff) throw invalid;
    cursor += 46 + u16(cursor + 28) + u16(cursor + 30) + u16(cursor + 32);
  }
  if (cursor !== end) throw invalid;
  return count;
}

// El tamaño correcto no descarta daños en una entrada. Comprobar el CRC
// durante la extracción diferida, sin descomprimir el lote entero en memoria.
const zipCrcTable = Uint32Array.from({length:256},(_,i)=>{
  for (let bit=0;bit<8;bit++) i=(i>>>1)^((i&1)?0xedb88320:0);
  return i;
});
function readZipBlob(item, bytes) {
  // Mantener la lectura diferida y detener el flujo antes de acumular más de lo declarado.
  return new Promise((resolve, reject) => {
    const stream = item.internalStream('uint8array');
    const chunks = [];
    let size = 0, crc = -1;
    const mismatch = new Error('El tamaño extraído del ZIP no coincide con el declarado.');
    stream.on('data', chunk => {
      size += chunk.byteLength;
      if (size > bytes) {
        stream.pause();
        chunks.length = 0;
        reject(mismatch);
        return;
      }
      for (let i=0;i<chunk.length;i++) crc=(crc>>>8)^zipCrcTable[(crc^chunk[i])&255];
      chunks.push(chunk);
    }).on('error', error => {
      reject(error?.message?.includes('uncompressed data size mismatch') ? mismatch : error);
    }).on('end', () => {
      if (size !== bytes) return reject(mismatch);
      if (item._data.crc32!=null && (crc^(-1))!==(item._data.crc32|0)) {
        return reject(new Error('El CRC no coincide. La entrada del ZIP está dañada.'));
      }
      try { resolve(new Blob(chunks)); } catch (error) { reject(error); }
    }).resume();
  });
}

async function zipEntries(data, budget) {
  const count = checkZipDirectory(data, budget);
  const zip = await JSZip.loadAsync(data);
  const items = Object.values(zip.files);
  if (items.length !== count) throw new Error('El ZIP tiene rutas duplicadas o un directorio incoherente.');
  const entries = items.map(item => {
    const path = safePath(item.unsafeOriginalName ?? item.name, item.dir);
    if (item.dir) return directoryEntry(path);
    // JSZip 3.10.1 representa los archivos vacíos con una promesa en lugar de metadatos.
    const bytes = item._data.uncompressedSize ?? 0;
    budget.addSize(bytes);
    return {path, directory: false, read: () => readZipBlob(item, bytes), date: item.date};
  });
  return entries;
}

async function readZip(file) {
  const budget = archiveBudget(file);
  return budget.finish(await zipEntries(await file.arrayBuffer(), budget));
}

async function readRar(file) {
  const budget = archiveBudget(file);
  const [{createExtractorFromData}, wasmBinary] = rarModule ??= localRar();
  const extractor = await createExtractorFromData({wasmBinary, data: await file.arrayBuffer()});
  try {
    const listing = extractor.getFileList();
    if (listing.arcHeader.flags.volume) throw new Error('El RAR está dividido en varios volúmenes.');
    const entries = [];
    for (const header of listing.fileHeaders) {
      budget.checkCount(entries.length + 1);
      if (header.flags.encrypted) throw new Error('El RAR tiene archivos protegidos con contraseña.');
      budget.addSize(header.unpSize);
      const directory = header.flags.directory;
      entries.push({path: safePath(header.name, directory), directory});
    }
    indexPaths(entries);
    let index = 0;
    const incomplete = new Error('La extracción del RAR no coincide con su lista de archivos.');
    for (const {fileHeader: header, extraction} of extractor.extract().files) {
      const entry = entries[index++];
      if (!entry || entry.directory !== header.flags.directory || entry.path !== safePath(header.name, entry.directory)) throw incomplete;
      if (!entry.directory) {
        if (!extraction || extraction.byteLength !== header.unpSize) throw incomplete;
        const blob = new Blob([extraction]);
        const date = new Date(header.time);
        entry.read = () => Promise.resolve(blob);
        if (Number.isFinite(date.getTime())) entry.date = date;
      }
      await yieldToPage();
    }
    if (index !== entries.length) throw incomplete;
    return budget.finish(entries);
  } catch (error) {
    if (['ERAR_MISSING_PASSWORD', 'ERAR_BAD_PASSWORD'].includes(error?.reason)) {
      throw new Error('El RAR está protegido con contraseña.');
    }
    if (error?.reason || !(error instanceof Error)) throw new Error('No se pudo leer el RAR. Comprueba que no esté dañado.');
    throw error;
  } finally {
    // node-unrar-js 2.0.2 solo cierra el archivo si se consume todo el iterador.
    if (extractor._archive) extractor.closeArc();
    if (extractor.unrar.extractor === extractor) extractor.unrar.extractor = null;
  }
}

function asSource(file) {
  if (/\.zip$/i.test(file.name)) return {name: file.name, load: () => readZip(file)};
  if (/\.rar$/i.test(file.name)) return {name: file.name, load: () => readRar(file)};
  if (isPdf(file.name)) return {name: file.name, load: () => [fileEntry(file.name, file)]};
  return null;
}
