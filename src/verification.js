const CP1252_HIGH = {0x80:0x20AC,0x82:0x201A,0x83:0x0192,0x84:0x201E,0x85:0x2026,0x86:0x2020,
  0x87:0x2021,0x88:0x02C6,0x89:0x2030,0x8A:0x0160,0x8B:0x2039,0x8C:0x0152,0x8E:0x017D,
  0x91:0x2018,0x92:0x2019,0x93:0x201C,0x94:0x201D,0x95:0x2022,0x96:0x2013,0x97:0x2014,
  0x98:0x02DC,0x99:0x2122,0x9A:0x0161,0x9B:0x203A,0x9C:0x0153,0x9E:0x017E,0x9F:0x0178};
const CP1252_HIGH_REV = {};
for (const k in CP1252_HIGH) CP1252_HIGH_REV[CP1252_HIGH[k]] = parseInt(k, 10);

function decodeCp1252(bytes){
  let s = '';
  for (let i=0;i<bytes.length;i++) s += String.fromCodePoint(CP1252_HIGH[bytes[i]] ?? bytes[i]);
  return s;
}
function encodeCp1252(str){
  const out = [];
  for (const ch of str){
    const cp = ch.codePointAt(0);
    if (cp in CP1252_HIGH_REV){ out.push(CP1252_HIGH_REV[cp]); continue; }
    if (cp <= 0xFF && !(cp >= 0x80 && cp <= 0x9F)){ out.push(cp); continue; }
    return null; // not representable in cp1252
  }
  return new Uint8Array(out);
}
function decodePdfText(bytes){
  if (bytes.length >= 2 && bytes[0] === 0xFE && bytes[1] === 0xFF){
    try { return {text: new TextDecoder('utf-16be').decode(bytes.subarray(2)), encoding: 'utf16be'}; }
    catch(e){ return {text: null, encoding: 'unknown'}; }
  }
  if (bytes.length >= 2 && bytes[0] === 0xFF && bytes[1] === 0xFE){
    try { return {text: new TextDecoder('utf-16le').decode(bytes.subarray(2)), encoding: 'utf16le'}; }
    catch(e){ return {text: null, encoding: 'unknown'}; }
  }
  return {text: decodeCp1252(bytes), encoding: 'cp1252'};
}
function encodePdfText(text, encoding){
  if (encoding === 'utf16be'){
    const out = [0xFE, 0xFF];
    for (let i=0;i<text.length;i++){ const c = text.charCodeAt(i); out.push((c>>8)&0xFF, c&0xFF); }
    return new Uint8Array(out);
  }
  if (encoding === 'utf16le'){
    const out = [0xFF, 0xFE];
    for (let i=0;i<text.length;i++){ const c = text.charCodeAt(i); out.push(c&0xFF, (c>>8)&0xFF); }
    return new Uint8Array(out);
  }
  return encodeCp1252(text);
}
function serializePdfString(bytes, kind){
  if (kind === 'hex'){
    let hex = '';
    for (let i=0;i<bytes.length;i++) hex += bytes[i].toString(16).padStart(2,'0').toUpperCase();
    return new TextEncoder().encode('<' + hex + '>');
  }
  const out = [0x28]; // '('
  for (let i=0;i<bytes.length;i++){
    const c = bytes[i];
    if (c === 0x28 || c === 0x29 || c === 0x5c){ out.push(0x5c, c); }
    else if (c === 10) out.push(0x5c, 0x6e);
    else if (c === 13) out.push(0x5c, 0x72);
    else if (c === 9) out.push(0x5c, 0x74);
    else out.push(c);
  }
  out.push(0x29); // ')'
  return new Uint8Array(out);
}

const PDF_WS = new Set([0x00,0x09,0x0a,0x0c,0x0d,0x20]);
const PDF_DELIMS = new Set([0x28,0x29,0x3c,0x3e,0x5b,0x5d,0x7b,0x7d,0x2f,0x25]);

