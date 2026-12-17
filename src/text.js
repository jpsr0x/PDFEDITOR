function splitLine(line){
  // Elegir el separador fuera de comillas. Las fechas largas incluyen comas.
  let quoted=false,delim=',';
  for(let i=0;i<line.length;i++){
    if(line[i]==='"'){
      if(quoted&&line[i+1]==='"'){i++;continue;}
      quoted=!quoted;
    }else if(!quoted){
      if(line[i]==='\t'){delim='\t';break;}
      if(line[i]===';')delim=';';
    }
  }
  const parts = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++){
    const ch = line[i];
    if (inQuotes){
      if (ch === '"'){
        if (line[i+1] === '"'){ cur += '"'; i++; } // escaped "" inside a quoted field
        else inQuotes = false;
      } else cur += ch;
    } else if (ch === '"'){
      inQuotes = true;
    } else if (ch === delim){
      parts.push(cur); cur = '';
    } else {
      cur += ch;
    }
  }
  parts.push(cur);
  return parts.map(p => p.trim());
}


function escapeRegex(s){ return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }


let mupdfModule;

function buildRegex(find, wholeWord, matchCase, correction=false) {
  find = find.normalize('NFC');
  let pattern = find.split(/(\s+)/u).map(part => /^\s+$/u.test(part) ? '\\s+' : escapeRegex(part)).join('');
  if (correction && /\d/.test(find) && /(?:\d[-/]\d|\d\s+de\s+|(?:19|20)\d{2})/i.test(find)) {
    pattern = find.split(/(\s+|[-/])/u).map(part => {
      if (/^\s+$/.test(part)) return '\\s+';
      if (part === '-') return '\\s*[-‐‑‒–]\\s*';
      if (part === '/') return '\\s*/\\s*';
      return escapeRegex(part);
    }).join('');
  }
  if (byId('ruleBlock').value !== 'manual') {
    pattern = '(?<![\\p{L}\\p{N}])' + pattern + '(?![\\p{L}\\p{N}])';
    if (/[a-záéíóú]$/i.test(find)) pattern += '(?!\\s+(?:de\\s+)?\\d{4}\\b)';
  }
  if (wholeWord) pattern = `(?<![\\p{L}\\p{N}_])${pattern}(?![\\p{L}\\p{N}_])`;
  return new RegExp(pattern, (matchCase ? 'g' : 'gi') + 'u');
}

const batchRuleCache=new WeakMap();
function batchCompiledRules(pairs,wholeWord,matchCase,correction) {
  // Dos botones pueden usar los mismos textos con opciones distintas.
  // Conservar una sola variante mientras el lote tenga referencias activas.
  const preset=byId('ruleBlock').value!=='manual';
  const last=batchRuleCache.get(pairs);
  if(last&&last.preset===preset&&last.wholeWord===wholeWord&&last.matchCase===matchCase&&
     last.correction===correction&&pairs.length===last.snapshot.length&&
     pairs.every(({find,repl},i)=>find===last.snapshot[i].find&&repl===last.snapshot[i].repl)){
    return last.rules;
  }
  const snapshot=pairs.map(({find,repl})=>({find,repl}));
  const rules=compilePairs(snapshot,wholeWord,matchCase,correction);
  batchRuleCache.set(pairs,{preset,wholeWord,matchCase,correction,snapshot,rules});
  return rules;
}

function compilePairs(pairs, wholeWord, matchCase, correction=false) {
  const rules = new Map();
  for (const {find, repl} of pairs) {
    const re = buildRegex(find, wholeWord, matchCase, correction);
    const key = matchCase ? re.source : re.source.toLowerCase();
    let rule = rules.get(key);
    if (!rule) {
      rule = {re, destinations: new Set(), requiredDigits:find.replace(/\D/g,'')};
      rules.set(key, rule);
    }
    rule.destinations.add(repl);
  }
  return [...rules.values()];
}

// Map each normalized grapheme back to the complete UTF-16 span of the original.
function normalizedSearchText(text) {
  const starts=[], ends=[];
  let value='';
  for (const {segment,index} of new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(text)) {
    const normalized=segment.normalize('NFC');
    value+=normalized;
    for(let i=0;i<normalized.length;i++){starts.push(index);ends.push(index+segment.length);}
  }
  return {value,starts,ends};
}
function findMatches(text, rules) {
  const candidates = [];
  const {value,starts,ends}=normalizedSearchText(text);
  // Las reglas literales pueden flexibilizar separadores, pero nunca sustituyen dígitos al buscar.
  // Solo se omiten expresiones que no podrían coincidir con esta secuencia de cifras.
  const digits=text.replace(/\D/g,'');
  for (const rule of rules) {
    if(rule.requiredDigits&&!digits.includes(rule.requiredDigits))continue;
    rule.re.lastIndex = 0;
    for (const match of value.matchAll(rule.re)) {
      if (!match[0].length) continue;
      const a=match.index,b=a+match[0].length-1;
      if ((a>0&&starts[a]===starts[a-1]) || (b+1<ends.length&&ends[b]===ends[b+1])) continue;
      const start=starts[a],end=ends[b];
      candidates.push({start, source: text.slice(start,end), destinations: rule.destinations});
    }
  }
  candidates.sort((a, b) => a.start - b.start || b.source.length - a.source.length);
  const matches = [];
  let previousEnd = 0;
  for (const {start, source, destinations} of candidates) {
    if (start < previousEnd) {
      // Presets intentionally generate several representations of the same date.
      // Manual rules must not silently compete for the same original characters.
      if(byId('ruleBlock').value==='manual') throw new Error('Reglas solapadas: varios destinos para la misma región.');
      continue;
    }
    if (destinations.size > 1) {
      throw new Error(`«${source}» tiene varios destinos: ${[...destinations].join(' / ')}`);
    }
    const [repl] = destinations;
    previousEnd = start + source.length;
    if (source !== repl) matches.push({start, end: previousEnd, source, repl});
  }
  return matches;
}

