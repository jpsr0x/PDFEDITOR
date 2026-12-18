const assert = require('node:assert/strict');
require('./load-editor.cjs');

function checkSearch() {
  const search = (text, find) => {
    const rules = compilePairs([{find, repl: 'X'}], false, false);
    return findMatches(text, rules).map(({start, end, source}) => [start, end, source]);
  };
  assert.deepEqual(search('ALFA 12 Alfa', 'alfa'), [[0, 4, 'ALFA'], [8, 12, 'Alfa']]);
  assert.deepEqual(search('UNO\t DOS', 'uno dos'), [[0, 8, 'UNO\t DOS']]);
  assert.deepEqual(search('A\r\nB', 'A B'), [[0, 4, 'A\r\nB']]);
  assert.deepEqual(search('📄 Cafe\u0301 Café', 'café'), [[3, 8, 'Cafe\u0301'], [9, 13, 'Café']]);
  assert.deepEqual(search('👩‍💻', '👩'), []);
  assert.deepEqual(search('👩‍💻', '💻'), []);
  assert.deepEqual(search('👩‍💻', '👩‍💻'), [[0, 5, '👩‍💻']]);
}

// El origen del mapa es (3, -3). Hay 39 bytes RGB y dos de relleno por fila.
// Alterar cada byte por separado verifica tanto los bordes como los bloques de 32 bits.
function checkRaster(mu, offset) {
  const stride = 41;
  const pixels = new Uint8Array(new ArrayBuffer(offset + stride * 6), offset);
  const page = data => ({
    getBounds: () => [2, -2, 32 / 3, 2],
    toPixmap: () => ({
      getX: () => 3, getY: () => -3, getWidth: () => 13, getHeight: () => 6,
      getStride: () => stride, getNumberOfComponents: () => 3, getPixels: () => data,
      destroy() {}
    })
  });
  const before = page(pixels.slice()), after = page(pixels);
  const areas = [[8, 0, 12, 2], [4, -2, 6, 0], [5.5, -1, 7, 1], [-8, 1, 3, 3], [20, -2, 25, 2]];
  const compare = (outlined, visible) => sameRasterOutsideAreas(before, after, areas, mu, outlined, visible);
  for (let i = 0; i < pixels.length; i++) {
    const x = Math.floor((i % stride) / 3), y = Math.floor(i / stride);
    const inside = (x >= 9 && y >= 3) || (x >= 3 && x < 6 && y < 3) ||
      (x >= 5 && x < 8 && y >= 1 && y < 5) || (x < 2 && y >= 4);
    pixels[i] = 1;
    assert.equal(compare(), inside || x >= 13, 'offset=' + offset + ', byte=' + i);
    pixels[i] = 0;
  }
  // Comprobar la visibilidad según el orden original, antes de ordenar las máscaras.
  pixels[3 * stride + 9 * 3] = 1;
  assert.equal(compare([0]), true);
  assert.equal(compare([1]), 'OUTLINES_INVISIBLE');
  assert.equal(compare([], [1]), 'GLIFO_NO_VISIBLE');
}

async function checkDocuments() {
  const fits = (width, height) => canRasterizePage({getBounds: () => [0, 0, width, height]}, 2);
  assert.ok(fits(2048, 2048));
  assert.ok(!fits(2048.1, 2048));
  assert.ok(!fits(16384, 1));
  assert.ok(!fits(0, 10));
  assert.equal(hasSignatureHint(Buffer.from('/FT\0/Sig')), true);
  assert.equal(hasSignatureHint(Buffer.from('/Type /Signature')), false);

  const doc = await PDFLib.PDFDocument.create();
  doc.addPage([260, 200]).drawText('ALFA ALFA', {x: 8, y: 25, size: 12});
  const plain = await doc.save();
  const pairs = [{find: 'ALFA', repl: 'BETA'}], flags = [true, true, false];
  const scan = await preflightFile49({path: 'control.pdf'}, new Blob([plain]), pairs, flags);
  assert.deepEqual([scan.raw, scan.measured], [2, 2]);

  // Una segunda página sobredimensionada debe proteger el documento completo.
  doc.addPage([2049, 2048]);
  for (const [bytes, code, page] of [
    [await doc.save(), 'PAGE_RASTER_LIMIT', 2],
    [Buffer.concat([plain, Buffer.from('\n% /ByteRange\0[0 1 2 3]\n')]), 'SIGNED_BLOCK', null]
  ]) {
    const file = new Blob([bytes]), name = code + '.pdf';
    const scan = await preflightFile49({path: name}, file, pairs, flags);
    assert.equal(scan.blocked, true);
    assert.deepEqual(scan.notes, [{code, page}]);
    const result = await processFile({name, file}, pairs, ...flags, null);
    assert.equal(result.matches, 0);
    assert.equal(result.verification.status, 'failed');
    assert.deepEqual(result.verification.pages, [{code, page}]);
    assert.deepEqual(Buffer.from(await result.blob.arrayBuffer()), Buffer.from(bytes));
  }
}

(async () => {
  checkSearch();
  const {default: mu} = await loadLocalMuPDF();
  checkRaster(mu, 4);
  checkRaster(mu, 1);
  await checkDocuments();
  console.log('Búsqueda, máscaras RGB, firmas y tamaño de página comprobados.');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