// Es una señal preventiva, no una validación criptográfica. PDF también admite
// el byte nulo como espacio entre un nombre y su valor.
function hasSignatureHint(bytes) {
  return /\/ByteRange[\s\0]*\[|\/(?:FT|Type)[\s\0]*\/Sig\b/.test(new TextDecoder('latin1').decode(bytes));
}

function pdfSkipWs(data, i){
  const n = data.length;
  while (i < n){
    if (PDF_WS.has(data[i])){ i++; continue; }
    if (data[i] === 0x25){ while (i<n && data[i]!==0x0a && data[i]!==0x0d) i++; continue; }
    break;
  }
  return i;
}
function pdfReadLiteral(data, i){
  i++; let depth = 1; const out = [];
  const n = data.length;
  while (i<n && depth){
    const c = data[i]; i++;
    if (c === 0x5c){
      if (i>=n) break;
      const e = data[i]; i++;
      const map = {110:10,114:13,116:9,98:8,102:12};
      if (e in map) out.push(map[e]);
      else if (e===0x28||e===0x29||e===0x5c) out.push(e);
      else if (e===0x0a){ /* line continuation */ }
      else if (e===0x0d){ if (i<n && data[i]===0x0a) i++; }
      else if (e>=0x30 && e<=0x37){
        let digits=[e]; for (let k=0;k<2;k++){ if (i<n && data[i]>=0x30 && data[i]<=0x37){ digits.push(data[i]); i++; } else break; }
        out.push(parseInt(String.fromCharCode(...digits), 8) & 0xff);
      } else out.push(e);
    } else if (c === 0x28){ depth++; out.push(c); }
    else if (c === 0x29){ depth--; if (depth) out.push(c); }
    else out.push(c);
  }
  return [new Uint8Array(out), i];
}
function pdfParseArray(data, i){
  const start = i; i++; const children = [];
  while (true){
    i = pdfSkipWs(data, i);
    if (i >= data.length) break;
    if (data[i] === 0x5d){ i++; break; }
    const [tok, ni] = pdfParseToken(data, i);
    if (!tok) break;
    children.push(tok); i = ni;
  }
  return [{kind:'array', start, end:i, children}, i];
}
function pdfParseToken(data, i){
  i = pdfSkipWs(data, i);
  if (i >= data.length) return [null, i];
  const start = i; const c = data[i];
  if (c === 0x28){ const [val, end] = pdfReadLiteral(data, i); return [{kind:'literal', start, end, value:val}, end]; }
  if (c === 0x5b) return pdfParseArray(data, i);
  if (c === 0x3c){
    if (data[i+1] === 0x3c){
      i += 2; let depth = 1;
      while (i < data.length && depth){
        if (data[i]===0x3c && data[i+1]===0x3c){ depth++; i+=2; }
        else if (data[i]===0x3e && data[i+1]===0x3e){ depth--; i+=2; }
        else if (data[i]===0x28){ [, i] = pdfReadLiteral(data, i); }
        else if (data[i]===0x25){ while (i<data.length && data[i]!==10 && data[i]!==13) i++; }
        else i++;
      }
      return [{kind:'dict', start, end:i}, i];
    }
    i++; const hs = i;
    while (i < data.length && data[i] !== 0x3e) i++;
    let hexStr = '';
    for (let k=hs;k<i;k++) if (!PDF_WS.has(data[k])) hexStr += String.fromCharCode(data[k]);
    if (hexStr.length % 2) hexStr += '0';
    const bytes = [];
    for (let k=0;k<hexStr.length;k+=2) bytes.push(parseInt(hexStr.substr(k,2),16) || 0);
    if (i < data.length) i++;
    return [{kind:'hex', start, end:i, value:new Uint8Array(bytes)}, i];
  }
  if (c === 0x2f){ i++; while (i<data.length && !PDF_WS.has(data[i]) && !PDF_DELIMS.has(data[i])) i++; return [{kind:'name', start, end:i}, i]; }
  while (i<data.length && !PDF_WS.has(data[i]) && !PDF_DELIMS.has(data[i])) i++;
  if (i === start) i++;
  const raw = data.subarray(start, i);
  return [{kind:'word', start, end:i, value: raw}, i];
}
function bytesEq(a, s){ if (a.length!==s.length) return false; for (let i=0;i<a.length;i++) if (a[i]!==s.charCodeAt(i)) return false; return true; }


function replacementGlyphs(lines, replacement, used) {
  const text = replacement.text.replace(/\s+/gu, '');
  if (!text) return [];
  if (replacement.fixedPositions541) {
    // Los fragmentos de una fecha pueden extraerse en líneas distintas.
    // Exigir una única secuencia visual, sin desplazamientos ni glifos duplicados.
    const prior=replacement.glyphs.filter(g=>g.char.trim());
    if (text.length!==prior.length) return null;
    for (const row of mappedRows(lines,false)) {
      const from=row.map.findIndex(g=>g && Math.abs(g.origin[0]-prior[0].origin[0])<.06 &&
        Math.abs(g.origin[1]-prior[0].origin[1])<.06);
      if (from<0) continue;
      const found=row.map.slice(from,from+text.length);
      if (found.length===prior.length && found.every((g,i)=>g && !used.has(g) && g.char===text[i] &&
          g.origin.every((v,j)=>Math.abs(v-prior[i].origin[j])<.06))) return found;
    }
    return null;
  }
  const [x, y] = replacement.style.origin;
  for (const line of lines) {
    const glyphs = visibleGlyphs([line]);
    for (let i = 0; i < glyphs.length; i++) {
      const glyph = glyphs[i];
      if (Math.abs(glyph.origin[0] - x) > 0.2 || Math.abs(glyph.origin[1] - y) > 0.2) continue;
      const found = glyphs.slice(i, i + [...text].length);
      if (found.map(item => item.char).join('') === text && !found.some(item => used.has(item))) {
        if(found.length){const raw=line.text.slice(found[0].offset,found.at(-1).offset+found.at(-1).char.length);
          if(replacement.text.trim().replace(/\s+/gu,' ')!==raw.trim().replace(/\s+/gu,' '))continue;}
        return found;
      }
    }
  }
  return null;
}

function replacementArea(replacement, newGlyphs) {
  const boxes = [...(replacement.glyphs || []), ...newGlyphs].map(glyph => glyphBox(glyph.quad));
  if (replacement.box) boxes.push(replacement.box);
  const bounds = boxes.reduce((a, b) => [
    Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])
  ]);
  return [bounds[0] - 1, bounds[1] - 1, bounds[2] + 1, bounds[3] + 1];
}

function sameRasterOutsideAreas(before, after, areas, mupdf, outlined = [], visible = []) {
  const scale = 1.5;
  if (!canRasterizePage(before, scale) || !canRasterizePage(after, scale)) return false;
  const matrix = mupdf.Matrix.scale(scale, scale);
  const a = before.toPixmap(matrix, mupdf.ColorSpace.DeviceRGB, false);
  let b;
  try {
    b = after.toPixmap(matrix, mupdf.ColorSpace.DeviceRGB, false);
    const width = a.getWidth();
    const height = a.getHeight();
    const channels = a.getNumberOfComponents();
    const stride = a.getStride();
    if (width !== b.getWidth() || height !== b.getHeight() || stride !== b.getStride() ||
        channels !== b.getNumberOfComponents() || a.getX() !== b.getX() || a.getY() !== b.getY()) return false;
    const x0 = a.getX();
    const y0 = a.getY();
    const masks = areas.map(([left, top, right, bottom]) => [
      Math.max(0, Math.min(width, Math.floor(left * scale - x0))), Math.floor(top * scale - y0),
      Math.min(width, Math.max(0, Math.ceil(right * scale - x0))), Math.ceil(bottom * scale - y0)
    ]);
    const first = a.getPixels();
    const second = b.getPixels();
    // Un formulario almacenado pero no pintado podría contener rutas con
    // las mismas coordenadas. Cada edición de contornos debe ser visible.
    for (const index of new Set([...outlined,...visible])) {
      const [left,top,right,bottom] = masks[index];
      let visible = false;
      for (let row = Math.max(0,top); !visible && row < Math.min(bottom,height); row++) {
        const start = row * stride;
        for (let i = start+left*channels; i<start+right*channels; i++) {
          if (first[i] !== second[i]) {visible = true;break;}
        }
      }
      if (!visible) return outlined.includes(index)?'OUTLINES_INVISIBLE':'GLIFO_NO_VISIBLE';
    }
    // Tras comprobar la tinta por índice, ordenar una vez para todas las filas.
    // Comparar bloques completos y los bytes de borde, sin tocar el relleno del stride.
    masks.sort((l, r) => l[0] - r[0]);
    const words = bytes => bytes.byteOffset % 4 ? null :
      new Uint32Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 4));
    const leftWords = words(first), rightWords = words(second);
    function equalRange(i, end) {
      if (leftWords && rightWords) {
        for (; i < end && i % 4; i++) if (first[i] !== second[i]) return false;
        for (; i + 4 <= end; i += 4) if (leftWords[i / 4] !== rightWords[i / 4]) return false;
      }
      for (; i < end; i++) if (first[i] !== second[i]) return false;
      return true;
    }
    for (let row = 0; row < height; row++) {
      const start = row * stride;
      let column = 0;
      for (const mask of masks) {
        if (row < mask[1] || row >= mask[3]) continue;
        if (!equalRange(start + column * channels, start + mask[0] * channels)) return false;
        column = Math.max(column, mask[2]);
      }
      if (!equalRange(start + column * channels, start + width * channels)) return false;
    }
    return true;
  } finally {
    if (b) b.destroy();
    a.destroy();
  }
}