// Cada extracción es una instantánea independiente. Sus filas y mapas se consultan sin modificarlos.
const extractedPageCache=new WeakMap();
function extractLines(page, includeStyle, onImageBlock, contentsOnly=false) {
  const options=onImageBlock ? 'preserve-whitespace,preserve-images' : 'preserve-whitespace';
  const display=contentsOnly?page.toDisplayList(false):null;
  let text;
  try{text=(display||page).toStructuredText(options);}finally{display?.destroy();}
  const lines = [];
  let line;
  try {
    text.walk({
      onImageBlock,
      beginLine(_bbox, _wmode, direction) {
        line = {direction, text: '', glyphs: []};
      },
      onChar(char, origin, font, size, quad, color) {
        try {
          const glyph = {char, origin, quad, size, color, offset: line.text.length};
          if (includeStyle) {
            const name = font.getName();
            glyph.fontName = name;
            const sans = /sans|arial|helvetica|calibri|tahoma|verdana/i.test(name);
            glyph.family = font.isMono() ? 'Courier' : !sans && font.isSerif() ? 'Times' : 'Helvetica';
            glyph.bold = font.isBold();
            glyph.italic = font.isItalic();
          }
          line.text += char;
          line.glyphs.push(glyph);
        } finally {
          font.destroy();
        }
      },
      endLine() {
        if (line.glyphs.length) lines.push(line);
      }
    });
  } finally {
    text.destroy();
  }
  extractedPageCache.set(lines,{});
  return lines;
}

function glyphBox(quad) {
  const [ax, ay, bx, by, cx, cy, dx, dy] = quad;
  return [Math.min(ax, bx, cx, dx), Math.min(ay, by, cy, dy),
    Math.max(ax, bx, cx, dx), Math.max(ay, by, cy, dy)];
}

function visualGlyphRows(lines) {
  const cache=extractedPageCache.get(lines);
  if(cache?.visual)return cache.visual;
  const rows = [];
  const horizontal = lines.filter(l => l.direction[0] > .999 && Math.abs(l.direction[1]) < .01);
  const parts = horizontal.flatMap(line=>line.glyphs.map(glyph=>({glyph,line})))
    .sort((a,b)=>a.glyph.origin[1]-b.glyph.origin[1]);
  for (const part of parts) {
    let row = rows.at(-1);
    if (!row || part.glyph.origin[1]-row.y > Math.min(1,part.glyph.size*.12)) {
      row = {y:part.glyph.origin[1],items:[]};
      rows.push(row);
    }
    row.items.push(part);
  }
  for (const row of rows) row.items.sort((a,b)=>a.glyph.origin[0]-b.glyph.origin[0]);
  if(cache)cache.visual=rows;
  return rows;
}

function fragmentedNumericDates(lines) {
  const rows = visualGlyphRows(lines);
  const dates = [];
  for (const row of rows) {
    let run = [];
    const finish = () => {
      const text = run.map(p=>p.glyph.char).join('');
      if (/^(?:\d{2}[-/]\d{2}[-/]\d{4}|\d{4}-\d{2}-\d{2})$/.test(text) &&
          run.some(p=>p.line!==run[0].line)) dates.push({text,glyphs:run.map(p=>p.glyph)});
      run=[];
    };
    for (const part of row.items) {
      const g = part.glyph;
      // Extraction can infer a space exactly where another stream draws a digit.
      if (/^\s$/u.test(g.char)) continue;
      if (!/^[\d/-]$/.test(g.char)) {if (run.length) finish(); continue;}
      if (run.length) {
        const prev = run.at(-1).glyph;
        const gap = g.origin[0]-glyphBox(prev.quad)[2];
        if (Math.abs(gap)>Math.min(1,g.size*.12)) finish();
      }
      run.push(part);
    }
    if (run.length) finish();
  }
  return dates;
}

// Older exports sometimes place the fragments in individually positioned text shows.
// Remove just those shows, leaving the graphics and text of other streams untouched.
function removePositionedRuns(document,page,runs,remaining,mupdf) {
  if (!runs.length) return false;
  const object=page.getObject(), contents=object.get('Contents'), refs=[];
  const matrix=mupdf.Matrix.invert(page.getTransform());
  const [a,b,c,d,e,f]=matrix;
  const points=runs.flatMap(r=>r.glyphs.map(({origin:[x,y]})=>[a*x+c*y+e,b*x+d*y+f]));
  let changed=false;
  try {
    if (!contents.isArray()) return false;
    const streams=[];
    for(let i=0;i<contents.length;i++){
      const stream=contents.get(i); refs.push(stream);streams.push(stream);
      const buffer=stream.readStream();
      let bytes;
      try {bytes=buffer.asUint8Array().slice();} finally {buffer.destroy();}
      if(bytes.length>40000 || bytes.some(b=>b>127)) continue;
      const raw=new TextDecoder().decode(bytes);
      if(!/^\s*q\s+BT\b/.test(raw) || /\b(?:cm|BI|Do)\b/.test(raw)) continue;
      const edited=raw.replace(/(1\s+0\s+0\s+1\s+([-.\d]+)\s+([-.\d]+)\s+Tm\s*)<[a-f\d\s]+>\s*Tj\b/gi,
        (full,prefix,x,y)=>points.some(p=>Math.abs(p[0]-Number(x))<.02 && Math.abs(p[1]-Number(y))<.02)?prefix:full);
      if(edited===raw) continue;
      const next=document.addStream(new TextEncoder().encode(edited));refs.push(next);streams[i]=next;changed=true;
    }
    if(!changed) return false;
    object.put('Contents',streams);
    assertSameGlyphs(remaining,visibleGlyphs(extractLines(page,false)));
    return true;
  } catch {if(changed)object.put('Contents',contents);return false;}
  finally {refs.forEach(r=>r.destroy());contents.destroy();object.destroy();}
}

