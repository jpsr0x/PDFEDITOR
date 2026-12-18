function sampleRgb(ctx, x, y, width, height) {
  const data = ctx.getImageData(x, y, width, height).data;
  const totals = [0, 0, 0];
  for (let i = 0; i < data.length; i += 4) {
    for (let channel = 0; channel < 3; channel++) totals[channel] += data[i + channel];
  }
  return totals.map(value => value / (data.length / 4 * 255));
}


let localReader43,ocrReady43;
const readerUrls43=[];
async function closeReader43(){
  const current=localReader43;
  localReader43=ocrReady43=null;
  try{await current?.terminate();}catch{}
  for(const url of readerUrls43.splice(0))URL.revokeObjectURL(url);
}
async function readLocalOCR(bitmap){
  if(!ocrReady43)ocrReady43=(async()=>{
    const kit=await JSZip.loadAsync(byId('ocr-kit43').textContent.trim(),{base64:true});
    async function urlFor(id){
      const u=URL.createObjectURL(new Blob([await kit.file(id).async('uint8array')],{type:'text/javascript'}));
      readerUrls43.push(u);
      return u;
    }
    const core=await urlFor('engine43')+'#core.js';
    const worker=await Tesseract.createWorker({workerPath:await urlFor('reader43'),workerBlobURL:false,corePath:core,
      cacheMethod:'none',gzip:true,errorHandler:()=>{}});
    localReader43=worker;
    await worker.loadLanguage([{code:'spa',data:await kit.file('language43').async('uint8array')}]);
    await worker.initialize('spa',Tesseract.OEM.LSTM_ONLY);
    await worker.setParameters({tessedit_pageseg_mode:Tesseract.PSM.AUTO});
    return worker;
  })();
  let timer;
  try{
    return await Promise.race([
      ocrReady43.then(reader=>reader.recognize(bitmap)),
      new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Tiempo de lectura agotado.')),110000);})
    ]);
  }catch(e){await closeReader43();throw e;}
  finally{clearTimeout(timer);}
}
function ocrFields43(lines,page,order){
  const blocks=[];
  for(const row of lines){
    const words=row.words||[];
    if(!words.length)continue;
    const glyphs=[];
    for(const word of words){
      const {x0,y0,x1,y1}=word.bbox;
      const chars=Array.from(word.text.normalize('NFC')),step=(x1-x0)/Math.max(chars.length,1);
      const base=row.bbox?.y1||y1;
      for(const [i,char] of chars.entries()){
        const x=x0+step*i;
        glyphs.push({char,origin:[x/2,base/2],size:Math.max(4,(y1-y0)/2),
         quad:[x/2,y0/2,(x+step)/2,y0/2,x/2,y1/2,(x+step)/2,y1/2]});
      }
    }
    if(glyphs.length)blocks.push({glyphs,text:words.map(w=>w.text).join(' '),direction:[1,0]});
  }
  const fields=reviewFields(blocks,page,order);
  return fields.filter(f=>f.kind!=='birth').map(({glyphs,...f})=>({...f,editable:false,ocr:true,spacing:null}));
}


function ocrLineChanges(words, rules, config) {
  let line = '';
  const spans = words.map(word => {
    if (line) line += ' ';
    const start = line.length;
    line += word.text;
    return {start, end: line.length, box: word.bbox};
  });
  const groups = [];
  const normalized=plainDateText(line);
  if(historicalHeading.test(normalized) || historicalNarrative.test(normalized) || /\bnacimiento\b/.test(normalized)) return [];
  const unsafe=[];
  for(const [pattern,numeric] of [[longCalendarDate,false],[numericCalendarDate,true]]){
    for(const found of normalized.matchAll(pattern)){
      const date=interpretDate(found,numeric,config);
      if(!date.valid || !date.inSourceYear || !config.manual && !date.targetValid) unsafe.push([found.index,found.index+found[0].length]);
    }
  }
  for (const match of findMatches(line, rules)) {
    if(unsafe.some(([start,end])=>match.start<end && match.end>start)) continue;
    const hit = spans.filter(span => span.end > match.start && span.start < match.end);
    if (!hit.length) continue;
    let group = groups.at(-1);
    if (!group || group.end <= hit[0].start) {
      group = {start: hit[0].start, end: hit[0].start, boxes: [], matches: []};
      groups.push(group);
    }
    group.end = hit.at(-1).end;
    group.boxes.push(...hit.map(span => span.box));
    group.matches.push(match);
  }
  return groups.map(({start, end, boxes, matches}) => {
    let text = line.slice(start, end);
    for (const match of matches.reverse()) {
      text = text.slice(0, match.start - start) + match.repl + text.slice(match.end - start);
    }
    return {text, x0: Math.min(...boxes.map(b => b.x0)), y0: Math.min(...boxes.map(b => b.y0)),
      x1: Math.max(...boxes.map(b => b.x1)), y1: Math.max(...boxes.map(b => b.y1))};
  });
}

async function scannedReplacements(page, rules, mupdf, report,readOnly=false) {
  const scale = 2;
  if (!canRasterizePage(page, scale)) throw new Error('Página demasiado grande para el OCR.');
  const pixmap = page.toPixmap(mupdf.Matrix.scale(scale, scale), mupdf.ColorSpace.DeviceRGB, true);
  const canvas = document.createElement('canvas');
  try {
    canvas.width = pixmap.getWidth();
    canvas.height = pixmap.getHeight();
    canvas.getContext('2d').putImageData(new ImageData(
      new Uint8ClampedArray(pixmap.getPixels()), canvas.width, canvas.height), 0, 0);
  } finally {
    pixmap.destroy();
  }
  const bitmap = document.createElement('canvas');
  bitmap.width = canvas.width;
  bitmap.height = canvas.height;
  const ctx = bitmap.getContext('2d', {willReadFrequently: true});
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, bitmap.width, bitmap.height);
  ctx.drawImage(canvas, 0, 0);
  const {data}=await readLocalOCR(bitmap);
  const replacements = [];
  const lines = data.lines?.length ? data.lines : (data.words || []).map(word => ({words: [word]}));
  if(report)report.lines=lines;
  if(readOnly||/\b(?:ingreso|ultima\s+evolucion|nacimiento|antecedentes?)\b/.test(plainDateText(data.text||'')))return [];
  if(lines.some(line=>historicalHeading.test(plainDateText(line.words.map(w=>w.text).join(' '))))) return [];
  const config = dateConfig();
  for (const {text, x0, y0, x1, y1} of lines.flatMap(line => ocrLineChanges(line.words, rules, config))) {
    const box = [x0, y0, x1, y1].map(value => value / scale);
    const background = sampleRgb(ctx, x0, Math.max(0, y0 - 2), Math.max(1, x1 - x0), 1);
    replacements.push({
      box, text, background, direction: [1, 0], width: (x1 - x0) / scale,
      style: {origin: [box[0], box[3] - 0.5], size: Math.max(1, (box[3] - box[1]) * 1.1),
        family: 'Helvetica', bold: false, italic: false, color: [0, 0, 0]}
    });
  }
  return replacements;
}