// Un guardado completo puede renumerar los objetos. Comparar su contenido.
function sameDocumentMetadata(before,after) {
  const keys=['Title','Author','Subject','Keywords','Creator','Producer','CreationDate','ModDate'];
  if (before.getMetaData('format')!==after.getMetaData('format') ||
      keys.some(k=>before.getMetaData('info:'+k)!==after.getMetaData('info:'+k))) return false;
  const refs=new Set(), keep=ref=>(refs.add(ref),ref);
  const metadata=doc=>keep(keep(keep(doc.getTrailer()).get('Root')).get('Metadata'));
  try {
    const a=metadata(before), b=metadata(after);
    if (a.isNull() || b.isNull()) return a.isNull() && b.isNull();
    const left=keep(a.readStream()), right=keep(b.readStream());
    const x=left.asUint8Array(), y=right.asUint8Array();
    return x.length===y.length && x.every((v,i)=>v===y[i]);
  } finally {refs.forEach(ref=>ref.destroy());}
}

function sameDocumentStructure(before,after) {
 if (!sameDocumentMetadata(before,after) ||
     JSON.stringify(before.loadOutline())!==JSON.stringify(after.loadOutline())) return false;
 let a,b;
 try {
   a=before.getEmbeddedFiles(); b=after.getEmbeddedFiles();
   if (Object.keys(a).length!==Object.keys(b).length) return false;
   for (const key of Object.keys(a)) {
     if (!Object.hasOwn(b,key)) return false;
     let x,y;
     try {
       x=before.getEmbeddedFileContents(a[key]); y=after.getEmbeddedFileContents(b[key]);
       if (!x || !y) return false;
       const left=x.asUint8Array(),right=y.asUint8Array();
       if (left.length!==right.length || left.some((v,i)=>v!==right[i])) return false;
     } finally {x?.destroy();y?.destroy();}
   }
   return true;
 } finally {
   for(const file of Object.values(a||{}))file.destroy();
   for(const file of Object.values(b||{}))file.destroy();
 }
}

function pageStructure(page) {
 const links=page.getLinks();
 let widgets, annotations;
 try {
  widgets = page.getWidgets();
  annotations = page.getAnnotations();
  return JSON.stringify({label:page.getLabel(),boxes:['MediaBox','CropBox','BleedBox','TrimBox','ArtBox'].map(k=>page.getBounds(k)),
    links:links.map(l=>[l.getBounds(),l.getURI()]),
    widgets:widgets.map(w=>[w.getFieldType(),w.getName(),w.getValue(),w.getFieldFlags(),w.getBounds()]),
    annotations:annotations.map(a=>[a.getType(),a.getBounds(),a.getContents(),a.getFlags(),a.getAuthor()])});
 } finally {
  links.forEach(l=>l.destroy());
  widgets?.forEach(w=>w.destroy());
  annotations?.forEach(a=>a.destroy());
 }
}
// Capture the actual painted GID and retain its font until the isolated ink test finishes.
// A ToUnicode mapping may extract correctly while the GID has no outline.
function verifyPaintedGlyphs(page, targets, mupdf) {
 if(!targets.length)return null;
 const found=new Map(),fonts=new Map(),cache=new Map();
 const key=(x,y,uni)=>`${Math.round(x*5)}:${Math.round(y*5)}:${uni}`;
 const wanted=new Map(targets.map(g=>[key(...g.origin,g.char.codePointAt(0)),g]));
 const collect=(text,ctm,cs,color,alpha,stroke)=>{
  try {
   if(alpha<=0)return;
   text.walk({showGlyph(font,trm,gid,uni){
    const m=mupdf.Matrix.concat(trm,ctm), k=key(m[4],m[5],uni);
    if(!wanted.has(k))return;
    if(!fonts.has(font.pointer))fonts.set(font.pointer,new mupdf.Font(font.pointer));
    found.set(k,{font:fonts.get(font.pointer),gid,uni});
   }});
  } finally {text.destroy();cs.destroy();stroke?.destroy();}
 };
 const device=new mupdf.Device({fillText:collect,strokeText:(t,s,m,c,v,a)=>collect(t,m,c,v,a,s)});
 try {
  page.runPageContents(device,mupdf.Matrix.identity);
  device.close();
  for(const [k,g] of wanted){
   const hit=found.get(k);
   if(!hit)return 'FUENTE_NO_VERIFICADA';
   if(hit.gid<=0)return 'GLIFO_NO_VISIBLE';
   const id=hit.font.pointer+':'+hit.gid;
   if(!cache.has(id)){
    const text=new mupdf.Text();
    let pix,draw;
    try {
     text.showGlyph(hit.font,[48,0,0,-48,96,96],hit.gid,hit.uni);
     const box=text.getBounds(null,mupdf.Matrix.identity).map((v,i)=>i<2?Math.floor(v)-2:Math.ceil(v)+2);
     if(!box.every(Number.isFinite)||box[2]-box[0]>512||box[3]-box[1]>512||box[2]<=box[0]||box[3]<=box[1])return 'FUENTE_NO_VERIFICADA';
     pix=new mupdf.Pixmap(mupdf.ColorSpace.DeviceGray,box,false);pix.clear(255);
     draw=new mupdf.DrawDevice(mupdf.Matrix.identity,pix);
     draw.fillText(text,mupdf.Matrix.identity,mupdf.ColorSpace.DeviceGray,[0],1);draw.close();
     cache.set(id,pix.getPixels().some(v=>v<245));
    } finally {draw?.destroy();pix?.destroy();text.destroy();}
   }
   if(!cache.get(id))return 'GLIFO_NO_VISIBLE';
  }
  return null;
 } catch {return 'FUENTE_NO_VERIFICADA';}
 finally {device.destroy();fonts.forEach(f=>f.destroy());}
}
// Text in an existing hidden OCR layer (Tr=3) must not become visible.
// Observe the rendering device rather than guessing from extraction or font names.
function hiddenTargetIssue(page, targets, mupdf) {
  if (!targets.length) return null;
  const key=(x,y,uni)=>`${Math.round(x*5)}:${Math.round(y*5)}:${uni}`;
  const wanted=new Set(targets.filter(g=>/\S/u.test(g.char)).map(g=>key(...g.origin,g.char.codePointAt(0))));
  if(!wanted.size)return null;
  let hidden=false;
  const inspect=(text,ctm)=>{
    try {text.walk({showGlyph(font,trm,gid,uni){
      const m=mupdf.Matrix.concat(trm,ctm);
      if(wanted.has(key(m[4],m[5],uni)))hidden=true;
    }});} finally {text.destroy();}
  };
  const paint=(text,ctm,cs,color,alpha)=>{
    try {if(alpha<=0)inspect(text,ctm);else text.destroy();}finally{cs.destroy();}
  };
  const device=new mupdf.Device({ignoreText:inspect,fillText:paint,
    strokeText:(t,s,m,c,v,a)=>{try{paint(t,m,c,v,a);}finally{s.destroy();}}});
  try {page.runPageContents(device,mupdf.Matrix.identity);device.close();return hidden?'HIDDEN_TEXT_BLOCK':null;}
  catch {return 'FUENTE_NO_VERIFICADA';}
  finally {device.destroy();}
}
function sameUnchangedText(expected,actual) {
  try {assertSameGlyphs(expected,actual);} catch {return false;}
  return expected.every((g,i)=>{
    const h=actual[i];
    return normalizedFont(g.fontName)===normalizedFont(h.fontName) &&
      Math.abs(g.size-h.size)<.06 && g.bold===h.bold && g.italic===h.italic && sameGlyphColor(g.color,h.color);
  });
}

