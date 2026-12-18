// Lectura geométrica de un grupo de rótulos y valores. Nunca se reconstruye la página como imagen.
const blockCache43=new WeakMap();
const blockCodes={
  DATE_FONT_REVIEW:['Cifra ausente en la fuente original','Se usó otra fuente o un subconjunto compatible de la página. Comprueba el aspecto de las cifras.'],
  DATE_REFLOW_REVIEW:['Fecha escrita ampliada','Comprueba los espacios de la fecha y la posición de la hora y el detalle en la misma línea.'],
  CLOCK_FORMAT_47:['Hora con cifras adicionales','Comprueba la hora y su separación en el original. Se conservó el PDF completo.'],
  RULE5_UNREADABLE:['Salida ilegible','No se pudo volver a abrir la copia.'],
  RULE5_REVERT:['Regla 5 · Copia descartada','No se pudo verificar la salida. Se conserva la entrada de este paso.'],
  DATE_SCOPE_REVIEW:['Campo sin confirmar','El texto coincide, pero no se confirmó una fecha completa en un campo editable. Se conservó el original.'],
  REPORT_REPAIR_REVIEW:['Ajuste sin verificar','Se conserva la copia previa. Compara la página con el original antes de continuar.'],
  REPORT_ADJUSTMENT:['Ajuste desde el informe','La fecha se volvió a leer y se comprobó en la copia de salida.'],
  RULE5_PENDING:['Regla 5 · Cambio pendiente','Comprueba la fecha original y la regla seleccionada.'],
  FIELD_LOST:['Campo sin confirmar','Comprueba la posición y el contenido del campo.'],
  CLOCK_DRIFT:['Hora distinta','La hora difiere de la original.'],
  DESTINATION_DRIFT:['Destino distinto','La fecha de salida difiere de la regla.'],
  PROTECTED_DRIFT:['Campo protegido distinto','Comprueba el ingreso, el nacimiento y las fechas de referencia.'],
  ADMISSION_AFTER_LAST:['Ingreso posterior a la última evolución','Se conservan las fechas. Comprueba el orden en el documento de origen.'],
  ADMISSION_CHANGE_CONFLICT:['Cambio incompatible con el ingreso','El cambio propuesto invertiría el orden. Se conserva el original.'],
  ADMISSION_UNCLEAR:['Fechas sin comparación segura','Hay una fecha incompleta, ambigua o varias referencias posibles.'],
  ADMISSION_PROTECTED:['Ingreso conservado','El campo de ingreso queda protegido, incluida su etiqueta.'],
  LAYOUT_REVIEW:['Alineación por comprobar','No se pudo verificar el espacio y la posición de los caracteres. Se conservó la distribución anterior.'],
  SIGNED_BLOCK:['Posible firma digital','Se detectaron indicios de firma. Se conserva el original sin validar la firma.'],
  PAGE_RASTER_LIMIT:['Página demasiado grande','Se conserva el original porque la página excede el límite de memoria para la verificación visual.'],
  OCR_HEADER_CHECK:['Encabezado en imagen','Comprueba las fechas y la distribución de la imagen. No se modificó el encabezado.']
};
const bounds43=g=>g.map(x=>glyphBox(x.quad)).reduce((a,b)=>[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[2],b[2]),Math.max(a[3],b[3])]);
const addIssue43=(notes,page,code)=>{if(!notes.some(n=>n.page===page&&n.code===code))notes.push({page,code});};
const wordsDate43=/^((?:lunes|martes|miercoles|jueves|viernes|sabado|domingo),?)?(\d{1,2})(de)?(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)(del?)?(\d{4})/;
function headerBlocks43(lines,page,order){
  let cache=blockCache43.get(lines);
  const key=page+'-'+order;
  if(cache?.key===key)return cache.rows;
  const result=[],bands=[];
  if(!lines.some(l=>/ingr|evolu|ultim|profes/i.test(plainDateText(l.text)))&&
     !/ingreso|ultimaevolucion/.test(plainDateText(lines.map(l=>l.text).join('')).replace(/\s/g,''))){
    blockCache43.set(lines,{key,rows:result});
    return result;
  }
  const ink=lines.filter(l=>l.direction[0]>.999&&Math.abs(l.direction[1])<.01).flatMap(l=>l.glyphs.filter(g=>g.char.trim()));
  for(const g of ink.slice().sort((a,b)=>a.origin[1]-b.origin[1])){
    let band=bands.at(-1);
    if(!band||g.origin[1]-band.y>Math.min(1.85,g.size*.245)){
      band={y:g.origin[1],g:[]};bands.push(band);
    }
    band.g.push(g);
  }
  for(const band of bands){
    const gl=band.g.sort((a,b)=>a.origin[0]-b.origin[0]);
    const compact=plainDateText(gl.map(g=>g.char).join('')).replace(/[‐‑‒–—−]/g,'-');
    if(compact.length!==gl.length)continue;
    const heading=compact.match(/^(?:(?:fechade|f\.?)?(ingreso)|(?:fechade(?:la)?)?(ultimaevolucion)|(?:profesional))(?:del)?[:：]?/);
    if(!heading)continue;
    const role=heading[1]?'admission':heading[2]?'last':'anchor';
    const k=heading[0].length, label=gl.slice(0,k), other=gl.slice(k);
    if(role==='anchor'){
      if(other.length&&other[0].origin[0]-bounds43(label)[2]>other[0].size*.4)
        result.push({role,y:band.y,x:other[0].origin[0],left:gl[0].origin[0]});
      continue;
    }
    const rest=compact.slice(k),words=rest.match(wordsDate43);
    const hit=words||rest.match(/^(?:\d{4}[-./]\d{1,2}[-./](?:\d\d(?=\d{1,2}:)|\d{1,2})|\d{1,2}[-./]\d{1,2}[-./]\d{4})/);
    const n=hit?.[0].length||0;
    const original=other.slice(0,n),first=original[0];
    let raw='',spaces=new Set();
    if(words){
      let pos=0;
      for(const s of words.slice(1).filter(Boolean)){
        if(pos){raw+=' ';spaces.add(pos);}
        raw+=original.slice(pos,pos+s.length).map(g=>g.char).join('');pos+=s.length;
      }
    }else raw=original.map(g=>g.char).join('');
    const token=raw?reviewRuleDate(raw,order):null;
    const time=n?rest.slice(n).match(/^(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?/)?.[0]||'':'';
    const clock=other.slice(n,n+time.length);
    const boundary=other[n+clock.length]?.origin[0]??Infinity;
    const clockExtra47=clock.length>0&&/^\d$/.test(other[n+clock.length]?.char||'')&&boundary-glyphBox(clock.at(-1).quad)[2]<clock[0].size*.1;
    if(!first&&!heading[0].endsWith(':')&&!/^\d/.test(rest))continue;
    const box=bounds43(first?original:label);
    const record={role,kind:role,page,label:role==='last'?'Última evolución':'Ingreso',raw,clock:time,pointSize:first?.size||0,
      iso:token?.iso||'',why:token?.why||(!token?'No se pudo leer una fecha completa.':''),glyphs:original,box,
      labelGlyphs:label,clockGlyphs:clock,spaces,left:gl[0].origin[0],x:first?.origin[0],y:first?.origin[1]??band.y,
      boundary,clockExtra47,guard:first?[...label,...original,...clock]:gl};
    if(first)record.preview=[record.left,box[1]-first.size*2.7,clock.length?bounds43(clock)[2]:box[2],box[3]+first.size*2.7];
    result.push(record);
  }
  for(const b of result.filter(v=>v.role==='last')){
    const near=result.filter(c=>c!==b&&Math.abs(c.y-b.y)<=Math.max(34,b.pointSize*5)&&Math.abs(c.left-b.left)<=8);
    const prior=near.filter(c=>c.role==='admission'&&c.y<b.y&&c.x!=null).sort((a,z)=>z.y-a.y)[0];
    const pro=near.find(c=>c.role==='anchor'&&c.y>b.y);
    const trusted=prior?.x??pro?.x;
    b.anchor=trusted!=null&&Math.abs(trusted-b.x)>.95?trusted:b.x;
    b.uncertain=!!(prior&&pro&&Math.abs(prior.x-pro.x)>Math.max(3,b.pointSize*.65));
    if(prior?.clockGlyphs.length){
      const ratio=(prior.clockGlyphs[0].origin[0]-prior.box[2])/prior.pointSize;
      if(ratio>=.22&&ratio<=.62)b.spaceRatio=ratio;
    }
  }
  blockCache43.set(lines,{key,rows:result});
  return result;
}
function mergeBlocks43(fields,lines,page,order){
  for(const b of headerBlocks43(lines,page,order)){
    if(b.role==='anchor')continue;
    const existing=fields.find(f=>f.glyphs.some(g=>b.glyphs.includes(g))||(!b.raw&&Math.abs(f.y-b.y)<4&&f.kind===b.kind));
    if(existing&&['birth','history'].includes(existing.kind))continue;
    if(!b.raw&&existing)continue;
    const data={kind:b.role,raw:b.raw,label:b.label,iso:b.iso,why:b.why,page,y:b.y,glyphs:b.glyphs,box:b.box,clock:b.clock,pointSize:b.pointSize,header:true,preview:b.preview};
    if(b.role==='last'&&b.raw&&!b.why){
      const planned=spacingPlan43(b,Infinity);
      data.spacing=planned?.unsafe?'manual':planned?.moves?.size?'adjust':'ok';
    }
    if(existing)Object.assign(existing,data);else fields.push(data);
  }
  return fields.sort((a,b)=>a.y-b.y||a.box[0]-b.box[0]);
}
function admissionChecks43(fields,config){
  const ins=fields.filter(f=>f.kind==='admission'),lasts=fields.filter(f=>f.kind==='last');
  const warnings=[],pairs=[];
  for(const a of ins){
    const onPage=lasts.filter(l=>l.page===a.page);
    const pool=onPage.length?onPage:lasts;
    let l;
    if(pool.length===1)l=pool[0];
    else if(pool.length>1)l=pool.find(t=>t.page===a.page&&t.y>a.y&&t.y-a.y<46&&!ins.some(i=>i!==a&&i.page===a.page&&i.y>a.y&&i.y<t.y));
    const next=f=>f?.candidate!==undefined?f.candidate:config&&f?.iso&&!f.why?(rvMatch(config,f).to||f.iso):f?.iso;
    let code='';
    if(!a.iso||a.why||pool.length&&(!l||l.why||!l.iso))code='ADMISSION_UNCLEAR';
    else if(l&&a.iso>l.iso)code='ADMISSION_AFTER_LAST';
    else if(l&&(!next(l)||a.iso>next(l)||next(a)&&next(a)>next(l)))code='ADMISSION_CHANGE_CONFLICT';
    if(code)warnings.push({code,page:a.page,lastPage:l?.page});
    pairs.push({a,l,code});
  }
  return {warnings,pairs};
}
function literalText43(lines,run){
  const gl=run.glyphs.filter(g=>g.char.trim());
  if(!gl.length)return;
  const a=gl[0],b=gl.at(-1);
  const line=lines.find(l=>l.glyphs.includes(a)&&l.glyphs.includes(b));
  if(!line)return;
  const lit=line.text.slice(a.offset,b.offset+b.char.length);
  if(lit&&lit.replace(/\s/g,'')===gl.map(g=>g.char).join(''))run.source=lit;
}

function joinedHeaders43(lines,num,runs,config){
  const order=config.order;
  for(const b of headerBlocks43(lines,num,order)){
    if(b.role!=='last'||b.why||!b.iso||!b.raw||!b.glyphs.length)continue;
    if(runs.some(r=>r.glyphs.some(g=>b.glyphs.includes(g))))continue;
    if(!reviewFields(lines,num,order).some(f=>f.header&&f.kind==='last'&&f.glyphs[0]===b.glyphs[0]))continue;
    if(mappedRows(lines,true).some(r=>historicalHeading.test(r.text.replaceAll('|',' '))&&r.map.find(Boolean)?.origin[1]<=b.y+1))continue;
    if(config.problem)continue;
    const rule=rvMatch(config,b);
    if(!rule.to||!rule.text||rule.why)continue;
    const width=b.box[2]-b.x;
    if(width>0)runs.push({glyphs:b.glyphs.slice(),source:b.raw,text:rule.text,width,advance:width,style:b.glyphs[0],direction:[1,0]});
  }
}
function protectBlocks43(lines,page,runs,notes,meta,correction) {
  const order=rvOrder(),blocks=headerBlocks43(lines,page,order);
  const fields=reviewFields(lines,page,order);
  const lock=new Set(),skip=new Set();
  const hits=(list,r)=>r.glyphs?.some(g=>list.has(g));
  for(const b of blocks){
    if(b.role==='anchor')continue;
    for(const g of b.role==='admission'?b.guard:[...b.labelGlyphs,...b.clockGlyphs])lock.add(g);
    if(b.role==='last'&&!b.raw)for(const g of b.guard)lock.add(g);
  }
  for(const f of fields){
    if(fixed5.has(f.kind)){
      for(const g of f.glyphs)lock.add(g);
    }
    if(f.kind!=='admission'&&f.kind!=='last')continue;
    const set=new Set(f.glyphs),affected=runs.filter(r=>hits(set,r));
    let candidate=f.iso;
    if(affected.length){
      const r=affected[0],to=reviewRuleDate(r.text,order);
      if(affected.length===1&&f.glyphs.every(g=>!g.char.trim()||r.glyphs.includes(g))&&to?.iso&&!to.why&&to.raw.trim()===r.text.trim())candidate=to.iso;
      else candidate='';
      if(f.kind==='last'&&(!candidate||f.why)){
        affected.forEach(r=>skip.add(r));addIssue43(notes,page,'ADMISSION_UNCLEAR');
      }
    }
    const source=blocks.find(b=>b.role==='last'&&b.glyphs.length&&b.glyphs[0]===f.glyphs[0]);
    if(affected.length&&source?.clockExtra47)addIssue43(notes,page,'CLOCK_FORMAT_47');
    const clockX=source?.clockGlyphs?.[0]?.origin[0];
    const linked=!!source&&Number.isFinite(clockX)&&clockX-source.box[2]<=Math.max(52,source.pointSize*6);
    const edited=!!source&&!!candidate&&affected.some(r=>!skip.has(r)&&!hits(lock,r));
    meta.push({page,kind:f.kind,iso:f.iso,why:f.why,y:f.y,candidate,clock:f.clock,clockX,linked,edited,
      protectedHit:f.kind==='admission'&&affected.length>0,
      // La alineación de otros encabezados solo corresponde a «Ajustar solo espacios».
      align:!!source&&(edited||!!correction?.onlySpacing)});
  }
  return runs.filter(r=>!skip.has(r)&&!hits(lock,r));
}
function spacingPlan43(b,limit,linked=false){
  const gl=b.glyphs,clock=b.clockGlyphs,s=b.pointSize;
  if(!gl.length||!s||b.why||!b.iso)return null;
  const left=bounds43(b.labelGlyphs)[2], column=b.anchor??b.x;
  if(!b.uncertain&&b.x-left>=.18*s&&b.x-left<=.41*s&&column<left)return null;
  if(b.uncertain||column<left+Math.max(2,s*.4)||Math.abs(column-b.x)>Math.max(26,s*4))return {unsafe:true};
  const moves=new Map();
  let dx=column-b.x;
  for(let i=0;i<gl.length;i++){
    const g=gl[i];
    if(Math.abs(g.origin[1]-b.y)>s*.24||Math.abs(g.size-s)>s*.22)return {unsafe:true};
    if(i>0){
      const gap=g.origin[0]-glyphBox(gl[i-1].quad)[2];
      if(gap>s*3.8||gap<-.55*s)return {unsafe:true};
      if(b.spaces.has(i)){
        if(gap<.14*s||gap>.69*s)dx+=s*.315-gap;
      }else if(gap>s*.21||gap<-.13*s)dx-=gap;
    }
    if(Math.abs(dx)>.07)moves.set(g,dx);
  }
  const prev=glyphBox(gl.at(-1).quad)[2]+dx;
  let right=prev;
  if(clock.length){
    const t=clock[0],gap=t.origin[0]-prev;
    if((!linked&&t.origin[0]-b.box[2]>Math.max(52,6*s))||Math.abs(t.origin[1]-b.y)>s*.22)return {unsafe:true};
    let shift=gap<.2*s||gap>.75*s?prev+s*(b.spaceRatio||.4)-t.origin[0]:0;
    for(let i=0;i<clock.length;i++){
      if(i){
        const sep=clock[i].origin[0]-glyphBox(clock[i-1].quad)[2];
        if(sep>s*1.75||sep<-.4*s)return {unsafe:true};
        if(sep>.22*s||sep<-.13*s)shift-=sep;
      }
      if(Math.abs(shift)>.07)moves.set(clock[i],shift);
    }
    right=glyphBox(clock.at(-1).quad)[2]+shift;
  }
  if(right>Math.min(b.boundary,limit)-s*.33)return {unsafe:true};
  return {moves};
}
function intendedBlock43(meta,page,b){
  return b.role==='last'&&meta.some(f=>f.page===page&&f.align&&Math.abs(b.y-f.y)<1.4);
}
function alignPage43(pg,lines,page,order,meta){
  const moved=new Map(),edits=[];
  const rows=headerBlocks43(lines,page,order);
  const edited=meta.filter(f=>f.edited&&f.page===page);
  for(const f of edited){
    if(!rows.some(b=>b.role==='last'&&Math.abs(b.y-f.y)<1.4&&b.iso===f.candidate&&b.clock===f.clock))throw Error('LAYOUT_REVIEW');
  }
  for(const b of rows){
    if(!intendedBlock43(meta,page,b))continue;
    const linked=edited.some(f=>f.linked&&f.clock===b.clock&&Math.abs(b.y-f.y)<1.4&&Math.abs(f.clockX-b.clockGlyphs[0]?.origin[0])<.15);
    const plan=spacingPlan43(b,pg.getBounds()[2],linked);
    if(plan?.unsafe)throw Error('LAYOUT_REVIEW');
    if(!plan?.moves?.size)continue;
    const changed=[];
    for(const [g,x] of plan.moves){
      const newQuad=g.quad.map((n,i)=>i%2?n:n+x);
      const copy={...g,origin:[g.origin[0]+x,g.origin[1]],quad:newQuad};
      moved.set(g,copy);changed.push(g,copy);
    }
    const tight=bounds43(changed);
    const box=[tight[0]-1,tight[1]-1,tight[2]+1,tight[3]+1];
    const preview=b.preview.slice();
    preview[2]=Math.max(preview[2],box[2]);
    edits.push({box,page,preview,layout:true,before:'Espaciado original',after:'Bloque alineado'});
  }
  if(!edits.length)return null;
  const expected=visibleGlyphs(lines).map(g=>moved.get(g)||g);
  restoreNeighborPositions(pg,expected);
  return {expected,edits};
}
async function alignFile43(bytes,targets,mupdf,notes,meta){
  const pauseIfNeeded = makePagePause();
  let before,doc,out,attempt=targets[0];
  const planned=new Map();
  try{
    doc=mupdf.Document.openDocument(bytes,'application/pdf');
    for(const n of targets){
      await pauseIfNeeded();
      attempt=n;
      const pg=doc.loadPage(n-1);
      try{
        const plan=alignPage43(pg,extractLines(pg,true),n,rvOrder(),meta);
        if(plan)planned.set(n,plan);
      }finally{pg.destroy();}
    }
    if(!planned.size)return null;
    const saved=doc.saveToBuffer('garbage=4,compress');
    let data;
    try{data=saved.asUint8Array().slice();}finally{saved.destroy();}
    before=mupdf.Document.openDocument(bytes,'application/pdf');
    out=mupdf.Document.openDocument(data,'application/pdf');
    if(before.countPages()!==out.countPages()||!sameDocumentStructure(before,out))throw Error('Estructura del documento');
    for(let i=1;i<=out.countPages();i++){
      await pauseIfNeeded();
      attempt=i;
      const pg=out.loadPage(i-1),prev=before.loadPage(i-1);
      try{
        if(pageStructure(prev)!==pageStructure(pg))throw Error('Estructura de la página');
        const plan=planned.get(i),lines=extractLines(pg,true),now=visibleGlyphs(lines);
        const expected=plan?.expected||visibleGlyphs(extractLines(prev,true));
        assertSameGlyphs([...expected],[...now]);
        for(const [a,b] of alignedGlyphs(expected,now))if(!sameGlyphColor(a.color,b.color)||a.fontName!==b.fontName||
          Math.abs(a.size-b.size)>.035||a.bold!==b.bold||a.italic!==b.italic)throw Error('Estilo');
        if(plan){
          const rows=headerBlocks43(lines,i,rvOrder()).filter(r=>intendedBlock43(meta,i,r));
          if(!rows.length||rows.some(r=>{const v=spacingPlan43(r,pg.getBounds()[2]);return v?.unsafe||v?.moves?.size;}))throw Error('Alineación');
        }
        if(!sameRasterOutsideAreas(prev,pg,plan?plan.edits.map(e=>e.box):[],mupdf))throw Error('Comprobación visual');
      }finally{pg.destroy();prev.destroy();}
    }
    return {data,edits:[...planned.values()].flatMap(p=>p.edits),count:out.countPages()};
  }catch(e){
    for(const n of new Set([attempt,...planned.keys()]))addIssue43(notes,n,'LAYOUT_REVIEW');
    return null;
  }finally{out?.destroy();doc?.destroy();before?.destroy();}
}
