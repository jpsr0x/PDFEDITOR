// La revisión trabaja con una instantánea de las reglas y el archivo del lote actual.
let evolutionReview = null;
let reviewConfigCache = null;
const rvPad = n=>String(n).padStart(2,'0');
const rvDate = iso=>iso ? iso.split('-').reverse().join('/') : '';
const rvText = s=>plainDateText(String(s)).replace(/\s+/g,' ').trim();
const rvHit = (a,b)=>!!(a&&b&&a[0]<b[2]&&b[0]<a[2]&&a[1]<b[3]&&b[1]<a[3]);
const rvOrder = ()=>byId('ruleBlock').value==='manual'?byId('reviewOrder').value:byId('slashOrder').value;
const rvHeading = f=>['main','last','session'].includes(f.kind);
const rvProtected = f=>fixed5.has(f.kind);
function settingsKey(calendar,pairs,legacy=false){
  const {manual,targetMonth,dateOrder,months,sourceYear,targetYear}=calendar;
  const flags=['matchCase','wholeWord','ocrEnabled','preserveOriginalDesign','alignHeader43'].map(id=>byId(id).checked);
  const values=[manual,targetMonth,dateOrder,months,...flags,pairs];
  if(!legacy)values.push(sourceYear,targetYear);
  if(!legacy&&!manual&&byId('reflowDates541')?.checked)values.push('reflowDates541');
  if(Fit54.mode()==='adaptive')values.push('adaptive54',Fit54.limit());
  return JSON.stringify(values);
}
function reviewConfig(pairs=getPairs()){
  const calendar=dateConfig();
  const {manual, months, sourceYear, targetYear, targetMonth:target, dateOrder:order, period}=calendar;
  const strict=byId('matchCase').checked;
  const key=settingsKey(calendar,pairs);
  if(reviewConfigCache?.key===key)return reviewConfigCache;
  const name=monthNames[target-1]+' de '+targetYear;
  const config={...calendar,key,name,order,strict,rules:new Map(),summary:'',problem:calendar.yearError};
  if(config.problem)return config;
  const toMonths=new Set();
  let dated=0,skipped=0,otherYear=0;
  function register(iso,r){
    if(!config.rules.has(iso))config.rules.set(iso,[]);
    config.rules.get(iso).push(r);
  }
  if(!manual){
    for(const pair of pairs){
      if(!sourceDate(config,pair.find)||!/^\d{4}-\d\d-\d\d$/.test(pair.find))continue;
      register(pair.find,{to:pair.repl});
    }
    if(!months.length)config.problem='Selecciona al menos un mes de origen.';
    else config.summary=months.map(n=>monthNames[n-1]).join(', ')+' de '+sourceYear+' → '+name+' · '+(order==='mdy'?'mes/día/año':'día/mes/año');
    const maxDay=daysInMonth(targetYear,target);
    if(samePeriod(config))config.problem='El mes y año de destino coinciden con un período de origen. Cambia el destino o desmarca ese mes.';
    else if(months.some(m=>daysInMonth(sourceYear,m)>maxDay))
      config.summary+=' · Los días posteriores al '+maxDay+' se conservan para revisión.';
  }else{
    for(const {find,repl} of pairs){
      const a=reviewRuleDate(find,order),b=reviewRuleDate(repl,order);
      if(!a)continue;
      if(a.iso&&!sourceDate(config,a.iso)){otherYear++;continue;}
      if(!b){
        if(a.iso)register(a.iso,{from:a.raw,invalid:true});
        continue;
      }
      dated++;
      if(!a.iso||a.why){skipped++;continue;}

      if(b.iso&&!b.why)toMonths.add(b.iso.slice(0,7));
      const split=(text,raw)=>text.indexOf(raw)===-1?null:[text.slice(0,text.indexOf(raw)).trim(),text.slice(text.indexOf(raw)+raw.length).trim()];
      const left=split(find,a.raw),right=split(repl,b.raw);
      const prefix=rvText(left?.[0]||'').replace(/[: ]+$/,'');
      const safe=left&&right&&left[0]===right[0]&&!left[1]&&!right[1]&&
        (!prefix||/^(?:evolucion|ultima evolucion|fecha|fecha de la nota|sesion|nutricion|psicologia|seguimiento de psicologia|evolucion de psicologia)$/.test(prefix));
      const invalid=!safe||!b.iso||!!b.why||b.iso.slice(0,7)!==period||a.iso===b.iso;
      if(invalid)skipped++;
      register(a.iso,{to:b.iso,text:b.raw,from:a.raw,prefix,invalid});
    }
    if(!dated&&otherYear)config.periodError='Las fechas de origen de la lista no corresponden a '+sourceYear+'.';
    else if(toMonths.size&&!toMonths.has(period))config.periodError='El mes o el año no coinciden con las fechas de destino. Revisa los valores en Reemplazos.';
    if(config.periodError)config.problem=config.periodError;
    else if(!dated)config.problem='Añade un par de fechas en Reemplazos o elige un bloque mensual.';
    else{
      const mapped=Array.from(config.rules.keys()).sort();
      const span=mapped.length?rvDate(mapped[0])+(mapped.length>1?' a '+rvDate(mapped.at(-1)):'')+' → ':'';
      config.summary='Lista manual · '+rvNum(dated,'par con fecha','pares con fecha')+' · '+span+name+(skipped?' · '+skipped+' sin selección automática':'')+
        (otherYear?' · '+otherYear+' de otro año de origen':'');
    }
  }
  reviewConfigCache=config;
  return config;
}
function rvWritePreset(field,to,order){
  const [year,mm,dd]=to.split('-');
  const original=field.raw.trim();
  if(/^\d{4}\s+\d\d?\s+\d\d?$/.test(original))return year+' '+mm+' '+dd;
  if(/^\d{4}\s+[a-záéíóú]+\s+\d\d?$/i.test(original))return year+' '+monthNames[Number(mm)-1]+' '+dd;
  if(/^[a-záéíóú]+\s+\d\d?[, ]+(?:de +)?\d{4}$/i.test(original))return monthNames[Number(mm)-1].replace(/^./,c=>c.toUpperCase())+' '+dd+' de '+year;
  const shortMonth=original.match(/^\d\d?([-/.])[a-z]{3,4}\1\d{4}$/i);
  if(shortMonth)return [dd,monthNames[Number(mm)-1].slice(0,3),year].join(shortMonth[1]);
  const compact=rvText(field.raw).replace(/[‐‑‒–—−]/g,'-').replace(/\s/g,'');
  if(/^[a-z]/.test(compact)||/[a-z]{3,}/.test(compact)){
    const dayName=spanishDays[new Date(to+'T00:00:00Z').getUTCDay()];
    const dow=spanishDays.some(w=>compact.startsWith(rvText(w)))?dayName+', ':'';
    const d=compact.match(/\d+/)?.[0].length===1?String(Number(dd)):dd;
    const str=dow+d+' de '+monthNames[Number(mm)-1].replace(/^./,c=>c.toUpperCase())+
      (/del\d{4}$/.test(compact)?' del ':' de ')+year;
    return field.raw.toUpperCase()===field.raw?str.toUpperCase():str;
  }
  const sep=compact.match(/[-./]/)?.[0]||' ';
  if(/^\d{4}[-./]/.test(compact))return [year,mm,dd].join(sep);
  return (order==='mdy'&&sep==='/'?[mm,dd,year]:[dd,mm,year]).join(sep);
}
function rvMatch(config,field,iso=field.iso,repair=false){
  if(!sourceDate(config,iso)||field.why||repair)return {why:'Fecha de origen incompleta, dudosa o de otro año.'};
  const rules=config.rules.get(iso)||[];
  const norm=s=>config.strict?String(s).trim():rvText(s);
  let possible=rules;
  if(config.manual){
    possible=rules.filter(r=>(!r.prefix||rvText(field.label)===r.prefix)&&
      norm(r.from)===norm(repair?iso:field.raw));
  }
  if(!config.manual&&config.months.includes(Number(iso.slice(5,7)))&&Number(iso.slice(8))>daysInMonth(config.targetYear,config.targetMonth))
    return {why:'Este día no existe en '+config.name+'. Se conserva la fecha original.'};
  if(!possible.length)return {why:'No hay un par aplicable en Reemplazos.'};
  if(possible.some(r=>r.invalid)||new Set(possible.map(r=>r.to+'|'+(r.text||''))).size>1)
    return {why:'Regla dudosa, no válida o con destinos distintos.'};
  const rule=possible[0];
  const text=rule.text||(repair?rule.to:rvWritePreset(field,rule.to,config.order));
  const check=reviewRuleDate(text,config.order);
  if(!check||check.why||check.iso!==rule.to||!rule.to.startsWith(config.period+'-'))
    return {why:'No se pudo validar el destino de esta regla.'};
  return {to:rule.to,text};
}
function protectReviewFields(lines,page,replacements,scanNotes){
  if(!replacements.length)return replacements;
  const protectedGlyphs=new Set();
  for(const f of reviewFields(lines,page,rvOrder())){
    if(f.kind==='birth'||f.kind==='history')
      for(const g of f.glyphs)protectedGlyphs.add(g);
  }
  if(!protectedGlyphs.size)return replacements;
  return replacements.filter(run=>!run.glyphs.some(g=>protectedGlyphs.has(g)));
}
function reviewEditLabel(run){
  if(run.dateLabel541)return run.dateLabel541;
  const info={};
  for(const [key,text] of [['before',run.source],['after',run.text]]){
    if(!text||text.length>130||!/\d/.test(text))continue;
    const date=reviewRuleDate(text,rvOrder());
    if(date?.raw)info[key]=date.raw;
  }
  return info;
}
function reviewReplacements(lines,page,review){
  const fields=reviewFields(lines,page,review.config.order);
  const taken=new Set();
  const replacements=[];
  for(const t of review.items.filter(v=>v.page===page)){
    const found=fields.filter(f=>f.kind===t.kind&&f.raw===t.raw&&f.iso===t.iso&&f.box.every((v,i)=>Math.abs(t.box[i]-v)<.25));
    if(found.length!==1||rvProtected(found[0]))throw Error('No se encontró un campo único en la posición revisada.');
    const f=found[0],glyphs=f.glyphs.filter(g=>g.char.trim());
    if(!glyphs.length||glyphs.some(g=>taken.has(g))||fields.some(u=>u!==f&&rvProtected(u)&&rvHit(u.box,f.box)))
      throw Error('Fecha duplicada o protegida.');
    const checked=rvMatch(review.config,f,t.sourceISO,t.repair);
    if(checked.why||checked.text!==t.proposal||checked.to!==t.to)throw Error('La regla ha cambiado.');
    if(t.repair||!f.iso||!active5.has(f.kind)||f.why)throw Error('Fecha incompleta o no editable.');
    const first=glyphs[0],width=glyphBox(glyphs.at(-1).quad)[2]-first.origin[0];
    if(!(width>0)||glyphs.some(g=>Math.abs(g.origin[1]-first.origin[1])>1.3))throw Error('La fecha requiere revisión visual.');
    glyphs.forEach(g=>taken.add(g));
    replacements.push({glyphs,source:f.raw,text:t.proposal,width,advance:width,style:first,direction:[1,0]});
  }
  return replacements;
}
async function reviewHash(bytes){
  const b=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,'0')).join('');
}
// Las etiquetas de presentación se mantienen separadas de las reglas de lectura.
function rvFieldTitle(field){
  switch(field.kind){
    case 'main': return ['Fecha','Fecha y hora','Registro'].includes(field.label)?field.label:'Fecha principal';
    case 'admission':return 'Ingreso';
    case 'last': return field.header?'Última evolución':'Fecha del encabezado';
    case 'session': return 'Fecha de referencia';
    case 'note': return 'Fecha del detalle';
    case 'history': return 'Registro anterior';
    case 'visit': return 'Referencia en el texto';
    case 'context': return field.label==='Valoración'?'Fecha de referencia':field.label;
    case 'birth': return 'Campo protegido';
    default: return 'Fecha por verificar';
  }
}
function rvClassify(record,config,fields,unsafePages,signed){
  const old=record.result, rows=record.rows;
  const check43=admissionChecks43(fields,config);
  const docs=fields.filter(f=>f.kind!=='birth'&&f.kind!=='admission');
  for(const {a,l,code} of check43.pairs){
    const tags=['admissions'];
    if(code)tags.push('doubt');
    const reason=code?blockCodes[code][0]+'. '+blockCodes[code][1]:l?'Orden correcto. Se conserva el ingreso.':'Sin última evolución identificada. Se conserva el ingreso.';
    rows.push({page:a.page,kind:a.kind,code,lastPage:l?.page,box:a.box,preview:a.preview,raw:a.raw,label:a.ocr?'Ingreso · OCR':'Ingreso',iso:a.iso,tags,why:reason,
      detail:l?'Última evolución · '+(l.raw||'Sin fecha')+' · pág. '+l.page:'Sin referencia'});
  }
  const inside=f=>!!f?.iso&&f.iso.startsWith(config.period+'-');
  const unsafeAll=signed||record.readIssue||old?.error||old?.verification?.status==='failed';
  const already=f=>old?.edits?.some(e=>!e.layout&&e.page===f.page&&rvHit(e.box,f.box));
  const pending=new Set(),linkedFields=[];
  let anchor=null,history=false;
  for(let n=0;n<docs.length;n++){
    const f=docs[n],{page,kind,raw,iso,box}=f,label=rvFieldTitle(f);
    const row={page,kind,label,raw,iso,box,preview:f.preview,tags:[],why:f.why||'',detail:'',sourceISO:iso};
    const add=k=>{if(!row.tags.includes(k))row.tags.push(k)};
    const warn=msg=>{if(msg&&!row.why.includes(msg))row.why+=(row.why?' · ':'')+msg;add('doubt')};
    if(f.ocr)warn('Lectura OCR. Comprueba el dato en la imagen.');
    if(f.header&&kind==='last'){
      add('admissions');
      if(f.spacing&&f.spacing!=='ok'){
        add('layout');
        row.detail=f.spacing==='adjust'?'Espaciado por ajustar':'Alineación por verificar';
        if(f.spacing==='manual')warn('Revisa la posición y el espacio disponible.');
      }
    }
    if(kind==='history'){
      history=true;add('history');
      row.why='Este apartado está identificado como histórico. Se conserva la fecha y se excluye de la selección automática.';
      if(f.pointSize>0)row.label+=' · '+f.pointSize.toFixed(1).replace('.',',')+' pt';
      if(iso && !inside(f) && (config.manual ? config.rules.has(iso) : sourceDate(config,iso)&&config.months.includes(Number(iso.slice(5,7))))){
        add('protectedDates');
        const nearby=docs.filter(a=>rvHeading(a)&&a.page===page&&a.y<f.y&&a.iso&&!a.why&&a.clock&&a.clock===f.clock&&a.iso.slice(-2)===iso.slice(-2));
        if(nearby.length && nearby.every(a=>a.iso===nearby[0].iso)){
          const ref=nearby.at(-1);
          // La hora sigue vinculando los registros, pero no forma parte de la lista.
          row.detail='Encabezado · '+ref.iso;
          if(iso!==ref.iso)row.why='El día y la hora coinciden, pero el mes o año es distinto. '+row.why;
        }else row.detail='Mes de origen · sin sustitución';
      }
    }
    else if(kind==='visit'||kind==='context'){
      add('refs');row.why=row.why||'Referencia de contexto. No se sustituye.';
    }else if(kind==='unclear'){warn('Campo o fecha sin identificar con certeza.');}
    else {
      if(iso&&!inside(f))add('outside');
      if(kind==='last'){
        add('medical');
        const detail=[];
        for(let j=n+1;j<docs.length&&docs[j].kind!=='last';j++){
          const d=docs[j];
          if(d.kind==='main'&&/^(?:evolucion|evolucion del)$/.test(rvText(d.label)))detail.push(d);
        }
        const latest=detail.filter(d=>d.iso&&!d.why).sort((a,b)=>b.iso.localeCompare(a.iso))[0];
        if(latest)row.detail=(row.detail?row.detail+' · ':'')+'Último detalle · pág. '+latest.page+' · '+rvDate(latest.iso);
        if(!latest||latest.iso!==iso||detail.some(d=>d.why)){
          warn(latest?'Comprueba el encabezado y el detalle.':'No se identificó una evolución de detalle válida para contrastar con el encabezado.');
          if(latest)pending.add(latest.box);
        }else linkedFields.push([f.box,latest.box]);
      }
      let repair=false;
      if(kind==='note'){
        add('notes');
        if(anchor)row.detail=rvFieldTitle(anchor)+' · pág. '+anchor.page+' · '+(rvDate(anchor.iso)||anchor.raw);
        const truncated=raw.replace(/\s+/g,'').match(/^\d{3}-(\d\d)-(\d\d)$/);
        if(history){add('history');warn('El detalle pertenece a un registro anterior.');}
        else if(!anchor||!anchor.iso||anchor.why||page-anchor.page>1)warn('No se encontró una fecha de referencia inequívoca.');
        else if(truncated)warn('El año está incompleto. Comprueba el original.');
        if(!repair&&anchor&&iso&&anchor.iso!==iso){
          warn('La fecha del detalle difiere de la referencia.');
          if(!history&&page===anchor.page)pending.add(anchor.box);
        }
        if(!repair&&anchor&&iso&&iso===anchor.iso&&!history)linkedFields.push([anchor.box,f.box]);
        if(!repair&&anchor&&iso===anchor.iso&&!inside(f)){
          const linked=rows.find(r=>r.box===anchor.box);
          if(!linked?.to||linked.to!==rvMatch(config,f).to)warn('La referencia no tiene el mismo cambio previsto.');
        }
      }
      if(rvHeading(f)){anchor=f;history=false;}
      if(!repair&&(f.why||!iso))warn(f.why||'Fecha incompleta.');
      const eligible=repair||!!iso&&(!inside(f)||(config.manual&&config.rules.has(iso)&&!already(f)));
      if(eligible&&!row.tags.includes('doubt')){
        const rule=rvMatch(config,f,row.sourceISO,repair);
        if(rule.why)warn(rule.why);
        else if(unsafeAll||unsafePages.has(page))warn('Página, firma o documento pendiente de revisión.');
        else if(already(f))warn('La zona ya recibió un cambio. Comprueba la copia.');
        else if(f.styleIssue)warn('La fecha combina fuentes, tamaños o colores. Verifica su aspecto.');
        else if(!box||!f.editable)warn('No se pudo aislar la fecha con seguridad.');
        else{
          add('suggest');row.to=rule.to;row.proposal=rule.text;
          row.why=repair?'Año incompleto. La referencia coincide con la regla.':'Coincidencia con la regla activa.';
        }
      }
      if(!row.tags.includes('doubt')&&!row.proposal&&inside(f))add('ok');
      if(!row.why)row.why='Fecha dentro del período de destino.';
    }
    rows.push(row);
  }
  if(check43.warnings.length)for(const row of rows)if(row.proposal){
    row.tags=row.tags.filter(k=>k!=='suggest');if(!row.tags.includes('doubt'))row.tags.push('doubt');
    delete row.proposal;delete row.to;row.why='Comprueba primero el ingreso y la última evolución de este PDF.';
  }
  const byBox=new Map(rows.filter(r=>r.box).map(r=>[r.box,r]));
  const links=[];
  for(const [a,b] of linkedFields){
    const r=byBox.get(a),s=byBox.get(b);
    if(!r||!s||!r.to&&!s.to)continue;
    if(r.to!==s.to){pending.add(a);pending.add(b);}
    else links.push([r,s]);
  }
  for(const r of rows)if(pending.has(r.box)&&r.proposal){
    r.tags=r.tags.filter(k=>k!=='suggest').concat('doubt');delete r.proposal;
    r.why='Revisa la discrepancia con el registro relacionado antes de cambiar la fecha.';
  }
  // Las etiquetas pueden estar en flujos distintos. Evitar sugerencias duplicadas en un área.
  const candidates=rows.filter(r=>r.proposal);
  for(const r of candidates)if(candidates.some(o=>o!==r&&o.page===r.page&&rvHit(o.box,r.box))){
    r.tags=r.tags.filter(k=>k!=='suggest').concat('doubt');delete r.proposal;r.why='Se superponen dos fechas. Revisión individual.';
  }
  if(!docs.some(f=>rvHeading(f)||f.kind==='note'))rows.push({page:1,label:'Sin fecha principal',tags:['issues'],why:'No se identificó una fecha en el encabezado ni en el detalle. Comprueba el PDF.'});
  for(const e of old?.edits||[]){
    if(e.layout){rows.push({page:e.page,box:e.box,preview:e.preview,label:'Alineación',raw:e.before,detail:e.after,tags:['changes'],why:'Fecha y hora conservadas.'});continue;}
    const current=rows.find(r=>r.page===e.page&&rvHit(r.box,e.box)&&r.kind);
    rows.push({page:e.page,box:e.box,label:current?.label||'Cambio aplicado',raw:e.before||'Ver original',detail:e.after||current?.raw||'Ver copia',tags:['changes'],why:'Compara el original y la salida.'});
  }
  for(const [n,r] of rows.entries())r.id=record.number+'-'+n;
  for(const [a,b] of links)if(a.proposal&&b.proposal){
    (a.linked??=[]).push(b.id);(b.linked??=[]).push(a.id);
  }
}
function reviewFallback(record,reason,page=null){
  const row={id:record.number+'-error',page,label:'Revisión pendiente',tags:['issues'],why:reason};
  record.rows.push(row);
}
async function reviewRecord(entry,number,result,config,mupdf){
  const record={entry,number,code:'A'+String(number).padStart(4,'0'),result,rows:[],count:0};
  const fields=[],unsafePages=new Set();
  let doc;
  try{
    const file=result?.blob||await entry.read();
    record.file=file;
    const bytes=await file.arrayBuffer();
    const signed=/\/ByteRange\s*\[|\/(?:FT|Type)\s*\/Sig\b/.test(new TextDecoder('latin1').decode(bytes));
    doc=mupdf.Document.openDocument(bytes,'application/pdf');
    if(!doc.isPDF()||doc.needsPassword())throw Error('PDF protegido.');
    record.count=doc.countPages();
    if(!record.count)throw Error('PDF vacío.');
    if(signed)reviewFallback(record,'Posible firma digital. Solo consulta, sin validación criptográfica.',1);
    if(result?.error||result?.verification?.status==='failed')
      reviewFallback(record,'La salida no se pudo verificar. Se muestra el original disponible.',result?.page||1);
    for(const note of result?.verification?.pages||[]){
      if(/OCR|SCAN|MIXED_IMAGE|NARROW_DATE/.test(note.code)){
        unsafePages.add(note.page);
        reviewFallback(record,reportReasons.get(note.code)?.[0]||'Revisión visual necesaria.',note.page);
      }
    }
    for(let p=1;p<=record.count;p++){
      let page;
      try{
        page=doc.loadPage(p-1);
        const [l,t,r,b]=page.getBounds();
        let mixed=false;
        const lines=extractLines(page,true,(rect,matrix,image)=>{
          if((Math.min(r,rect[2])-Math.max(l,rect[0]))*(Math.min(b,rect[3])-Math.max(t,rect[1]))>=(r-l)*(b-t)*.25)mixed=true;
          image.destroy();
        });
        const noText=!visibleGlyphs(lines).length;
        if((mixed||noText)&&!unsafePages.has(p)){
          unsafePages.add(p);
          reviewFallback(record,noText?'Sin texto legible. Comprueba la imagen o usa el OCR en Reemplazos.':'Imagen grande. Comprueba la página visualmente.',p);
        }
        if(noText&&byId('ocrEnabled').checked){
          try{
            const parsed={};
            await scannedReplacements(page,[],mupdf,parsed,true);
            for(const f of ocrFields43(parsed.lines||[],p,config.order))fields.push(f);
          }catch{reviewFallback(record,'No se pudo completar el OCR local. Comprueba la página.',p);}
        }
        for(const f of reviewFields(lines,p,config.order)){
          if(f.kind==='birth'){
            if(result?.edits?.some(e=>e.page===p&&rvHit(e.box,f.box))){
              unsafePages.add(p);
              reviewFallback(record,'Hay un cambio cerca de un campo protegido. Comprueba el original antes de exportar.',p);
            }
            continue;
          }
          const {glyphs,...data}=f;
          data.editable=glyphs.length>0&&glyphs.every(g=>Math.abs(g.origin[1]-glyphs[0].origin[1])<1.3);
          if((byId('preserveOriginalDesign')?.checked??true)&&!mixedNumber47({glyphs})&&!runTypographyIsUniform({glyphs:glyphs.filter(g=>g.char.trim())})){
            data.editable=false;
            data.styleIssue=true;
          }
          fields.push(data);
        }
      }catch{unsafePages.add(p);reviewFallback(record,'No se pudo interpretar esta página.',p);}
      finally{page?.destroy();}
      if(p%25===0)await yieldToPage();
    }
    rvClassify(record,config,fields,unsafePages,signed);
    if(record.rows.some(r=>r.proposal)){
      try{record.digest=await reviewHash(bytes);}
      catch{
        for(const r of record.rows)if(r.proposal){
          delete r.proposal;r.tags=r.tags.filter(t=>t!=='suggest').concat('doubt');
          r.why='No se pudo comprobar la identidad del PDF en este navegador.';
        }
      }
    }
  }catch(err){
    record.readIssue=true;record.rows=[];
    reviewFallback(record,'No se pudo revisar el PDF. Comprueba el archivo y su contraseña.');
  }finally{doc?.destroy();}
  return record;
}
async function startEvolutionReview(){
  if(busy)return;
  const config=reviewConfig();
  const entries=entriesNow().filter(e=>!e.directory&&isPdf(e.path));
  if(config.problem||!entries.length)return;
  setBusy(true);
  const status=byId('reviewStatus'),progress=byId('progress');
  status.textContent='Preparando revisión…';progress.hidden=false;progress.value=0;
  try{
    const {default:mupdf}=await (mupdfModule??=loadLocalMuPDF());
    const records=[];
    for(const [i,e] of entries.entries()){
      if(i%4===0||i===entries.length-1){
        status.textContent='Revisando PDF '+(i+1)+' de '+entries.length+'…';
        await yieldToPage();
      }
      records.push(await reviewRecord(e,i+1,output?.results.get(e.path),config,mupdf));
      progress.value=100*(i+1)/entries.length;
    }
    evolutionReview={config,records,job:output,tab:null,selected:new Set(),query:'',offset:0};
    showEvolutionReview();
  }catch{
    status.textContent='No se pudo iniciar la revisión local. Abre de nuevo el HTML.';
  }finally{
    progress.hidden=true;setBusy(false);
  }
}
function rvOriginalResult(rec){
  if(rec.readIssue||!rec.file)return {error:'No se pudo revisar este archivo',readFailed:!rec.file,matches:0,blob:rec.file||null,code:'FILE_READ_ERROR'};
  const pages=Array.from(new Set(rec.rows.filter(r=>r.proposal||r.tags.includes('doubt')||r.tags.includes('issues')).map(r=>r.page)),
    page=>({page,code:'EVOLUTION_DETAIL_CHECK'}));
  for(const row of rec.rows)if(row.code&&blockCodes[row.code]){addIssue43(pages,row.page,row.code);if(row.lastPage)addIssue43(pages,row.lastPage,row.code);}
  for (const p of new Set(rec.rows.filter(r=>r.tags.includes('protectedDates')).map(r=>r.page))) pages.push({page:p,code:'HISTORICAL_DATE_REVIEW'});
  return {name:rec.entry.path,originalFile:rec.file,blob:rec.file,matches:0,edits:[],notSelected:!rec.reportPages?.size,
    verification:{status:pages.length?'review':'unchanged',pageCount:rec.count,checkedPages:0,attempted:0,pages,
      typography:{originalFont:0,substituteFont:0,clearance:0,narrow:0},evolutionDates:rec.rows.filter(r=>r.kind&&!rvProtected(r)).length}};
}
function rvCreateJob(state){
  return {entries:entriesNow(),results:new Map(state.records.map(rec=>[rec.entry.path,rvOriginalResult(rec)])),
    reportId:crypto.getRandomValues(new Uint32Array(1))[0].toString(16).padStart(8,'0').toUpperCase(),
    total:state.records.length,zipStatus:'not_generated',zipIssue:null};
}
async function reviewOneSelection(rec,items,config,mupdf){
  const bytes=await rec.file.arrayBuffer();
  if(await reviewHash(bytes)!==rec.digest)throw Error('El archivo ha cambiado. Repite la revisión.');
  const next=await processFile({name:rec.entry.path,file:new Blob([bytes],{type:'application/pdf'})},[],false,false,false,
    {pages:new Set(items.map(r=>r.page)),review:{config,items}});
  const v=next.verification;
  const initial={pages:[]};
  if(v.pages.some(n=>n.code==='INVALID_CALENDAR_DATE'))await auditTargetDates(bytes,initial,mupdf);
  const previousInvalid=n=>n.code==='INVALID_CALENDAR_DATE'&&initial.pages.some(t=>t.page===n.page&&t.code===n.code);
  if(next.matches!==items.length||v.status==='failed'||v.checkedPages!==rec.count||v.pageCount!==rec.count||
     v.pages.some(n=>!previousInvalid(n)&&!n.code.startsWith('EVOLUTION_')&&!['ADMISSION_PROTECTED','LAYOUT_REVIEW'].includes(n.code))){
    throw Error('La copia no superó la comprobación de texto, posición o imagen.');
  }
  if(rec.result)await combineCorrections(rec.result,next);
  const checked=await reviewRecord(rec.entry,rec.number,next,config,mupdf);
  if(checked.readIssue||items.some(t=>!checked.rows.some(r=>r.kind===t.kind&&r.page===t.page&&r.iso===t.to&&rvHit(t.box,r.box))))
    throw Error('No se pudo confirmar el destino en todas las posiciones.');
  for(const row of checked.rows){
    if(row.tags.includes('protectedDates')){
      if(!v.pages.some(n=>n.page===row.page&&n.code==='HISTORICAL_DATE_REVIEW'))v.pages.push({page:row.page,code:'HISTORICAL_DATE_REVIEW'});
      v.status='review';
    }
    if(!row.tags.some(t=>['doubt','issues','suggest'].includes(t)))continue;
    if(!v.pages.some(n=>n.page===row.page&&n.code==='EVOLUTION_DETAIL_CHECK'))
      v.pages.push({page:row.page,code:'EVOLUTION_DETAIL_CHECK'});
    v.status='review';
  }
  return checked;
}
async function applyEvolutionSelection(){
  const state=evolutionReview;
  if(busy||!state||state.job!==output||state.config.key!==reviewConfig().key||!state.selected.size)return;
  const groups=state.records.map(rec=>({rec,items:rec.rows.filter(r=>r.proposal&&state.selected.has(r.id))})).filter(g=>g.items.length);
  if(!groups.length)return;
  if(groups.some(g=>g.items.some(t=>t.linked?.some(id=>!state.selected.has(id))))){
    byId('rvNotice').textContent='Una fecha seleccionada coincide con otra del mismo registro que quedó sin marcar. Revisa la selección para mantenerlas juntas.';
    return;
  }
  clearPreparedZip();
  const job=output||rvCreateJob(state),status=byId('rvNotice');
  let applied=0,failed=0;
  setBusy(true);
  try{
    const {default:mupdf}=await (mupdfModule??=loadLocalMuPDF());
    for(const [index,{rec,items}] of groups.entries()){
      status.textContent='Aplicando y comprobando '+rec.code+' · '+(index+1)+' de '+groups.length+' PDF…';
      await yieldToPage();
      try{
        const checked=await reviewOneSelection(rec,items,state.config,mupdf);
        if(state.fromReport){
          reconcile45(checked,items);
          restrict45(checked,new Set(),new Set());
        }
        state.records[rec.number-1]=checked;
        job.results.set(rec.entry.path,checked.result);
        applied+=items.length;
      }catch(e){
        failed++;
        for(const r of items){
          r.tags=r.tags.filter(t=>t!=='suggest').concat('issues','doubt');
          r.why='No se pudo verificar la corrección. Se conservó la versión anterior.';
          delete r.proposal;
        }
        const prev=job.results.get(rec.entry.path);
        if(prev?.verification&&prev.verification.status!=='failed'){
          prev.verification.status='review';
          prev.verification.pages.push({page:items[0].page,code:'EVOLUTION_DETAIL_CHECK'});
        }
      }
    }
    job.zipStatus='not_generated';job.zipIssue=null;
    if(state.fromReport){
      for(const record of state.records)restrict45(record,new Set(),new Set());
      showMessage(byId('readReportStatus45'),applied+' ajustes verificados. Revisa el informe actualizado antes de exportar.'+(failed?' Se conservó la copia previa en '+failed+' PDF.':''),!!failed);
    }
    output=state.job=job;
    state.selected.clear();state.query='';state.offset=0;
    state.tab=failed?'issues':'changes';
    byId('rvQuery').value='';
    byId('resultList').hidden=false;
    refreshResults(job);
    byId('runStatus').textContent=resultSummary(job);
    status.textContent=state.notice=rvNum(applied,'cambio nuevo verificado','cambios nuevos verificados')+(failed?' · '+failed+' PDF sin verificar en esta selección.':'.')+' El ZIP completo incluye también los archivos sin cambios.';
    renderEvolutionReview();
  }catch{status.textContent='No se pudo finalizar la revisión. Comprueba los resultados antes de exportar.';}
  finally{setBusy(false);}
}