function checkEditedPage(before, after, plan, mupdf) {
  if(pageStructure(before)!==pageStructure(after))return 'STRUCTURE_CHANGED';
  const bounds = after.getBounds(), transform = after.getTransform();
  if (before.getBounds().some((value, i) => value !== bounds[i]) ||
      before.getTransform().some((value, i) => value !== transform[i])) return 'PAGE_LAYOUT_CHANGED';
  const areas = [], outlined = [], changedAreas=[];
  let readingOrderChanged=false;
  if (plan?.finalAreas) {
    // Segunda comprobación directa, desde la entrada inicial hasta la última
    // copia. No usar el área mayor de contexto que aparece en las imágenes.
    areas.push(...plan.finalAreas);
    const outside=page=>visibleGlyphs(extractLines(page,true)).filter(g=>{
      const box=glyphBox(g.quad);
      return !areas.some(a=>rvHit(a,box));
    });
    if (!sameUnchangedText(outside(before),outside(after)))return 'OTHER_TEXT_OR_OLD_GLYPHS_PRESENT';
  } else if (plan) {
    const faithful=plan.direct541 || (byId('preserveOriginalDesign')?.checked ?? true);
    const lines = extractLines(after, true);
    const used = new Set(), painted=[], priorRuns=[];
    for (const replacement of plan.replacements) {
      const glyphs = replacementGlyphs(lines, replacement, used);
      if (!glyphs) return 'REPLACEMENT_TEXT_MISSING';
      if(faithful && replacement.typography && glyphs.some((g,i)=>
        normalizedFont(g.fontName||'')!==normalizedFont(replacement.expectedFonts541?.[i]||replacement.outlined?.fontName||replacement.style.fontName||'') ||
        !sameGlyphColor(g.color,replacement.style.color) ||
        g.bold!==replacement.style.bold || g.italic!==replacement.style.italic ||
        Math.abs(g.size-(replacement.outlined?.sizes[i] ?? replacement.typography.expectedSize))>.13
      ))return 'TYPOGRAPHY_CHANGED';
      glyphs.forEach(glyph => used.add(glyph));
      if (replacement.outlined) {
        const line = lines.find(l=>l.glyphs.includes(glyphs[0]));
        if (!line || !line.text.startsWith(replacement.text,glyphs[0].offset)) return 'REPLACEMENT_TEXT_MISSING';
        outlined.push(areas.length);
      }
      if(!replacement.outlined)painted.push(...glyphs);
      if(glyphs.some(g=>{const b=glyphBox(g.quad);return b[0]<bounds[0]-.1||b[1]<bounds[1]-.1||b[2]>bounds[2]+.1||b[3]>bounds[3]+.1;}))return 'DESBORDE';
      // Usar los límites reales de las dos versiones en la verificación y en las vistas.
      const area=replacementArea(replacement,glyphs);
      if(faithful){
        const old=(replacement.glyphs || []).map(g=>glyphBox(g.quad));
        const fresh=glyphs.map(g=>glyphBox(g.quad));
        const overlap=(a,b)=>Math.max(0,Math.min(a[2],b[2])-Math.max(a[0],b[0]))*Math.max(0,Math.min(a[3],b[3])-Math.max(a[1],b[1]));
        for(const other of priorRuns){
          if(!overlap(area,other.area))continue;
          const sum=(a,b)=>a.reduce((n,x)=>n+b.reduce((m,y)=>m+overlap(x,y),0),0);
          if(sum(fresh,other.fresh)>sum(old,other.old)+1)return 'DESBORDE';
        }
        priorRuns.push({old,fresh,area});
        for(const neighbor of plan.remaining){
          const b=glyphBox(neighbor.quad);
          if(!overlap(area,b))continue;
          const prior=old.reduce((n,a)=>n+overlap(a,b),0),next=fresh.reduce((n,a)=>n+overlap(a,b),0);
          if(next>prior+Math.max(1,neighbor.size*.12))return 'DESBORDE';
        }
      }
      replacement.verifiedBox=area;
      if (replacement.fixedPositions541) {
        const from=areas.length;
        const prior=replacement.glyphs.filter(g=>g.char.trim());
        for (const [i,g] of glyphs.entries()) {
          if (prior[i].char===g.char) continue;
          changedAreas.push(areas.length);
          areas.push(replacementArea({glyphs:[prior[i]]},[g]));
        }
        replacement.verifiedAreas=areas.slice(from);
      } else {
        if((replacement.source??'').normalize('NFC')!==replacement.text.normalize('NFC'))changedAreas.push(areas.length);
        areas.push(area);
      }
    }
    const issue=verifyPaintedGlyphs(after,painted,mupdf);
    if(issue)return issue;
    // Compare the logical stream order separately from geometry; the fallback can
    // reinsert real text at the end of a stream. Never label that as fully verified.
    const positionKey=g=>JSON.stringify([g.char,...g.origin.map(v=>Math.round(v*100))]);
    const selected=new Map();
    for(const r of plan.replacements) {
      let i=0;
      for (const g of r.glyphs||[]) {
        if (!g.char.trim()) continue;
        selected.set(positionKey(g),r.fixedPositions541 ? {text:r.text[i++]} : r);
      }
    }
    const emitted=new Set();let expectedOrder='';
    for(const g of visibleGlyphs(extractLines(before,false))){const r=selected.get(positionKey(g));
      if(!r)expectedOrder+=g.char;else if(!emitted.has(r)){emitted.add(r);expectedOrder+=r.text.replace(/\s+/gu,'');}}
    readingOrderChanged=plan.replacements.every(r=>Array.isArray(r.glyphs)) && expectedOrder!==visibleGlyphs(lines).map(g=>g.char).join('');
    if (!sameUnchangedText([...plan.remaining],visibleGlyphs(lines).filter(glyph=>!used.has(glyph)))) {
      return 'OTHER_TEXT_OR_OLD_GLYPHS_PRESENT';
    }
  }
  if(!plan){
    const a=extractLines(before,true), b=extractLines(after,true);
    if(JSON.stringify(a.map(l=>l.text))!==JSON.stringify(b.map(l=>l.text)))return 'OTHER_TEXT_OR_OLD_GLYPHS_PRESENT';
    if(!sameUnchangedText(visibleGlyphs(a),visibleGlyphs(b)))return 'OTHER_TEXT_OR_OLD_GLYPHS_PRESENT';
  }
  const check = sameRasterOutsideAreas(before, after, areas, mupdf, outlined,changedAreas);
  if (typeof check==='string') return check;
  return check ? (readingOrderChanged?'READING_ORDER_REVIEW':null) : 'PIXELS_OUTSIDE_TARGET_CHANGED';
}

