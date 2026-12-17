// En una palabra, escribir una letra en un flujo nuevo rompe el orden de lectura.
// Con fuentes estándar de un byte se puede conservar el orden del propio Tj/TJ.
function inlineWordStream(bytes, shows) {
  const encoder = new TextEncoder();
  const chunks = [];
  let cursor = 0;
  for (const {start, end, items} of shows) {
    if (!items.some(item => item.changes)) continue;
    chunks.push(bytes.subarray(cursor, start), encoder.encode(' ['));
    for (const item of items) {
      if (!item.changes) {
        chunks.push(bytes.subarray(item.start, item.end), encoder.encode(' '));
        continue;
      }
      let pos = 0;
      const copyUntil = i => {
        if (i > pos) chunks.push(serializePdfString(item.value.subarray(pos, i), 'hex'));
      };
      for (const {from, to, encoded, scale, shift} of item.changes) {
        copyUntil(from);
        if (scale !== 1) chunks.push(encoder.encode('] TJ ' + (100 * scale).toFixed(7) + ' Tz ['));
        chunks.push(serializePdfString(encoded, 'hex'));
        if (scale !== 1) chunks.push(encoder.encode('] TJ 100 Tz ['));
        if (shift) chunks.push(encoder.encode(' ' + shift.toFixed(6) + ' '));
        pos = to;
      }
      copyUntil(item.value.length);
    }
    chunks.push(encoder.encode('] TJ '));
    cursor = end;
  }
  if (!cursor) return null;
  chunks.push(bytes.subarray(cursor));
  const data = new Uint8Array(chunks.reduce((n, chunk) => n + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    data.set(chunk, offset);
    offset += chunk.length;
  }
  return data;
}

async function editSimpleWords(document, page, lines, replacements, remaining, mupdf) {
  if (!replacements.length || replacements.some(run => !run.text.trim() ||
      !runTypographyIsUniform(run) || run.direction[0] < .999 || Math.abs(run.direction[1]) > .001 ||
      !isBase14Font(run.style.fontName) || !/^(Helvetica|Times|Courier)/.test(run.style.fontName))) return false;
  const refs = new Set();
  const keep = obj => (refs.add(obj), obj);
  const object = keep(page.getObject());
  const contents = keep(object.get('Contents'));
  const fonts = new Map();
  let installed = false, accepted = false;
  try {
    // No deducir la codificación de una fuente incrustada por su nombre.
    const resources = keep(object.getInheritable('Resources'));
    const allowed = new Map();
    keep(resources.get('Font')).forEach(ref => {
      const font = keep(ref);
      const name = keep(font.get('BaseFont')).asName();
      const encoding = keep(font.get('Encoding'));
      const winAnsi = encoding.isName() && encoding.asName() === 'WinAnsiEncoding';
      const simple = keep(font.get('Subtype')).asName() === 'Type1' && (encoding.isNull() || winAnsi) &&
        ['Widths', 'ToUnicode', 'FontDescriptor'].every(key => keep(font.get(key)).isNull());
      const level = !simple ? 0 : winAnsi ? 2 : 1;
      allowed.set(name, Math.min(allowed.get(name) ?? 2, level));
    });
    const array = contents.isArray();
    const streams = array ? Array.from({length: contents.length}, (_, i) => keep(contents.get(i))) : [contents];
    // Los widgets aparecen en StructuredText pero no en Contents. Vincular los
    // caracteres del flujo de página a los originales por posición y estilo.
    const key=g=>JSON.stringify([g.char,...g.origin.map(v=>Math.round(v*100)),g.fontName]);
    const all=new Map();
    for(const g of visibleGlyphs(lines)){const k=key(g);if(!all.has(k))all.set(k,[]);all.get(k).push(g);}
    const ordered=[];
    for(const g of visibleGlyphs(extractLines(page,true,undefined,true))){const matches=all.get(key(g));if(matches?.length!==1)return false;ordered.push(matches[0]);}
    const targets = new Set(replacements.flatMap(run => run.glyphs));
    const locations = new Map();
    const sources = [];
    const pause = makePagePause();
    let index = 0;
    for (const stream of streams) {
      await pause();
      const buffer = stream.readStream();
      let bytes;
      try { bytes = buffer.asUint8Array().slice(); } finally { buffer.destroy(); }
      // El escalado local de anchura presupone espaciado y escala estándar.
      if (/\b(?:Tc|Tw|Tz|Tr)\b/.test(new TextDecoder('latin1').decode(bytes))) return false;
      const shows = textShows(bytes);
      sources.push({stream, bytes, shows});
      for (const {items} of shows) {
        for (const item of items) {
          if (item.kind === 'word') continue;
          if (item.kind !== 'literal' && item.kind !== 'hex') return false;
          const text = decodeCp1252(item.value);
          for (const match of text.matchAll(/\S/g)) {
            const glyph = ordered[index++];
            if (glyph?.char !== match[0]) return false;
            if (targets.has(glyph)) locations.set(glyph, {item, offset: match.index, text});
          }
        }
      }
    }
    // Exigir correspondencia completa, incluso si la misma letra aparece cien veces.
    if (index !== ordered.length || locations.size !== targets.size) return false;
    const styles = new Map();
    for (const run of replacements) {
      const {fontName, size} = run.style;
      const level = allowed.get(fontName);
      if (!level || (level === 1 && /[^ -~]/.test(run.source + run.text))) return false;
      const {item, offset: from, text} = locations.get(run.glyphs[0]);
      const last = locations.get(run.glyphs.at(-1));
      const to = last.offset + 1;
      if (item !== last.item || text.slice(from, to) !== run.source ||
          run.glyphs.some(glyph => locations.get(glyph)?.item !== item)) return false;
      const encoded = encodeCp1252(run.text);
      if (!encoded || /[\x00-\x1f\x7f]/.test(run.text)) return false;
      if (!fonts.has(fontName)) fonts.set(fontName, new mupdf.Font(fontName));
      const font = fonts.get(fontName);
      const width = value => {
        let total = 0;
        for (const char of value) {
          const code = font.encodeCharacter(char.codePointAt(0));
          if (!code) return NaN;
          total += Math.round(1000 * font.advanceGlyph(code));
        }
        return total;
      };
      const before = width(run.source), after = width(run.text);
      if (!(after > 0 && before > 0 && Math.abs(before * size / 1000 - run.width) < .06)) return false;
      const room = Math.max(before, verifiedTextRoom(run) * 1000 / size);
      const faithful=byId('preserveOriginalDesign')?.checked ?? true;
      if(faithful && after>room+(Fit54.mode()==='adaptive'?.09*1000/size:6)) return false; // fallback uses the same measured bound
      let scale = faithful ? 1 : Math.min(1, room / after);
      // Evitar que el lector infiera un espacio en mitad de una palabra.
      if (/[\p{L}\p{N}_]/u.test(text[to] || '') && before - after > 120) {
        if(faithful) run.gapReview=true;
        else scale = (before - 120) / after;
      }
      if (scale < .4 || scale > 2) return false;
      // Compensar exactamente la escala que se escribe en Tz. Usar aquí
      // más decimales que en el PDF puede desplazar el píxel de la letra vecina.
      scale = Number((100 * scale).toFixed(7)) / 100;
      const shift = after * scale - before;
      const changes = item.changes ??= [];
      if (changes.length && changes.at(-1).to > from) return false;
      changes.push({from, to, encoded, scale, shift});
      styles.set(run, {expectedSize: size * Math.sqrt(scale), originalFont: true,
        usedClearance: shift * size / 1000 > .1, narrow: scale < .8 || scale > 1.25});
    }
    const next = sources.map(({stream, bytes, shows}) => {
      const data = inlineWordStream(bytes, shows);
      return data ? keep(document.addStream(data)) : stream;
    });
    installed = true;
    object.put('Contents', array ? next : next[0]);
    const edited = extractLines(page, true);
    const used = new Set();
    for (const run of replacements) {
      const chars = replacementGlyphs(edited, run, used);
      if (!chars?.length || chars.some(g => g.fontName !== run.style.fontName ||
          !sameGlyphColor(g.color, run.style.color) || Math.abs(g.size - styles.get(run).expectedSize) > .13)) return false;
      chars.forEach(g => used.add(g));
    }
    assertSameGlyphs([...remaining], visibleGlyphs(edited).filter(g => !used.has(g)));
    for (const [run, style] of styles) run.typography = style;
    accepted = true;
    return true;
  } catch {
    // El flujo general de edición conserva sus propias comprobaciones.
    return false;
  } finally {
    if (installed && !accepted) object.put('Contents', contents);
    fonts.forEach(font => font.destroy());
    refs.forEach(ref => ref.destroy());
  }
}