function sameGlyphColor(a, b) {
  if (a == null || b == null) return a === b;
  const left = Array.from(a), right = Array.from(b);
  if (left.length !== right.length) return false;
  return left.every((value, index) => Math.abs(value - right[index]) <= 0.015);
}

// Fechas ya reconstruidas por otros editores. Solo se unifica una combinación
// de cifras métricamente compatible y presente en el mismo campo.
function mixedNumber47(run){
 const gl=run.glyphs.filter(g=>g.char.trim()), first=gl[0];
 const raw=gl.map(g=>g.char).join('');
 if(!first)return false;
 const numeric=/^(?:\d{4}[-./]\d{1,2}[-./]\d{1,2}|\d{1,2}[-./]\d{1,2}[-./]\d{4})$/.test(raw);
 const long=/^[a-záéíóúñ,]*\d{1,2}(?:de)?[a-záéíóúñ]+(?:del?)?\d{4}$/i.test(raw);
 if(!numeric&&!long)return false;
 if(run.text){
   const a=reviewRuleDate(run.source,rvOrder()),b=reviewRuleDate(run.text,rvOrder());
   if(!a?.iso||!b?.iso||a.why||b.why||a.raw.replace(/\s/g,'').toLowerCase()!==raw.toLowerCase())return false;
 }
 const names=new Set(gl.map(g=>normalizedFont(g.fontName||'')));
 const weight=first.bold?'bold':'';
 if(names.size!==2||!names.has('arial'+weight)||!names.has('helvetica'+weight))return false;
 return gl.every((g,i)=>!g.italic&&g.bold===first.bold&&g.family==='Helvetica'&&
   Math.abs(g.size-first.size)<(numeric ? .06 : Math.min(.12,first.size*.02))&&sameGlyphColor(g.color,first.color)&&
   Math.abs(g.origin[1]-first.origin[1])<.08&&
   (!numeric||Math.abs(glyphBox(g.quad)[2]-g.origin[0]-g.size*(/\d/.test(g.char)?.556:g.char==='-'?.333:.278))<.07)&&
   (!i||Math.abs(g.origin[0]-glyphBox(gl[i-1].quad)[2])<(numeric ? .17 : g.size*1.7)));
}
function readyStyle47(run){
 if(runTypographyIsUniform(run) || outlineLineStyle(run))return true;
 if(!mixedNumber47(run))return false;
 run.style={...run.style,fontName:run.style.bold?'Helvetica-Bold':'Helvetica'};
 return true;
}
// Identificar cada operando en una copia temporal del contenido. La copia con
// tintas de prueba nunca se guarda. Se retiran operandos completos si
// todos sus caracteres visibles pertenecen a la selección verificada.
function removeFragments47(doc,page,runs,remaining,calibrate=false){
 const obj=page.getObject(),old=obj.get('Contents'),array=old.isArray(),refs=[];
 const streams=array?Array.from({length:old.length},(_,i)=>old.get(i)):[old];
 const set=arr=>obj.put('Contents',array?arr:arr[0]);
 const add=bytes=>{const ref=doc.addStream(bytes);refs.push(ref);return ref};
 let kept=false;
 try{
  const orig=visibleGlyphs(extractLines(page,false));
  const selected=runs.flatMap(r=>r.glyphs.filter(g=>g.char.trim()));
  if(!selected.length||orig.length!==remaining.length+selected.length)return false;
  const keys=new Map();let id=0;
  const info=streams.map(stream=>{
   const b=stream.readStream();let bytes;
   try{bytes=b.asUint8Array().slice()}finally{b.destroy()}
   const shows=textShows(bytes).map(({start,end,items})=>({start,end,items:items.map(token=>{
    const key=token.kind==='word'?0:++id;
    if(key)keys.set(key,token);
    return {key,token};
   })}));
   return {bytes,shows};
  });
  if(!id||id>=32768)return false;
  set(info.map(({bytes,shows},i)=>shows.length?add(recoveryStream(bytes,shows,true,new Map(),new Map())):streams[i]));
  const taggedLines=extractLines(page,false),tagged=visibleGlyphs(taggedLines);
  assertSameGlyphs([...orig],[...tagged]);
  const chosen=new Set(),counts=new Map(),groups=new Map();
  for(const g of tagged){
   const k=positionGlyphKey(g.color);
   counts.set(k,(counts.get(k)||0)+1);
  }
  for(const g of selected){
   const hits=tagged.filter(t=>t.char===g.char&&Math.abs(t.origin[0]-g.origin[0])<.055&&Math.abs(t.origin[1]-g.origin[1])<.055);
   if(hits.length!==1||chosen.has(hits[0]))return false;
   const t=hits[0],k=positionGlyphKey(t.color);
   chosen.add(t);
   if(!keys.has(k))return false;
   if(!groups.has(k))groups.set(k,[]);
   groups.get(k).push(g);
  }
  const remove=new Map(),spaces=new Map(),anchors=[];
  for(const [key,gs]of groups){

   const start=gs[0];if(!(start.size>0))return false;
   const advance=Math.max(...gs.map(g=>glyphBox(g.quad)[2]))-Math.min(...gs.map(g=>g.origin[0]));
   if(!(advance>0))return false;
   const shift=(-1000*advance/start.size).toFixed(6);
   if(counts.get(key)===gs.length){
    const raw=decodeCp1252(keys.get(key).value);
    const full=taggedLines.flatMap(l=>l.glyphs).filter(g=>positionGlyphKey(g.color)===key);
    const span=Math.max(...full.map(g=>glyphBox(g.quad)[2]))-Math.min(...full.map(g=>g.origin[0]));
    if(full.length>gs.length&&span>=advance)spaces.set(key,(-1000*span/start.size).toFixed(6));
    const literal=raw.replace(/\s/g,'')===gs.map(g=>g.char).join('');
    // Los espacios iniciales y finales siguen aportando su avance al reloj.
    remove.set(key,literal?'('+raw.match(/^ */)[0]+') '+shift+' ('+raw.match(/ *$/)[0]+')':shift);
    continue;
   }
   // Si una cadena también contiene la hora o la etiqueta, conservar los
   // bytes de ambos lados y compensar con la anchura de los glifos retirados.
   const token=keys.get(key),raw=decodeCp1252(token.value);
   const visual=tagged.filter(g=>positionGlyphKey(g.color)===key).sort((a,b)=>a.origin[0]-b.origin[0]);
   const single=raw.replace(/\s/g,'')===visual.map(g=>g.char).join('');
   // Una cadena CID de dos bytes puede incluir la fecha y el reloj.
   // Exigir un código por carácter y una selección contigua, incluidos los espacios.
   const full=taggedLines.flatMap(l=>l.glyphs).filter(g=>positionGlyphKey(g.color)===key);
   if(!single&&(full.length*2!==token.value.length||full.some((g,i)=>i&&
      (g.origin[0]<full[i-1].origin[0]||Math.abs(g.origin[1]-full[i-1].origin[1])>.05))))return false;
   const indices=visual.map((g,i)=>chosen.has(g)?i:-1).filter(i=>i>=0);
   if(indices.at(-1)-indices[0]+1!==indices.length)return false;
   const offsets=single?Array.from(raw.matchAll(/\S/g),m=>m.index):visual.map(g=>2*full.indexOf(g));
   const a=offsets[indices[0]],b=offsets[indices.at(-1)]+(single?1:2);
   if(!(a>=0&&b>a&&b<=token.value.length))return false;
   const hex=bytes=>bytes.length?'<'+Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('')+'>':'';
   const format=dx=>hex(token.value.slice(0,a))+' '+dx+' '+hex(token.value.slice(b));
   remove.set(key,format(shift));
   const neighbor=visual[indices.at(-1)+1];
   if(neighbor&&(!single||calibrate))anchors.push({key,neighbor,format,shift:Number(shift)});
  }
  const enc=new TextEncoder();
  const edit=()=>info.map(({bytes,shows},i)=>{
   const chunks=[];let cursor=0;
   for(const show of shows){
    if(!show.items.some(t=>remove.has(t.key)))continue;
    chunks.push(bytes.subarray(cursor,show.start),enc.encode('['));
    for(const {key,token}of show.items)chunks.push(remove.has(key)?enc.encode(remove.get(key)):bytes.subarray(token.start,token.end),enc.encode(' '));
    chunks.push(enc.encode('] TJ '));cursor=show.end;
   }
   if(!cursor)return streams[i];
   chunks.push(bytes.subarray(cursor));
   const result=new Uint8Array(chunks.reduce((n,b)=>n+b.length,0));
   let offset=0;for(const b of chunks){result.set(b,offset);offset+=b.length}
   return add(result);
  });
  const verify=()=>assertSameGlyphs([...remaining],visibleGlyphs(extractLines(page,false)));
  set(edit());
  let ok=true;
  try{verify()}catch{ok=false}
  if(!ok&&spaces.size){
   for(const [key,advance]of spaces)remove.set(key,advance);
   set(edit());try{verify();ok=true}catch{}
  }
  if((!ok||calibrate)&&anchors.length){
   // Medir el avance real en el PDF de trabajo. El resultado se acepta
   // únicamente tras volver a comprobar todos los caracteres y píxeles.
   const pos=()=>new Map(alignedGlyphs(remaining,visibleGlyphs(extractLines(page,false))));
   for(const {key,neighbor:g,format,shift}of anchors){
    const hits=remaining.filter(t=>t.char===g.char&&Math.abs(t.origin[0]-g.origin[0])<.06&&Math.abs(t.origin[1]-g.origin[1])<.06);
    if(hits.length!==1)return false;
    const base=pos().get(hits[0]).origin[0],dx=g.origin[0]-base;
    if(Math.abs(dx)<.0001)continue;
    if(Math.abs(dx)>g.size*2)return false;
    remove.set(key,format(shift-100));set(edit());
    const delta=pos().get(hits[0]).origin[0]-base;
    if(!(delta>.02&&delta<5))return false;
    remove.set(key,format((shift-100*dx/delta).toFixed(7)));set(edit());
   }
  }
  verify();
  kept=true;return true;
 }catch{return false}
 finally{
  if(!kept)set(streams);
  refs.forEach(o=>o.destroy());if(array)streams.forEach(o=>o.destroy());
  old.destroy();obj.destroy();
 }
}
function auditFields47(lines,page,found,config){
 const fields=reviewFields(lines,page,config.dateOrder),period=config.period+'-';
 let n=0;
 for(const f of fields){
  if(!active5.has(f.kind))continue;
  n++;
  if(f.iso&&!f.iso.startsWith(period))found.issues.add('EVOLUTION_OUTSIDE_TARGET');
  if(!f.iso||f.why)found.issues.add(!f.iso&&/primera cifra/.test(f.why)?'EVOLUTION_DATE_AMBIGUOUS':'EVOLUTION_DETAIL_CHECK');
 }
 found.count=Math.max(n,found.count);
}