async function verifyEditedPdf(original, edited, pageCount, plans, scanNotes, mupdf) {
  const pauseIfNeeded = makePagePause();
  const pages = scanNotes.map(note => ({...note}));
  const checks = {status: 'unchanged', pageCount, checkedPages: 0, attempted: 0, pages};
  if (!plans.length) {
    if (pages.length) checks.status = 'review';
    return checks;
  }
  checks.attempted = plans.reduce((sum, plan) => sum + plan.replacements.length, 0);
  checks.status = pages.length ? 'review' : 'verified';
  const byPage = new Map(plans.map(plan => [plan.pageNumber, plan]));
  let before;
  let after;
  try {
    before = mupdf.Document.openDocument(original, 'application/pdf');
    after = mupdf.Document.openDocument(edited, 'application/pdf');
    if(!sameDocumentStructure(before,after)) {
      checks.status='failed';pages.push({page:null,code:'STRUCTURE_CHANGED'});return checks;
    }
    if (before.countPages() !== pageCount || after.countPages() !== pageCount) {
      checks.status = 'failed';
      pages.push({page: null, code: 'PAGE_COUNT_CHANGED'});
      return checks;
    }
    for (let i = 0; i < pageCount; i++) {
      await pauseIfNeeded();
      const a = before.loadPage(i);
      let b;
      try {
        b = after.loadPage(i);
        const issue = checkEditedPage(a, b, byPage.get(i), mupdf);
        checks.checkedPages++;
        if (issue) {
          if(issue==='READING_ORDER_REVIEW'){if(checks.status!=='failed')checks.status='review';}
          else checks.status = 'failed';
          pages.push({page: i + 1, code: issue});
        }
      } finally {
        if (b) b.destroy();
        a.destroy();
      }
    }
  } catch {
    checks.status = 'failed';
    pages.push({page: null, code: 'VERIFICATION_FAILED'});
  } finally {
    if (after) after.destroy();
    if (before) before.destroy();
  }
  return checks;
}

async function verifyCombinedOutput(original,finalBytes,pageCount,edits,mupdf) {
  const groups=new Map();
  for (const e of edits) {
    if (!groups.has(e.page)) groups.set(e.page,{pageNumber:e.page-1,replacements:[],finalAreas:[]});
    const plan=groups.get(e.page);
    plan.replacements.push(e);
    plan.finalAreas.push(...(e.areas||[e.box]));
  }
  return verifyEditedPdf(original,finalBytes,pageCount,[...groups.values()],[],mupdf);
}

function normalizedFont(name) {
  return name.replace(/^[A-Z]{6}\+/, '').replace(/[^a-z0-9]/gi, '').toLowerCase()
    .replace(/^(arial(?:bold|italic|bolditalic)?)mt$/, '$1')
    .replace(/^(dejavusans(?:mono)?|dejavuserif)book$/, '$1');
}

function fontResources(page) {
  const {PDFName, PDFDict, PDFRef} = PDFLib;
  const ctx = page.doc.context;
  const visit = new Set();
  const fonts = new Map();
  function scan(resources) {
    if (!(resources instanceof PDFDict) || visit.has(resources)) return;
    visit.add(resources);
    const entries = resources.lookupMaybe(PDFName.of('Font'), PDFDict);
    for (const [, ref] of entries?.entries() || []) {
      if (!(ref instanceof PDFRef)) continue;
      const font = ctx.lookupMaybe(ref, PDFDict);
      const name = font?.lookupMaybe(PDFName.of('BaseFont'), PDFName)?.decodeText();
      if (!name) continue;
      const key = normalizedFont(name);
      if (!fonts.has(key)) fonts.set(key, new Map());
      fonts.get(key).set(ref.tag, {ref, font});
    }
    const forms = resources.lookupMaybe(PDFName.of('XObject'), PDFDict);
    for (const [, obj] of forms?.entries() || []) {
      const stream = ctx.lookup(obj);
      if (stream?.dict?.lookupMaybe(PDFName.of('Subtype'), PDFName)?.decodeText() === 'Form') {
        scan(stream.dict.lookupMaybe(PDFName.of('Resources'), PDFDict));
      }
    }
  }
  scan(page.node.Resources());
  return fonts;
}

