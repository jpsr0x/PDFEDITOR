// Algunos exportadores separan el texto seleccionable (Type 3 con métricas
// vacías) y los contornos rellenos. Actualizar solo el texto deja una sombra.
function isOutlineFont(glyph) {
  return /^Type3 \(\d+ \d+ R\)$/.test(glyph.fontName || '');
}

// Una misma línea puede repartir sus letras entre varios subconjuntos.
function outlineLineStyle(run) {
  return run.glyphs.length && run.glyphs.every(g=>isOutlineFont(g) &&
    Math.abs(g.size-run.style.size)<.05 && Math.abs(g.origin[1]-run.style.origin[1])<.05 &&
    sameGlyphColor(g.color,run.style.color));
}

function outlineBytes(stream) {
  const buffer = stream.readStream();
  try { return buffer.asUint8Array().slice(); }
  finally { buffer.destroy(); }
}

// Identificar el byte de cada letra por su posición y una tinta temporal.
// El documento original se restaura antes de preparar ningún cambio.
function outlineTokens(doc, page, lines, contents, bytes) {
  let id = 0;
  const tokens = new Map();
  const shows = textShows(bytes).map(({start, end, items}) => ({
    start, end, items: items.map(token => {
      if (token.kind === 'word') return {token, key: 0};
      const key = ++id;
      tokens.set(key, {token, glyphs: [], parts: new Map()});
      return {token, key};
    })
  }));
  if (!id || id >= 32768) return null;
  const obj = page.getObject();
  const tagged = doc.addStream(recoveryStream(bytes, shows, true, new Map(), new Map()));
  let flat;
  try {
    obj.put('Contents', tagged);
    flat = extractLines(page, false).flatMap(line => line.glyphs);
  } finally {
    obj.put('Contents', contents);
    tagged.destroy();
    obj.destroy();
  }
  const original = lines.flatMap(line => line.glyphs);
  if (flat.length !== original.length) return null;
  const positions = new Map();
  for (const [i, g] of original.entries()) {
    const t = flat[i];
    if (g.char !== t.char || Math.hypot(g.origin[0]-t.origin[0],g.origin[1]-t.origin[1]) > .04) return null;
    const group = tokens.get(positionGlyphKey(t.color));
    if (group) group.glyphs.push(g);
  }
  for (const group of tokens.values()) {
    if (group.glyphs.length !== group.token.value.length) continue;
    group.glyphs.forEach((g, index) => positions.set(g, {group, index, code:group.token.value[index]}));
  }
  // Conservar el Tf efectivo al cambiar de subconjunto dentro de una línea.
  const decoder = new TextDecoder();
  let a, b, fontSize;
  const raw = new Map([...tokens.values()].map(group=>[group.token.start,group]));
  for (let i=0; i<bytes.length;) {
    const [token,end] = pdfParseToken(bytes,i);
    if (!token || end<=i) break;
    if (token.kind==='word') {
      if (bytesEq(token.value,'Tz')) return null;
      if (bytesEq(token.value,'Tf') && a?.kind==='name' && b?.kind==='word') {
        fontSize = Number(decoder.decode(b.value));
      }
    }
    for (const part of token.children || [token]) {
      const group = raw.get(part.start);
      if (group) group.fontSize = fontSize;
    }
    a=b; b=token; i=end;
  }
  return {shows, positions};
}

// Aceptar solo fuentes sin trazos propios y con un código de un byte.
// No se debe dibujar dos veces un carácter que la fuente ya pinta.
function outlineMetrics(page, targets) {
  const owned = [];
  const keep = obj => (owned.push(obj),obj);
  const fonts = new Map(), names = new Map();
  try {
    const resources = keep(keep(page.getObject()).getInheritable('Resources'));
    keep(resources.get('Font')).forEach((font,name) => {
      keep(font);
      const id = font.asIndirect();
      if (!id || !targets.has(id)) return;
      const first = keep(font.get('FirstChar')).asNumber();
      const matrix = keep(font.get('FontMatrix')).asJS();
      if (matrix.join(' ') !== '1 0 0 1 0 0') return;
      const widths = keep(font.get('Widths'));
      const procs = keep(font.get('CharProcs'));
      const differences = keep(keep(font.get('Encoding')).get('Differences'));
      const metrics = new Map();
      let code;
      differences.forEach(item => {
        keep(item);
        if (item.isNumber()) { code = item.asNumber(); return; }
        if (targets.get(id).has(code) && item.isName()) {
          const proc = keep(procs.get(item.asName()));
          const width = keep(widths.get(code-first)).asNumber();
          if (proc.isStream() && width > 0 && width < 4) {
            const text = new TextDecoder().decode(outlineBytes(proc));
            if (/^\s*[-+.\d\s]+\s+d[01]\s*$/.test(text)) metrics.set(code,width);
          }
        }
        code++;
      });
      fonts.set(id, metrics);
      if (/^[A-Za-z0-9_.-]+$/.test(name)) names.set(id,name);
    });
  } finally { owned.forEach(obj => obj.destroy()); }
  return {fonts,names};
}