function runTypographyIsUniform(run) {
  const glyphs = run.glyphs || [];
  if (glyphs.length < 2) return true;
  const first = glyphs[0];
  const firstFont = normalizedFont(first.fontName || '');
  return glyphs.every(glyph =>
    normalizedFont(glyph.fontName || '') === firstFont &&
    Math.abs((glyph.size || 0) - (first.size || 0)) <= 0.12 &&
    glyph.bold === first.bold && glyph.italic === first.italic &&
    glyph.family === first.family && sameGlyphColor(glyph.color, first.color)
  );
}

function filterUnsafeTypographyRuns(replacements, scanNotes, pageNumber) {
  const safe = [];
  for (const run of replacements) {
    if (readyStyle47(run)) safe.push(run);
    else scanNotes.push({page: pageNumber, code: 'MIXED_TYPOGRAPHY_REVIEW'});
  }
  return safe;
}

function isBase14Font(name) {
  const key = normalizedFont(name || '');
  return /^(?:helvetica(?:bold|oblique|boldoblique)?|times(?:roman|bold|italic|bolditalic)|courier(?:bold|oblique|boldoblique)?|symbol|zapfdingbats)$/.test(key);
}

function textReplacements(lines, rules) {
  const replacements = [];
  for (const line of lines) {
    for (const match of findMatches(line.text, rules)) {
      // Keep shared field labels such as "EVOLUCIÓN: " and "Período " intact.
      let labelLength = 0;
      const label = match.source.match(/^[\p{L}]+:?\s+(?=\S)/u)?.[0];
      if (label && match.repl.startsWith(label)) labelLength = label.length;
      const glyphs = line.glyphs.filter(glyph =>
        glyph.offset >= match.start + labelLength && glyph.offset < match.end && /\S/u.test(glyph.char));
      if (glyphs.length === 0) continue;
      const first = glyphs[0];
      const last = glyphs[glyphs.length - 1];
      const [ux, uy] = line.direction;
      const endX = (last.quad[2] + last.quad[6]) / 2;
      const endY = (last.quad[3] + last.quad[7]) / 2;
      const width = (endX - first.origin[0]) * ux + (endY - first.origin[1]) * uy;
      if (!Number.isFinite(width) || width <= 0) throw new Error('El texto no tiene una posición de texto válida.');
      const next = line.glyphs.find(glyph => glyph.offset === match.end);
      const advance = next
        ? (next.origin[0] - first.origin[0]) * ux + (next.origin[1] - first.origin[1]) * uy
        : width;
      replacements.push({
        glyphs, direction: line.direction, width, advance, style: first,
        source: match.source.slice(labelLength), text: match.repl.slice(labelLength),
        adjacentWord: /[\p{L}\p{N}_]/u.test(next?.char||'')
      });
    }
  }
  // Earlier editors may have drawn the intended date over the original.
  // Treat only complete, coincident copies of this exact replacement as part of the edit.
  const occupied = new Set(replacements.flatMap(run => run.glyphs));
  for (const {text,glyphs} of fragmentedNumericDates(lines)) {
    if (glyphs.some(g=>occupied.has(g))) continue;
    const match = findMatches(text,rules).find(m=>m.start===0 && m.end===text.length);
    if (!match) continue;
    const first = glyphs[0];
    const width = glyphBox(glyphs.at(-1).quad)[2]-first.origin[0];
    replacements.push({glyphs,direction:[1,0],width,advance:width,style:first,source:text,text:match.repl});
    glyphs.forEach(g=>occupied.add(g));
  }
  for (const run of replacements) {
    if (!run.text.trim()) continue;
    let duplicate;
    while ((duplicate = replacementGlyphs(lines, run, occupied))?.length) {
      run.glyphs.push(...duplicate);
      duplicate.forEach(glyph => occupied.add(glyph));
    }
  }
  return replacements;
}