function cmapCodes(stream, bytes) {
  const mappings = new Map();
  if (!(stream instanceof PDFLib.PDFRawStream)) return mappings;
  const cmap = new TextDecoder().decode(PDFLib.decodePDFRawStream(stream).decode());
  const token = /<([0-9a-f]+)>|\[|\]/gi;
  function add(code, hex) {
    if (!hex || hex.length % 4 || !Number.isSafeInteger(code) || code < 0 || code >= 256 ** bytes) return;
    const str = String.fromCharCode(...(hex.match(/.{4}/g).map(unit => parseInt(unit, 16))));
    if ([...str].length === 1 && !mappings.has(str)) mappings.set(str, code);
  }
  for (const block of cmap.matchAll(/beginbf(char|range)\b([\s\S]*?)endbf\1\b/g)) {
    const entries = [...block[2].matchAll(token)];
    let i = 0;
    while (i < entries.length) {
      const first = entries[i++][1];
      if (block[1] === 'char') {
        add(parseInt(first, 16), entries[i++]?.[1]);
        continue;
      }
      const last = parseInt(entries[i++]?.[1], 16);
      let code = parseInt(first, 16);
      const out = entries[i++];
      if (!out || !Number.isSafeInteger(code) || last - code > 65535) break;
      if (out[0] === '[') {
        while (i < entries.length && entries[i][0] !== ']') {
          add(code++, entries[i++][1]);
        }
        i++;
      } else if (out[1]?.length === 4) {
        const start = parseInt(out[1], 16);
        for (let cid = code; cid <= last && start + cid - code <= 65535; cid++) {
          add(cid, (start + cid - code).toString(16).padStart(4, '0'));
        }
      }
    }
  }
  return mappings;
}

function embeddedFontEncoding(font) {
  const {PDFName, PDFArray, PDFNumber, PDFDict, PDFRawStream} = PDFLib;
  const key = PDFName.of;
  const name = font.lookupMaybe(key('Subtype'), PDFName)?.decodeText();
  const encoding = font.get(key('Encoding'));
  const scheme = encoding instanceof PDFName ? encoding.decodeText() : null;
  const cmap = font.lookupMaybe(key('ToUnicode'), PDFRawStream);
  if (name === 'Type0' && scheme === 'Identity-H' && cmap) {
    const sub = font.lookupMaybe(key('DescendantFonts'), PDFArray)?.lookupMaybe(0, PDFDict);
    if (!sub) return null;
    const codes = cmapCodes(cmap, 2);
    const widths = sub.lookupMaybe(key('W'), PDFArray);
    const fallback = sub.lookupMaybe(key('DW'), PDFNumber)?.asNumber() ?? 1000;
    const explicit = new Map();
    for (let i = 0; widths && i < widths.size();) {
      const start = widths.lookupMaybe(i++, PDFNumber)?.asNumber();
      const value = widths.lookup(i++);
      if (value instanceof PDFArray) {
        value.asArray().forEach((entry, j) => {
          if (entry instanceof PDFNumber) explicit.set(start + j, entry.asNumber());
        });
      } else {
        const last = value instanceof PDFNumber ? value.asNumber() : -1;
        const width = widths.lookupMaybe(i++, PDFNumber)?.asNumber();
        if (Number.isInteger(start) && last - start <= 65535) {
          for (let code = start; code <= last; code++) explicit.set(code, width);
        }
      }
    }
    return {bytes: 2, code: char => codes.get(char), width: code => explicit.get(code) ?? fallback};
  }
  if (['TrueType', 'Type1'].includes(name)) {
    const widths = font.lookupMaybe(key('Widths'), PDFArray);
    const start = font.lookupMaybe(key('FirstChar'), PDFNumber)?.asNumber();
    if (!widths || start == null) return null;
    if (!cmap && scheme !== 'WinAnsiEncoding') return null;
    const codes = cmap ? cmapCodes(cmap, 1) : null;
    return {bytes: 1, code: char => codes ? codes.get(char) : encodeCp1252(char)?.[0],
      width: code => code >= start && code < start + widths.size()
        ? widths.lookupMaybe(code - start, PDFNumber)?.asNumber() : undefined};
  }
  return null;
}

function measureNativeFont(resources, style, text, cache) {
  const variants = resources.get(normalizedFont(style.fontName || ''));
  if (!variants) return null;
  for (const {ref, font} of variants.values()) {
    if (!cache.has(ref.tag)) {
      try {
        cache.set(ref.tag, embeddedFontEncoding(font));
      } catch {
        cache.set(ref.tag, null);
      }
    }
    const spec = cache.get(ref.tag);
    if (!spec) continue;
    const codes = [...text].map(spec.code);
    if (codes.some(code => code == null)) continue;
    const widths = codes.map(spec.width);
    if (widths.some(width => !Number.isFinite(width) || width < 0)) continue;
    const hex = codes.map(code => code.toString(16).padStart(spec.bytes * 2, '0')).join('');
    return {ref, encoded: PDFLib.PDFHexString.of(hex),
      width: widths.reduce((sum, width) => sum + width, 0) * style.size / 1000};
  }
  return null;
}

function measureMixedDateFont(resources, run, fallback, cache) {
  if (!resources.has(normalizedFont(run.style.fontName || ''))) return null;
  const parts = [];
  let nativeCharacters = 0;
  let width = 0;
  for (const char of run.text) {
    let piece = measureNativeFont(resources, run.style, char, cache);
    if (piece) {
      nativeCharacters++;
    } else {
      piece = {ref: fallback.ref, encoded: fallback.encodeText(char),
        width: fallback.widthOfTextAtSize(char, run.style.size)};
    }
    width += piece.width;
    const hex = piece.encoded.asString();
    const previous = parts.at(-1);
    if (previous && previous.ref.tag === piece.ref.tag) previous.hex += hex;
    else parts.push({ref: piece.ref, hex});
  }
  return nativeCharacters ? {width, allNative: nativeCharacters === [...run.text].length,
    parts: parts.map(({ref, hex}) => ({ref, encoded: PDFLib.PDFHexString.of(hex)}))} : null;
}