// Un contorno empieza con un movimiento vacío en la línea base. Se exige
// correspondencia uno a uno con las coordenadas reales del texto de la página.
async function outlinePaths(streams, lines, intoPdf, wanted) {
  const rows = new Map(), paths = new Map(), ambiguous = new Set();
  for (const g of visibleGlyphs(lines)) {
    if (!wanted.has(g.char) || !isOutlineFont(g)) continue;
    const [a,b,c,d,e,f] = intoPdf, [x,y] = g.origin;
    const px = a*x+c*y+e, py = b*x+d*y+f;
    const key = Math.floor(py);
    if (!rows.has(key)) rows.set(key,[]);
    rows.get(key).push({g,px,py});
  }
  const pause = makePagePause();
  let budget = 32 * 1024 * 1024;
  for (const stream of streams.values()) {
    await pause();
    const bytes = outlineBytes(stream);
    budget -= bytes.length;
    if (budget < 0) return new Map();
    if (bytes.some(b => b > 127)) continue;
    const data = new TextDecoder().decode(bytes);
    const file = {data, stream, changes:[]};
    // Solo traslaciones, trazos cerrados y relleno. Las curvas Bézier se
    // trasladan como coordenadas, sin rasterizar ni pintar un fondo.
    const blocks = /^1 0 0 1 ([-.\d]+) ([-.\d]+) cm\r?\n([.\d\smlch-]+)^f\s*$/gm;
    for (const block of data.matchAll(blocks)) {
      const start = block.index + block[0].indexOf('\n') + 1;
      const markers = [...block[3].matchAll(/^([-.\d]+) ([-.\d]+) m\r?\nh\r?\n/gm)];
      for (const [i,marker] of markers.entries()) {
        const x = +marker[1], y = +marker[2], px = x + +block[1], py = y + +block[2];
        const end = markers[i+1]?.index ?? block[3].length;
        for (let k = Math.floor(py-.15); k <= Math.floor(py+.15); k++) {
          for (const pos of rows.get(k) || []) {
            if (Math.abs(pos.px-px)>.15 || Math.abs(pos.py-py)>.15) continue;
            const g = pos.g;
            if (paths.has(g)) ambiguous.add(g);
            const body = block[3].slice(marker.index+marker[0].length,end);
            if (body.trimEnd().endsWith('h') && /[lc]/.test(body)) {
              paths.set(g,{file,x,y,body,start:start+marker.index,end:start+end});
            }
          }
        }
      }
    }
  }
  ambiguous.forEach(g=>paths.delete(g));
  return paths;
}

function moveOutline(from, x, y, sx, sy) {
  const num = n => String(+n.toFixed(5));
  const points = from.body.replace(/([-.\d]+) ([-.\d]+)/g, (_,u,v) =>
    num(x+(Number(u)-from.x)*sx)+' '+num(y+(Number(v)-from.y)*sy));
  if (/NaN|Infinity/.test(points)) throw Error('Coordenadas de contorno no válidas.');
  return num(x)+' '+num(y)+' m\nh\n'+points;
}

function replaceOutlineBytes(bytes, shows, changed) {
  const result = [], encode = new TextEncoder();
  let offset = 0;
  for (const {start,end,items} of shows) {
    if (!items.some(({token})=>changed.has(token))) continue;
    result.push(bytes.subarray(offset,start),encode.encode('['));
    for (const {token} of items) {
      const edits = changed.get(token);
      if (!edits) result.push(bytes.subarray(token.start,token.end));
      else for (const [i,code] of token.value.entries()) {
        result.push(encode.encode(edits.get(i) ?? '<'+code.toString(16).padStart(2,'0')+'>'));
      }
      result.push(encode.encode(' '));
    }
    result.push(encode.encode('] TJ'));
    offset = end;
  }
  result.push(bytes.subarray(offset));
  const out = new Uint8Array(result.reduce((sum,part)=>sum+part.length,0));
  let pos = 0;
  for (const part of result) {out.set(part,pos);pos+=part.length;}
  return out;
}