function addRedaction(page, rect) {
  const annotation = page.createAnnotation('Redact');
  try {
    annotation.setRect(rect);
    annotation.update();
  } finally {
    annotation.destroy();
  }
}

function removeGlyphs(page, replacements, mupdf, scanned) {
  const existing = page.getAnnotations();
  try {
    if (existing.some(annotation => annotation.getType() === 'Redact')) {
      throw new Error('La página contiene marcas de redacción pendientes.');
    }
  } finally {
    existing.forEach(annotation => annotation.destroy());
  }
  for (const replacement of replacements) {
    if (scanned) {
      addRedaction(page, replacement.box);
      continue;
    }
    const boxes = replacement.glyphs.map(glyph => glyphBox(glyph.quad));
    if (Math.abs(replacement.direction[1]) < 0.001) {
      const left = boxes.reduce((a, b) => a[0] < b[0] ? a : b);
      const right = boxes.reduce((a, b) => a[2] > b[2] ? a : b);
      const middle = boxes.map(box => (box[1] + box[3]) / 2);
      addRedaction(page, [left[0] + (left[2] - left[0]) * 0.3, Math.min(...middle) - 0.2,
        right[2] - (right[2] - right[0]) * 0.3, Math.max(...middle) + 0.2]);
    } else {
      for (const [x0, y0, x1, y1] of boxes) {
        const dx = (x1 - x0) * 0.33;
        const dy = (y1 - y0) * 0.33;
        addRedaction(page, [x0 + dx, y0 + dy, x1 - dx, y1 - dy]);
      }
    }
  }
  const {PDFPage} = mupdf;
  page.applyRedactions(false,
    scanned ? PDFPage.REDACT_IMAGE_PIXELS : PDFPage.REDACT_IMAGE_NONE,
    PDFPage.REDACT_LINE_ART_NONE, PDFPage.REDACT_TEXT_REMOVE);
}