// 4.8.6: el ancho original no equivale al espacio libre de un campo.
// Solo extender hacia la derecha con geometría y fondo uniforme comprobados.
// No mover vecinos, reducir tipografía ni asumir que una zona vacía es ilimitada.
// 4.9.1: diagnóstico del límite físico, separado de la política de edición.
// El corredor solo aumenta el espacio cuando se verifica visualmente. No mueve
// texto vecino, no modifica fuentes y no cambia las reglas de fechas protegidas.
function findDateClearance(page, lines, replacements, mupdf) {
  for (const run of replacements) {
    delete run.availableWidth;
    run.roomInfo={limit:'unsupported',gap:null};
  }
  const growing = replacements.filter(run => run.direction[0] > .999 && Math.abs(run.direction[1]) < .001 &&
    // Las cifras de identificadores ordinarios también pueden crecer si hay espacio.
    // Las fechas exclusivamente numéricas mantienen la política previa.
    (/\p{L}/u.test(run.text) || (/^\d+$/u.test(run.source)&&/^\d+$/u.test(run.text))) &&
    run.text !== run.source && !run.adjacentWord && Number.isFinite(run.width) && run.width > 0 && run.glyphs?.length);
  if (!growing.length) return;
  const scale = 2;
  const pix = page.toPixmap(mupdf.Matrix.scale(scale, scale), mupdf.ColorSpace.DeviceRGB, false);
  try {
    const data = pix.getPixels();
    const ox = pix.getX(), oy = pix.getY(), stride = pix.getStride();
    const [left, pageTop, pageRight, pageBottom] = page.getBounds();
    const glyphs = visibleGlyphs(lines).map(g => ({g, box:glyphBox(g.quad)}));
    for (const run of growing) {
      const x = run.style.origin[0], right = x + run.width;
      const own = new Set(run.glyphs);
      const boxes = run.glyphs.map(g => glyphBox(g.quad));
      const top = Math.min(...boxes.map(b => b[1])), bottom = Math.max(...boxes.map(b => b[3]));
      if (![x,right,top,bottom].every(Number.isFinite) || x < left || top < pageTop || bottom > pageBottom) continue;
      let limit = Math.min(right + 120, pageRight - 2);
      const info=run.roomInfo={limit:pageRight-2<=right+120?'page':'scan-limit',gap:null};
      const gap = Math.max(1.5, .22 * run.style.size);
      for (const {g,box:[x0,y0,x1,y1]} of glyphs) {
        if (!own.has(g) && x1 > right + .1 && y0 < bottom && y1 > top && x0-gap < limit) {
          limit = x0-gap;
          info.limit='neighbor';info.gap=x0-right;
        }
      }
      const start = Math.ceil((right + .5) * scale) - ox;
      const end = Math.min(pix.getWidth(), Math.floor(limit * scale) - ox);
      const y0 = Math.max(0, Math.floor(top * scale) - oy);
      const y1 = Math.min(pix.getHeight(), Math.ceil(bottom * scale) - oy);
      if (start < 0 || end <= start + 2 || y1 <= y0 || pix.getNumberOfComponents() !== 3) continue;
      const ref = y0 * stride + start * 3;
      const same = at => [0,1,2].every(ch => Math.abs(data[ref+ch]-data[at+ch]) <= 8);
      let stop = start;
      columns: for (let col=start; col<end; col++) {
        for (let row=y0;row<y1;row++) if (!same(row*stride+col*3)) break columns;
        stop=col+1;
      }
      if(stop<end){info.limit='ink';info.gap=(stop+ox)/scale-right;}
      if (stop < start + 2) continue;
      const clearance = (stop+ox)/scale - 1 - x;
      if (clearance > run.width) run.availableWidth = clearance;
    }
  } finally { pix.destroy(); }
}

function roomDescription491(info){
  return ({neighbor:'Texto vecino',page:'Margen de página',ink:'Tinta, borde o fondo no uniforme',
    'scan-limit':'Límite de exploración',unsupported:'Expansión no comprobada para este formato'})[info?.limit]||'';
}

function verifiedTextRoom(run) {
  return Math.max(run.width, Number.isFinite(run.availableWidth) ? run.availableWidth : 0);
}

function dateFit(natural, run) {
  const x = Math.min(1, verifiedTextRoom(run) / natural);
  // Share a tight fit between width and size to keep glyph proportions closer to the source.
  const y = x < .98 ? Math.pow(x, .43) : 1;
  return {x, y, aspect: x / y};
}

function textPositionStreams(page) {
  const wrappers = new Set();
  const streams = new Map();
  const collect = obj => (wrappers.add(obj), obj);
  const visit = new Set();
  function walkResources(resources, ancestors) {
    if (!resources.isDictionary()) return;
    const forms = collect(resources.get('XObject'));
    if (!forms.isDictionary()) return;
    forms.forEach(object => {
      const stream = collect(object);
      const ref = stream.asIndirect();
      const subtype = collect(stream.get('Subtype'));
      if (!ref || ancestors.has(ref) || !stream.isStream() || !subtype.isName() || subtype.asName() !== 'Form') return;
      streams.set(ref, stream);
      if (!visit.has(ref)) {
        visit.add(ref);
        walkResources(collect(stream.get('Resources')), new Set([...ancestors, ref]));
      }
    });
  }
  const object = collect(page.getObject());
  const contents = collect(object.get('Contents'));
  const shared = contents.isArray() ? Array.from({length: contents.length}, (_, i) => collect(contents.get(i))) : [contents];
  for (const stream of shared) if (stream.isStream() && stream.asIndirect()) streams.set(stream.asIndirect(), stream);
  walkResources(collect(object.getInheritable('Resources')), new Set());
  return {streams, dispose: () => wrappers.forEach(object => object.destroy())};
}

function textShows(bytes) {
  const decoder = new TextDecoder();
  const ops = [];
  let previous;
  for (let i = 0; i < bytes.length;) {
    const [token, next] = pdfParseToken(bytes, i);
    if (!token || next <= i) break;
    i = next;
    if (token.kind === 'word') {
      if (bytesEq(token.value, 'BI')) throw new Error('Inline image in text stream');
      if (bytesEq(token.value, 'Tj') && previous && ['literal', 'hex'].includes(previous.kind)) {
        ops.push({start: previous.start, end: token.end, items: [previous]});
      } else if (bytesEq(token.value, 'TJ') && previous?.kind === 'array' &&
        previous.children.every(item => item.kind !== 'word' || /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(decoder.decode(item.value)))) {
        ops.push({start: previous.start, end: token.end, items: previous.children});
      }
    }
    previous = token;
  }
  return ops;
}

