const spanishDays=['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'];
const plainDateText=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const spacedWord=s=>[...plainDateText(s)].join(' *');
const longCalendarDate=new RegExp('(?<![a-z0-9])(?:('+spanishDays.map(spacedWord).join('|')+') *,? *)?(\\d{1,2}) *(?:d *e *)?('+monthNames.map(spacedWord).join('|')+') *(?:(?:d *e(?: *l)? *)?(\\d{4}))?(?![a-z0-9])','g');
const numericCalendarDate=/(?<![\da-z])(?:(\d{3,4})\s*([-/.])\s*(\d{1,2})\s*\2\s*(\d{1,3})|(\d{1,2})\s*([./-]| +)\s*(\d{1,2})\s*\6\s*(\d{3,4}))(?!\d)/g;
const historicalHeading=/\b(?:evolucion|sesion|consulta|valoracion|atencion|registro)[^|:]{0,35}\bhistoric[oa]s?\b/;
const historicalNarrative=/\b(?:antecedentes?|previ[oa]s?|anterior(?:es)?|realizaron cirugia|desde la visita|en aquel|historic[oa]s?)\b/;
// A specialty heading and its timestamp can be separate columns above the history.
// Only allow a single dated heading, never a free-text line or a historical entry.
const specialtyHeader=/^(?:nutricion|(?:(?:seguimiento|evolucion) +de +)?psicologia)[ :|\t]+(?:\d{4} *- *\d{1,2} *- *\d{1,2}|\d{1,2} *[/-] *\d{1,2} *[/-] *\d{4}|(?:(?:lunes|martes|miercoles|jueves|viernes|sabado|domingo) *,? +)?\d{1,2} +de +(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)(?: +del? +\d{4})?)(?:(?:[ |]+(?:hora *: *)?|[ |]*- *)(?:\d{1,2}:\d{2}(?::\d{2})?))? *$/;

function mappedRows(lines,correction) {
  const cache=extractedPageCache.get(lines);
  if(!cache)return computeMappedRows(lines,correction);
  if(!cache.plain)cache.plain=computeMappedRows(lines,false);
  if(!correction)return cache.plain;
  // La normalización de guiones conserva las posiciones en el mapa de glifos.
  if(!cache.normalized)cache.normalized=cache.plain.map(({text,map})=>({text:text.replace(/[‐‑‒–]/g,'-'),map}));
  return cache.normalized;
}

function computeMappedRows(lines, correction) {
  return visualGlyphRows(lines).map(({items})=>{
    let text='',end=-Infinity,space=false;
    const map=[];
    for (const {glyph} of items) {
      if (!glyph.char.trim()) {space=true;continue;}
      const x=glyph.origin[0], gap=x-end;
      if (map.length && (gap>glyph.size*.11 || space && gap>.04)) {
        text+=gap>glyph.size*2.5?'|':' ';map.push(null);
      }
      const chars=plainDateText(glyph.char);
      const normalized=correction ? chars.replace(/[‐‑‒–]/g,'-') : chars;
      text+=normalized;
      for(let k=0;k<normalized.length;k++) map.push(glyph);
      end=glyphBox(glyph.quad)[2];space=false;
    }
    return {text,map};
  });
}

function interpretDate(match,numeric,config) {
  const {sourceYear, targetYear, targetMonth:targetMonthNumber, dateOrder:order}=config;
  let y,m,d,weekday,write;
  if(numeric){
    const iso=!!match[1],sep=iso?match[2]:match[6];
    const us=!iso && sep==='/' && (order==='mdy'||order==='auto'&&Number(match[7])>12);
    y=iso?match[1]:match[8]; m=Number(iso?match[3]:us?match[5]:match[7]);
    const day=iso?match[4]:us?match[7]:match[5];
    d=Number(day);
    const outDay=String(d).padStart(day.length,'0');
    const targetMM=String(targetMonthNumber).padStart(2,'0');
    write=iso?[targetYear,targetMM,outDay].join(sep):[us?targetMM:outDay,us?outDay:targetMM,targetYear].join(sep);
  }else{
    y=match[4];m=monthNames.indexOf(match[3].replaceAll(' ',''))+1;d=Number(match[2]);
    weekday=match[1]?.replaceAll(' ','');
    const target=spanishDays[new Date(Date.UTC(targetYear,targetMonthNumber-1,d)).getUTCDay()];
    const [prefix,tail]=match[0].split(match[3]);
    const suffix=tail.replace(/\s/g,'');
    write=(weekday?target+', ':'')+match[2]+(prefix.replace(/\s/g,'').endsWith('de')?' de ':' ')+monthNames[targetMonthNumber-1].replace(/^./,c=>c.toUpperCase())+
      (y?(suffix.startsWith('del')?' del ':suffix.startsWith('de')?' de ':' ')+targetYear:'');
  }
  const year=Number(y||sourceYear);
  const valid=(!y||y.length===4) && m>=1 && m<=12 && d>=1 && d<=daysInMonth(year,m) &&
    (!weekday || plainDateText(spanishDays[new Date(Date.UTC(year,m-1,d)).getUTCDay()])===weekday);
  const targetValid=d>=1 && d<=daysInMonth(targetYear,targetMonthNumber);
  return {y,m,valid,targetValid,inSourceYear:year===sourceYear,write:targetValid?write:'',eligible:!!y};
}