function visibleGlyphs(lines) {
  return lines.flatMap(line => line.glyphs.filter(glyph => /\S/u.test(glyph.char)));
}

function contentOperands(bytes) {
  const operators = [];
  let previous;
  for (let i = 0; i < bytes.length;) {
    const [token, next] = pdfParseToken(bytes, i);
    if (!token || next <= i) break;
    i = next;
    if (token.kind === 'word') {
      // Binary inline-image data is outside this text tokenizer's scope.
      if (bytesEq(token.value, 'BI')) return [];
      if (bytesEq(token.value, 'Tj') && previous && ['literal', 'hex'].includes(previous.kind)) {
        operators.push({token: previous, end: token.end});
      } else if (bytesEq(token.value, 'TJ') && previous?.kind === 'array') {
        for (const item of previous.children) {
          if (['literal', 'hex'].includes(item.kind)) operators.push({token: item});
        }
      }
    }
    previous = token;
  }
  return operators;
}

function editStream(bytes, changes) {
  const encoder = new TextEncoder();
  let offset = 0;
  const chunks = [];
  for (const {operand, hits} of changes.sort((a, b) => a.operand.token.start - b.operand.token.start)) {
    const {token, end} = operand;
    const {text, encoding} = decodePdfText(token.value);
    chunks.push(bytes.subarray(offset, token.start));
    if (end) chunks.push(encoder.encode('['));
    let start = 0;
    for (const {index, replacement} of hits.sort((a, b) => a.index - b.index)) {
      if (index > start) chunks.push(serializePdfString(encodePdfText(text.slice(start, index), encoding), token.kind));
      chunks.push(encoder.encode(' ' + (-1000 * replacement.advance / replacement.style.size).toFixed(8) + ' '));
      start = index + replacement.source.length;
    }
    if (start < text.length) chunks.push(serializePdfString(encodePdfText(text.slice(start), encoding), token.kind));
    if (end) chunks.push(encoder.encode('] TJ'));
    offset = end || token.end;
  }
  chunks.push(bytes.subarray(offset));
  const result = new Uint8Array(chunks.reduce((length, chunk) => length + chunk.length, 0));
  offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}