function positionGlyphKey(color) {
  if (color.length !== 3) return 0;
  const rgb = color.map(value => Math.round(value * 255));
  if (rgb.some(value => value % 8 < 3 || value % 8 > 5)) return 0;
  return Math.floor(rgb[0] / 8) * 1024 + Math.floor(rgb[1] / 8) * 32 + Math.floor(rgb[2] / 8);
}

function alignedGlyphs(left, right) {
  const order = (a, b) => Math.round(a.origin[1] * 10) - Math.round(b.origin[1] * 10)
    || a.char.localeCompare(b.char) || a.origin[0] - b.origin[0];
  const a = [...left].sort(order);
  const b = [...right].sort(order);
  if (a.length !== b.length || a.some((g, i) => g.char !== b[i].char || Math.abs(g.origin[1] - b[i].origin[1]) > .08)) {
    throw new Error('Glyph alignment failed');
  }
  return a.map((glyph, i) => [glyph, b[i]]);
}

function middleValue(values) {
  const ordered = [...values].sort((a, b) => a - b);
  const i = Math.floor(ordered.length / 2);
  return ordered.length % 2 ? ordered[i] : (ordered[i - 1] + ordered[i]) / 2;
}

function recoveryStream(data, shows, tags, shifts, splits) {
  const encoder = new TextEncoder();
  const chunks = [];
  let previous = 0;
  for (const {start, end, items} of shows) {
    if (!tags && !items.some(({key}) => shifts.has(key) || splits.has(key))) continue;
    chunks.push(data.subarray(previous, start), encoder.encode('\n'));
    for (const {token, key} of items) {
      const raw = data.subarray(token.start, token.end);
      if (!key) {
        chunks.push(encoder.encode('['), raw, encoder.encode('] TJ\n'));
        continue;
      }
      if (tags) {
        const channels = [10, 5, 0].map(shift => ((4 + 8 * ((key >> shift) & 31)) / 255).toFixed(8));
        chunks.push(encoder.encode(channels.join(' ') + ' rg\n'));
      }
      const offset = shifts.get(key) || 0;
      if (offset) chunks.push(encoder.encode(`[${(-offset).toFixed(8)}] TJ\n`));
      if (splits.has(key)) {
        for (const [byte, units] of splits.get(key)) {
          const hex = byte.toString(16).padStart(2, '0');
          chunks.push(encoder.encode(`[${(-units).toFixed(8)}] TJ\n<${hex}> Tj\n[${units.toFixed(8)}] TJ\n`));
        }
      } else {
        chunks.push(raw, encoder.encode(' Tj\n'));
      }
      if (offset) chunks.push(encoder.encode(`[${offset.toFixed(8)}] TJ\n`));
    }
    previous = end;
  }
  chunks.push(data.subarray(previous));
  const bytes = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

function restoreNeighborPositions(page, expected) {
  const {streams, dispose} = textPositionStreams(page);
  const tracked = [];
  const keyTokens = new Map();
  let last = 0;
  try {
    for (const stream of streams.values()) {
      const buffer = stream.readStream();
      let bytes;
      try { bytes = buffer.asUint8Array().slice(); } finally { buffer.destroy(); }
      const shows = textShows(bytes).map(({start, end, items}) => ({
        start, end, items: items.map(token => {
          const string = token.kind === 'hex' || token.kind === 'literal';
          const key = string ? ++last : 0;
          if (key) keyTokens.set(key, token);
          return {token, key};
        })
      }));
      if (shows.length) tracked.push({stream, bytes, shows});
    }
    if (!last || last >= 32768) throw new Error('Too many text operands');
    const render = (tags, shifts = new Map(), splits = new Map()) => {
      for (const {stream, bytes, shows} of tracked) stream.writeStream(recoveryStream(bytes, shows, tags, shifts, splits));
      return visibleGlyphs(extractLines(page, false));
    };
    const raw = visibleGlyphs(extractLines(page, false));
    const marked = render(true);
    alignedGlyphs(raw, marked);
    const routes = new Map();
    for (const [wanted, got] of alignedGlyphs(expected, marked)) {
      const dx = wanted.origin[0] - got.origin[0];
      const key = positionGlyphKey(got.color);
      if (Math.abs(dx) > .035 && !keyTokens.has(key)) throw new Error('Shifted glyph operator is unknown');
      if (!routes.has(key)) routes.set(key, []);
      routes.get(key).push({got, dx});
    }
    const affected = [...routes].filter(([, chars]) => chars.some(({dx}) => Math.abs(dx) > .035));
    const calibrated = render(true, new Map(affected.map(([key]) => [key, 100])));
    const groups = new Map();
    for (const glyph of calibrated) {
      const key = positionGlyphKey(glyph.color);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(glyph);
    }
    const shifts = new Map();
    const splits = new Map();
    const order = (a, b) => a.origin[1] - b.origin[1] || a.origin[0] - b.origin[0];
    const round = n => Math.abs(n - Math.round(n)) < .15 ? Math.round(n) : n;
    for (const [key, items] of affected) {
      items.sort((a, b) => order(a.got, b.got));
      const moved = groups.get(key)?.sort(order);
      if (!moved || moved.length !== items.length || items.some((v, i) =>
        v.got.char !== moved[i].char || Math.abs(v.got.origin[1] - moved[i].origin[1]) > .03)) {
        throw new Error('Cannot calibrate text placement');
      }
      const gain = middleValue(items.map(({got}, i) => moved[i].origin[0] - got.origin[0]));
      if (!(gain > .2 && gain < 20)) throw new Error('Invalid text calibration');
      const units = items.map(({dx}) => 100 * dx / gain);
      if (Math.max(...units) - Math.min(...units) < 1) shifts.set(key, round(middleValue(units)));
      else {
        const token = keyTokens.get(key);
        const originalText=decodeCp1252(token.value);
        if (originalText.replace(/\s/g,'') !== items.map(({got}) => got.char).join('')) {
          throw new Error('Cannot preserve internal glyph positions');
        }
        let ci=0;
        splits.set(key,Array.from(token.value,(byte,i)=>[byte,/\s/.test(originalText[i])?0:round(units[ci++])]));
      }
    }
    assertSameGlyphs([...expected], render(false, shifts, splits));
  } catch (error) {
    for (const {stream, bytes} of tracked) stream.writeStream(bytes);
    throw error;
  } finally {
    dispose();
  }
}