async function editOutlineWords(doc, page, lines, runs, intoPdf) {
  if (!runs.every(r=>isOutlineFont(r.style) && r.direction[0]>.9999 && r.style.size>0 &&
      r.text.trim() && outlineLineStyle(r))) return false;
  const obj = page.getObject(), contents = obj.get('Contents');
  const {streams,dispose} = textPositionStreams(page);
  try {
    if (!contents.isStream()) return false;
    const bytes = outlineBytes(contents);
    const mapped = outlineTokens(doc,page,lines,contents,bytes);
    if (!mapped) return false;
    const wanted = new Set(runs.flatMap(r=>[...r.text,...r.source]));
    // Los formularios y la capa de texto deben ser flujos independientes.
    streams.delete(contents.asIndirect());
    const paths = await outlinePaths(streams,lines,intoPdf,wanted);
    const targets = new Map(), info = new Map(), sources = new Map();
    for (const [g,{code}] of mapped.positions) {
      if (!isOutlineFont(g) || !wanted.has(g.char)) continue;
      const id = Number(g.fontName.match(/\((\d+) /)[1]);
      if (!targets.has(id)) targets.set(id,new Set());
      targets.get(id).add(code);
      info.set(g,{id,code});
    }
    const {fonts,names} = outlineMetrics(page,targets);
    for (const [g,item] of info) {
      item.width = fonts.get(item.id)?.get(item.code);
      if (!item.width || (!paths.has(g) && g.char!==' ')) continue;
      const key = g.fontName + g.char;
      if (!sources.has(key)) sources.set(key,[]);
      sources.get(key).push(g);
    }
    const changed = new Map(), files = new Set();
    for (const run of runs) {
      const {style,glyphs,text} = run;
      const first = paths.get(style), line = lines.find(l=>l.glyphs.includes(style));
      if (!line || !first || !glyphs.every(g=>paths.has(g))) return false;
      const selected = line.glyphs.slice(line.glyphs.indexOf(style),line.glyphs.indexOf(glyphs.at(-1))+1);
      if (selected.map(g=>g.char).join('') !== run.source ||
          selected.some(g=>!info.get(g)?.width)) return false;
      const local = new Set(line.glyphs);
      // Priorizar la misma línea. Para letras ausentes, elegir una altura
      // común que abarque el mayor número de caracteres de la misma caja.
      const widths = selected.filter(g=>g.char!==' ').map(g=>info.get(g).width);
      const fixed = widths.length>2 && widths.every(w=>Math.abs(w-widths[0])<.001);
      const subset = [...new Set(selected.map(g=>g.fontName))].find(name=>
        [...text].every(char=>sources.has(name+char)));
      if (!subset) return false;
      const coverage = new Map();
      const groupKey = g=>Math.round(g.size*100)+'-'+(/\p{Ll}/u.test(g.char)?'lower':'other');
      for (const char of new Set(text)) {
        const options = sources.get(subset+char) || [];
        for (const key of new Set(options.map(groupKey))) coverage.set(key,(coverage.get(key)||0)+1);
      }
      const pick = char => {
        const choices = sources.get(subset+char) || [];
        let best = null, distance = Infinity;
        for (const g of choices) {
          if (local.has(g)) return g;
          const score = Math.abs(Math.log(g.size/style.size)) +
            (fixed ? Math.abs(widths[0]-info.get(g).width)*8 : 0) -
            (/\p{Ll}/u.test(char) ? coverage.get(groupKey(g))*.4 : 0);
          if (score<distance) {best=g;distance=score;}
        }
        return best;
      };
      const letters = [...text].map(pick);
      if (letters.some(g=>!g)) return false;
      const spacing = line.glyphs.slice(1).map((g,i)=>
        (g.origin[0]-glyphBox(line.glyphs[i].quad)[2])/style.size).filter(n=>Math.abs(n)<.15);
      const tracking = spacing.length ? middleValue(spacing) : 0;
      const advances = letters.map((g,i)=>info.get(g).width+(i+1<letters.length?tracking:0));
      let natural = advances.reduce((a,b)=>a+b,0);
      if (!(natural>0)) return false;
      const next = line.glyphs[line.glyphs.indexOf(glyphs.at(-1))+1];
      const faithful=byId('preserveOriginalDesign')?.checked ?? true;
      if(faithful && style.size*natural>Math.max(run.width,run.availableWidth||0)+.09)
        throw Object.assign(new Error('El contorno no cabe sin deformarlo.'),{safetyCode:'DESBORDE'});
      let scale = faithful ? 1 : Math.min(1,run.width/(style.size*natural));
      if(faithful && next && (next.origin[0]-style.origin[0])/style.size-natural>.12 && /\S/u.test(next.char))run.gapReview=true;
      if (!faithful && next && scale===1) {
        // Un hueco grande antes de la letra vecina se extrae como un espacio.
        const minimum = (next.origin[0]-style.origin[0])/style.size-.10;
        if (natural<minimum && advances.length>1) {
          const extra = Math.min(.08,(minimum-natural)/(advances.length-1));
          for (let i=0;i<advances.length-1;i++) advances[i]+=extra;
          natural+=extra*(advances.length-1);
        }
        if (minimum>natural) scale=Math.min(1.4,minimum/natural);
        if (minimum>natural*scale+.001 && /\S/u.test(next.char)) return false;
      }
      if (scale<.55) return false;
      let x = first.x, vector = '', logical = '';
      const size = mapped.positions.get(style).group.fontSize;
      const fontOp = g => '/'+names.get(info.get(g).id)+' '+size+' Tf ';
      if (subset!==style.fontName) {
        if (!names.has(info.get(style).id) || !names.has(info.get(letters[0]).id) ||
            !(size>0 && size<=1000)) return false;
        logical += '] TJ '+fontOp(letters[0])+'[';
      }
      const sizes = [];
      for (const [i,g] of letters.entries()) {
        const {code,width} = info.get(g), advance = advances[i]*scale;
        const ratio = style.size/g.size;
        if (g.char!==' ') vector += moveOutline(paths.get(g),x,first.y,ratio*scale,ratio);
        // Ajustar también el avance lógico. Si el hueco supera el umbral
        // del lector, este insertaría espacios inexistentes entre letras.
        const tail = next && i===letters.length-1;
        const horizontal = !faithful && advance-width>(tail ? .025 : .12) ? (advance-(tail ? .015 : .06))/width : 1;
        if (horizontal!==1) logical += '] TJ '+(100*horizontal).toFixed(6)+' Tz [';
        logical += '<'+code.toString(16).padStart(2,'0')+'> ';
        if (horizontal!==1) logical += '] TJ 100 Tz [';
        logical += ((width*horizontal-advance)*1000).toFixed(6)+' ';
        if (g.char!==' ') sizes.push(style.size*Math.sqrt(horizontal));
        x += advance*style.size;
      }
      if (subset!==style.fontName) logical += '] TJ '+fontOp(style)+'[';
      for (const g of selected) {
        const {group,index} = mapped.positions.get(g);
        if (group.parts.has(index)) return false;
        const inserted = g===style ? natural*scale : 0;
        group.parts.set(index,(g===style?logical:'')+((inserted-info.get(g).width)*1000).toFixed(6)+' ');
        changed.set(group.token,group.parts);
        if (g.char===' ') continue;
        const path = paths.get(g);
        path.file.changes.push({...path,value:g===style?vector:''});
        files.add(path.file);
      }
      run.outlined = {fontName:subset,sizes};
      run.typography = {expectedSize:style.size,originalFont:true,narrow:scale<.8 || scale>1.25,usedClearance:false};
    }
    for (const {data,stream,changes} of files) {
      let offset = 0;
      const pieces = [];
      for (const {start,end,value} of changes.sort((a,b)=>a.start-b.start)) {
        if (start<offset) return false;
        pieces.push(data.slice(offset,start),value);
        offset=end;
      }
      pieces.push(data.slice(offset));
      stream.writeStream(new TextEncoder().encode(pieces.join('')));
    }
    contents.writeStream(replaceOutlineBytes(bytes,mapped.shows,changed));
    return true;
  } finally {
    dispose();
    contents.destroy();
    obj.destroy();
  }
}