function tryRemovingTextInStreams(document, page, lines, replacements) {
  const candidates = new Map();
  for (const replacement of replacements) {
    if (!candidates.has(replacement.source)) candidates.set(replacement.source, []);
    candidates.get(replacement.source).push(replacement);
  }
  const pageObject = page.getObject();
  const contents = pageObject.get('Contents');
  const array = contents.isArray();
  const streams = array ? Array.from({length: contents.length}, (_, i) => contents.get(i)) : [contents];
  const data = streams.map(stream => {
    if (!stream.isStream()) return null;
    const buffer = stream.readStream();
    try {
      return buffer.asUint8Array().slice();
    } finally {
      buffer.destroy();
    }
  });
  const originals = visibleGlyphs(lines);
  function stage(associations) {
    const byStream = new Map();
    const removed = new Set();
    for (const {stream, operand, index, replacement} of associations) {
      if (!byStream.has(stream)) byStream.set(stream, new Map());
      const changes = byStream.get(stream);
      if (!changes.has(operand)) changes.set(operand, []);
      changes.get(operand).push({index, replacement});
      removed.add(replacement.parentRun||replacement);
    }
    const allocated = [];
    const next = streams.map((stream, i) => {
      if (!byStream.has(i)) return stream;
      const bytes = editStream(data[i], [...byStream.get(i)].map(([operand, hits]) => ({operand, hits})));
      const edited = document.addStream(bytes);
      allocated.push(edited);
      return edited;
    });
    try {
      pageObject.put('Contents', array ? next : next[0]);
    } finally {
      allocated.forEach(stream => stream.destroy());
    }
    const selected = new Set([...removed].flatMap(replacement => replacement.glyphs));
    assertSameGlyphs(originals.filter(glyph => !selected.has(glyph)),
      visibleGlyphs(extractLines(page, false)));
    return removed;
  }

  try {
    const seen = new Map(), pieces=[];
    data.forEach((bytes, stream) => {
      if (!bytes) return;
      for (const operand of contentOperands(bytes)) {
        const {text, encoding} = decodePdfText(operand.token.value);
        // For custom font encodings, the visual verification below is authoritative.
        if (text === null || !encodePdfText(text, encoding)) continue;
        if(text)pieces.push({stream,operand,text});
        for (const source of candidates.keys()) {
          let index = text.indexOf(source);
          while (index !== -1) {
            if (!seen.has(source)) seen.set(source, []);
            seen.get(source).push({stream, operand, index});
            index = text.indexOf(source, index + source.length);
          }
        }
      }
    });
    const associations = [];
    // Limitar las verificaciones extra por página, incluso en documentos con
    // decenas de valores idénticos. Lo que no se pueda aislar queda pendiente.
    let probeBudget = 64;
    for (const [source, occurrences] of seen) {
      const targets = candidates.get(source);
      if (occurrences.length !== targets.length) {
        // Un campo protegido o desmarcado puede tener el mismo texto. Probar
        // cada posición sobre el contenido original, sin tocar los demás campos.
        // Solo admitir un operando si al quitarlo se conservan todos los demás
        // caracteres y sus posiciones, y ninguna otra retirada logra lo mismo.
        const usedHits = new Set();
        for (const replacement of targets) {
          if (!(replacement.advance > 0 && replacement.style.size > 0)) continue;
          if (occurrences.length - usedHits.size > probeBudget) break;
          let unique = null;
          for (const hit of occurrences) {
            if (usedHits.has(hit)) continue;
            probeBudget--;
            try {
              stage([{...hit, replacement}]);
              if (unique) { unique = null; break; }
              unique = hit;
            } catch {
              // Esta ocurrencia no corresponde a los glifos seleccionados.
            } finally {
              pageObject.put('Contents', contents);
            }
          }
          if (unique) {
            associations.push({...unique, replacement});
            usedHits.add(unique);
          }
        }
        continue;
      }
      occurrences.forEach((occurrence, i) => {
        const replacement = targets[i];
        if (replacement.advance > 0 && replacement.style.size > 0) {
          associations.push({...occurrence, replacement});
        }
      });
    }
    // Las fechas pueden estar divididas entre varias cadenas Tj o TJ.
    // Comprobar el conjunto y verificar que ningún otro carácter se desplace.
    for (const run of replacements) {
      if (!probeBudget || associations.some(a=>a.replacement===run))continue;
      const raw=run.glyphs.map(g=>g.char).join('');
      if(!/^(?:\d{4}[-/.]\d\d?[-/.]\d\d?|\d\d?[-/.]\d\d?[-/.]\d{4})$/.test(raw) ||
        raw!==run.source.replace(/\s/g,'') || !(run.style.size>0))continue;
      let exact=null,uncertain=false;
      outer:for (let i=0;i<pieces.length-1;i++) {
        const first=pieces[i].text;
        for (let length=1;length<raw.length && length<=first.length;length++){
          if(!first.endsWith(raw.slice(0,length)))continue;
          const plan=[];
          let offset=0;
          for(let k=i;k<pieces.length&&offset<raw.length;k++){
            const {stream,operand,text}=pieces[k];
            const index=k===i?first.length-length:0;
            const source=text.slice(index,index+raw.length-offset);
            if(!source||!raw.startsWith(source,offset))break;
            const part=run.glyphs.slice(offset,offset+source.length);
            const advance=glyphBox(part.at(-1).quad)[2]-part[0].origin[0];
            if(!(advance>0))break;
            plan.push({stream,operand,index,replacement:{source,glyphs:part,advance,style:part[0],parentRun:run}});
            offset+=source.length;
          }
          if(offset!==raw.length||plan.length<2)continue;
          if(!probeBudget){uncertain=true;break outer;}
          probeBudget--;
          try {
            stage(plan);
            if(exact){uncertain=true;break outer;}
            exact=plan;
          } catch { /* posición distinta o alteración de un carácter vecino */ }
          finally {pageObject.put('Contents',contents);}
        }
      }
      if(exact&&!uncertain)associations.push(...exact);
    }
    if (!associations.length) return new Set();
    try {
      return stage(associations);
    } catch {
      const accepted = [];
      for (const association of associations) {
        try {
          stage([...accepted, association]);
          accepted.push(association);
        } catch {
          // Leave an unverifiable operand for the positioned redaction pass.
        }
      }
      if (accepted.length) return stage(accepted);
      pageObject.put('Contents', contents);
      return new Set();
    }
  } catch {
    pageObject.put('Contents', contents);
    return new Set();
  } finally {
    if (array) streams.forEach(stream => stream.destroy());
    contents.destroy();
    pageObject.destroy();
  }
}

function assertSameGlyphs(expected, actual) {
  const compare = (a, b) => a.char.localeCompare(b.char) ||
    Math.round(a.origin[1] * 10) - Math.round(b.origin[1] * 10) || a.origin[0] - b.origin[0];
  expected.sort(compare);
  actual.sort(compare);
  if (expected.length !== actual.length || expected.some((glyph, i) =>
    glyph.char !== actual[i].char ||
    Math.abs(glyph.origin[0] - actual[i].origin[0]) > 0.06 ||
    Math.abs(glyph.origin[1] - actual[i].origin[1]) > 0.06)) {
    throw new Error('La eliminación afectó caracteres fuera del reemplazo o dejó parte del texto anterior.');
  }
}