function calendarReplacements(lines,initial,scanNotes,pageNumber,correction,config) {
  const rows=mappedRows(lines,correction?.repair5?.initialCorrection??correction?.wasCorrection47??correction);
  const codes=new Set(), forbidden=new Set(),extra=[];
  const months=config.months;
  const preset=!config.manual;
  const historyStart=rows.findIndex(r=>historicalHeading.test(r.text.replaceAll('|',' ')));
  for(const [index,row] of rows.entries()){
    const specialty=preset && specialtyHeader.test(row.text);
    // Una cabecera principal anterior al apartado histórico sigue siendo actual.
    const principal=/^(?:(?:ultima )?evolucion|fecha clinica|sesion|fecha de atencion)(?:[: |]|$)/.test(row.text);
    const protectedRow=historyStart>=0 && !((principal || specialty) && index<historyStart);
    const narrative=protectedRow || historicalNarrative.test(row.text);
    for(const [pattern,numeric] of [[longCalendarDate,false],[numericCalendarDate,true]]){
      for(const match of row.text.matchAll(pattern)){
        const start=match.index,end=start+match[0].trimEnd().length;
        const glyphs=row.map.slice(start,end).filter(Boolean);
        if(!glyphs.length) continue;
        const date=interpretDate(match,numeric,config);
        if(specialty && !months.includes(date.m)) glyphs.forEach(g=>forbidden.add(g));
        // Groups of digits in telephone numbers can resemble a space-separated date.
        if(numeric && match[6]?.trim()==='' && !/^(?:19|20)\d{2}$/.test(date.y)) continue;
        const birth=/nacimiento[^|]{0,25}$/.test(row.text.slice(0,start));
        const datedField=/\b(?:fecha|evolucion|periodo|sesion)\b/.test(row.text);
        if(birth || !date.valid || narrative || !date.inSourceYear){
          glyphs.forEach(g=>forbidden.add(g));
          const atTarget=Number(date.y)===config.targetYear && date.m===config.targetMonth;
          if(!birth && (!date.valid || narrative || datedField&&!atTarget))
            codes.add(!date.valid?'INVALID_CALENDAR_DATE':'HISTORICAL_DATE_REVIEW');
          continue;
        }
        if(!preset || !months.includes(date.m) || !date.eligible) continue;
        if(!date.targetValid){
          glyphs.forEach(g=>forbidden.add(g));
          codes.add('TARGET_DAY_UNAVAILABLE');
          continue;
        }
        if(initial.some(run=>glyphs.every(g=>run.glyphs.includes(g)))) continue;
        const first=glyphs[0],width=glyphBox(glyphs.at(-1).quad)[2]-first.origin[0];
        if(width<=0) continue;
        extra.push({source:match[0].trimEnd(),text:date.write,glyphs,width,advance:width,direction:[1,0],style:first});
      }
    }
    // A month and year alone can be a historical reference in narrative prose.
    if(narrative && new RegExp('(?:'+monthPattern+')\\s+(?:de\\s+)?(?:19|20)\\d\\d').test(row.text)){
      codes.add('HISTORICAL_DATE_REVIEW');
      row.map.filter(Boolean).forEach(g=>forbidden.add(g));
    }
    if(protectedRow) row.map.filter(Boolean).forEach(g=>forbidden.add(g));
  }
  for(const code of codes) scanNotes.push({page:pageNumber,code});
  const covered=new Set(extra.flatMap(r=>r.glyphs));
  return initial.filter(r=>!r.glyphs.some(g=>covered.has(g)||forbidden.has(g)))
    .concat(extra.filter(r=>!r.glyphs.some(g=>forbidden.has(g))));
}

function locateDocument(event) {
  event.preventDefault();
  if (!output || busy) return;
  const input = byId('locateNumber');
  const raw = input.value.trim();
  const number = /^\d+$/.test(raw) ? Number(raw) : 0;
  const item = byId('pdf-result-' + number);
  const note = byId('locateNote');
  const prefix = 'Lote ' + output.reportId + ' · ';
  byId('resultList').querySelector('.located')?.classList.remove('located');
  if (!item) {
    note.textContent = prefix + 'Escribe un número del 1 al ' + output.results.size + '.';
    input.focus();
    return;
  }
  const group = item.closest('details');
  group.open = true;
  item.classList.add('located');
  note.textContent = prefix + 'PDF ' + number + ' · ' + resultGroups[group.dataset.state][0];
  item.focus({preventScroll:true});
  item.scrollIntoView({block:'center',inline:'nearest'});
}