function pdfColor(color) {
  if (color.length === 3) return PDFLib.rgb(...color);
  if (color.length === 4) return PDFLib.cmyk(...color);
  return PDFLib.grayscale(color[0]);
}

async function writeNewText(doc, plans, mupdf, fontChoice47=false) {
  const pauseIfNeeded = makePagePause();
  const fonts = new Map();
  const encodings = new Map();
  const pages = doc.getPages();
  for (const {pageNumber, replacements, intoPdf} of plans) {
    await pauseIfNeeded();
    const page = pages[pageNumber];
    const resources = fontResources(page);
    const nativeKeys = new Map();
    for (const run of replacements) {
      const {style, text, direction, background, box} = run;
      const {origin: [x, y], family, bold, italic, size, color} = style;
      if (background) {
        page.pushOperators(PDFLib.pushGraphicsState(), PDFLib.concatTransformationMatrix(...intoPdf));
        page.drawRectangle({x: box[0], y: box[1], width: box[2] - box[0], height: box[3] - box[1],
          color: pdfColor(background)});
        page.pushOperators(PDFLib.popGraphicsState());
      }
      if (!text) continue;
      const fontName = family === 'Times'
        ? (bold ? (italic ? 'Times-BoldItalic' : 'Times-Bold') : (italic ? 'Times-Italic' : 'Times-Roman'))
        : family + (bold ? (italic ? '-BoldOblique' : '-Bold') : (italic ? '-Oblique' : ''));
      const exact = measureNativeFont(resources, style, text, encodings);
      const preserveDesign = byId('preserveOriginalDesign')?.checked ?? true;
      const compatible47=fontChoice47&&!exact&&normalizedFont(style.fontName||'')==='arial'&&
        !bold&&!italic&&family==='Helvetica'&&/^[0-9./-]{8,10}$/.test(text)&&
        !!reviewRuleDate(text,rvOrder())?.iso&&!!reviewRuleDate(run.source,rvOrder())?.iso&&
        Math.abs(run.width-size*Array.from(text).reduce((v,c)=>v+(/\d/.test(c)?.556:c==='-'?.333:.278),0))<.12;
      if(compatible47){
        run.style={...style,fontName:'Helvetica'};
        run.chosenFont47=true;
      }
      if (!compatible47 && !exact && preserveDesign && !isBase14Font(style.fontName)) {
        throw Object.assign(new Error('Faltan caracteres en la fuente original.'),{font47:true,pageNumber:pageNumber+1});
      }
      if (!exact && !fonts.has(fontName)) fonts.set(fontName, await doc.embedFont(fontName));
      const font = exact ? null : fonts.get(fontName);
      const native = exact ? {width: exact.width, allNative: true, parts: [exact]}
        : measureMixedDateFont(resources, run, font, encodings);
      const naturalWidth = native ? native.width : font.widthOfTextAtSize(text, size);
      if (naturalWidth <= 0) continue;
      const [ux, uy] = direction;
      const available=verifiedTextRoom(run);
      const sameFont=!run.chosenFont47 && (native?native.allNative:normalizedFont(style.fontName||'')===normalizedFont(fontName));
      const adaptiveFit=preserveDesign&&naturalWidth>available+.09?Fit54.candidate(run,naturalWidth,available,sameFont):null;
      if (preserveDesign && naturalWidth > available+.09 && !adaptiveFit) {
        throw Object.assign(new Error('El texto no cabe sin alterar su tamaño o posición.'),{safetyCode:'DESBORDE',pageNumber:pageNumber+1,geometry:{original:run.width,required:naturalWidth,available:verifiedTextRoom(run),room:run.roomInfo}});
      }
      if(preserveDesign&&run.adjacentWord&&run.width-naturalWidth>size*.12)run.gapReview=true;
      const fit = adaptiveFit || (preserveDesign ? {x:1,y:1,aspect:1} : dateFit(naturalWidth, run));
      run.typography = {
        expectedSize: size*Math.sqrt(Math.abs(fit.x*fit.y)),
        originalFont: !run.chosenFont47 && (!!native?.allNative || normalizedFont(style.fontName || '') === normalizedFont(fontName)),
        usedClearance: fit.x * naturalWidth > run.width + .1,
        narrow: fit.aspect < .8,
        adaptiveReduction: adaptiveFit?.reduction||0,
      };
      const transform = mupdf.Matrix.concat([ux * fit.x, uy * fit.x, uy * fit.y, -ux * fit.y, x, y], intoPdf);
      page.pushOperators(PDFLib.pushGraphicsState(), PDFLib.concatTransformationMatrix(...transform));
      if (native) {
        page.pushOperators(PDFLib.setFillingColor(pdfColor(color)), PDFLib.beginText());
        for (const {ref, encoded} of native.parts) {
          if (!nativeKeys.has(ref.tag)) {
            nativeKeys.set(ref.tag, page.node.newFontDictionary('DateFont', ref));
          }
          page.pushOperators(PDFLib.setFontAndSize(nativeKeys.get(ref.tag), size), PDFLib.showText(encoded));
        }
        page.pushOperators(PDFLib.endText());
      } else {
        page.drawText(text, {x: 0, y: 0, font, size, color: pdfColor(color)});
      }
      page.pushOperators(PDFLib.popGraphicsState());
    }
  }
}
