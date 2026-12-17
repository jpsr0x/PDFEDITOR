// Review reads physical rows because exported glyphs can be in a different PDF stream.
// The returned text is always the date token, never the surrounding clinical note.
const reviewDateParser = (() => {
  const weekdays = spanishDays.map(plainDateText);
  const months = new Map(monthNames.map((name,i) => [name,i+1]));
  monthNames.forEach((name,i) => months.set(name.slice(0,3),i+1));
  months.set('setiembre',9); months.set('sept',9);
  const words = names => names.map(n=>n.split('').join(' *')).join('|');
  const monthWord = words(['agostoo', ...months.keys()].sort((a,b)=>b.length-a.length));
  const dow = '(?:('+words(weekdays)+') *,? *)?';
  const start = '(?<![a-z0-9])';
  // A PDF can place the first digit of the clock immediately after the date.
  const stop = '(?=$|[^a-z0-9:]|t?\\d{1,2}:\\d\\d)';
  const long = new RegExp(start+dow+'(\\d ?\\d?) *(?:[-/.] *|d *e *)?('+monthWord+')'+
    '(?: *[-/.]? *(?:d *e *(?:l *)?)?(\\d(?: *\\d){1,3})(?!:))?'+stop,'g');
  const yearFirst = new RegExp(start+dow+'(\\d{3,4}) +('+monthWord+') +(\\d\\d?)'+stop,'g');
  const monthFirst = new RegExp(start+dow+'('+monthWord+') +(\\d\\d?)(?: *, *| +(?:de +)?)(\\d{3,4})'+stop,'g');
  const isoNumber = new RegExp(start+dow+'(\\d(?: *\\d){2,3}) *([-/.]) *(\\d(?: *\\d){0,2}) *([-/.]) *(\\d *\\d(?=\\d{1,2}:\\d\\d)|\\d(?: *\\d){0,2})'+stop,'g');
  const localNumber = new RegExp(start+dow+'(\\d(?: *\\d)?) *([-/.]) *(\\d(?: *\\d){0,2}) *([-/.]) *(\\d(?: *\\d){1,3})'+stop,'g');
  const spaced = new RegExp(start+dow+'(\\d{3,4}|\\d{1,2}) +(\\d{1,2}) +(\\d{3,4}|\\d{1,2})'+stop,'g');
  const period = new RegExp(start+'(?:\\d{4} *[-/.] *\\d{1,2}|(?:'+monthWord+')\\.? +(?:de +)?(?:19|20)\\d\\d)'+stop,'g');
  const partial = /(?<![\da-z/:])\d{1,2} *\/ *\d{1,2}(?![a-z\d/:])/g;
  const compact = word => word?.replaceAll(' ','');
  function validate(year,month,day,weekday){
    if(!year) return {iso:'',why:'Falta el año.'};
    if(year.length!==4 || Number(year)<1000)return {iso:'',why:'Año incompleto o inválido.'};
    const m=Number(month),d=Number(day);
    if(!m || m>12 || String(month).length>2)return {iso:'',why:'Mes inválido.'};
    if(!d || String(day).length>2 || d>daysInMonth(Number(year),m))
      return {iso:'',why:'Día inválido para el mes.'};
    const iso=year+'-'+String(m).padStart(2,'0')+'-'+String(d).padStart(2,'0');
    const dow=new Date(Date.UTC(Number(year),m-1,d)).getUTCDay();
    return {iso,why:weekday && compact(weekday)!==weekdays[dow]?'El día de la semana no coincide con la fecha.':''};
  }
  function readNumber(a,sep,b,sep2,c,weekday,order){
    a=compact(a); b=compact(b); c=compact(c);
    if(sep!==sep2)return {iso:'',why:'Hay dos separadores de fecha distintos.'};
    if(a.length>=3)return validate(a,b,c,weekday);
    if(sep==='/' && order==='auto' && +a<=12 && +b<=12 && +a>0 && +b>0 && +a!==+b)
      return {iso:'',why:'No se distingue si la primera cifra es el mes o el día.'};
    const us=sep==='/' && (order==='mdy' || (order==='auto' && +b>12));
    return validate(c,us?a:b,us?b:a,weekday);
  }
  function tokens(value,order){
    if(!/\d/.test(value))return [];
    const s=value.replace(/[‐‑‒–—−]/g,'-').replace(/[⁄∕]/g,'/').replace(/\s/g,' ').replace(/ (?=\d{1,2}:\d\d)/g,'|');
    const hits=[];
    function add(pattern,get){
      for(const m of s.matchAll(pattern)){
        const from=m.index,to=from+m[0].trimEnd().length;
        const v=get(m);
        if(!v)continue;
        if(!v.why && /^\d{1,2}:\d\d/.test(s.slice(to)))v.why='La fecha está unida a la hora.';
        hits.push({from,to,...v});
      }
    }
    function written(wd,d,mon,y){
      const n=months.get(compact(mon));
      return n?validate(compact(y),n,compact(d),wd):{iso:'',why:'Mes mal escrito.'};
    }
    add(long,([,wd,d,mon,y])=>written(wd,d,mon,y));
    add(yearFirst,([,wd,y,mon,d])=>written(wd,d,mon,y));
    add(monthFirst,([,wd,mon,d,y])=>written(wd,d,mon,y));
    const parse=([,wd,a,sep,b,sep2,c])=>readNumber(a,sep,b,sep2,c,wd,order);
    add(isoNumber,parse);
    add(localNumber,parse);
    add(spaced,([,wd,a,b,c])=>a.length<3&&c.length<3 ? null : readNumber(a,' ',b,' ',c,wd,order));
    add(period,()=>({iso:'',why:'El período no indica un día.'}));
    add(partial,()=>({iso:'',why:'Falta el año.'}));
    // Prefer the leftmost complete date. In a range like 15-08-2000 - 20-08-2000,
    // the middle substring 2000 - 20-08 must never replace either true endpoint.
    const out=[];
    for(const hit of hits.sort((a,b)=>a.from-b.from||b.to-a.to)){
      if(!out.length||hit.from>=out.at(-1).to)out.push(hit);
    }
    return out;
  }
  return {tokens};
})();

function reviewRuleDate(str, order='auto'){
  const original=String(str??'').normalize('NFC');
  const tokens=reviewDateParser.tokens(plainDateText(original),order);
  if(!tokens.length)return null;
  if(tokens.length>1)return {iso:'',why:'La regla contiene varias fechas.',raw:''};
  const {from,to,iso,why}=tokens[0];
  return {iso,why,raw:original.slice(from,to)};
}

function reviewFields(lines,page,order='auto'){
  const cache=extractedPageCache.get(lines);
  if(cache?.fields?.page===page&&cache.fields.order===order)return cache.fields.value;
  const out=[],rows=mappedRows(lines,true);
  const clean=s=>s.replace(/fecha *\/ *hora/g,'fecha y hora').replace(/[|:\s]+/g,' ').trim();
  const birth=/\b(?:nacimiento|nacim\.?|f\.? ?nac\.?|fecha (?:de )?nac\.?|nacio el)\b/;
  const isBirth=s=>birth.test(s)||/(?:nacimiento|fechanac|f\.?nac\.?$)/.test(s.replaceAll(' ',''));
  const isRange=s=>/^(?:a|al|hasta|y|[-‐‑‒–—])$/.test(clean(s));
  const history=/\b(?:historico|historica|historicos|historicas|antecedentes?|atencion (?:anterior|previa)|consulta (?:anterior|previa)|evolucion (?:anterior|previa))\b/;
  const period=/\b(?:periodo|vigencia|inicio|fin|ingreso|egreso|admision|valoracion|impresion|emision|generado|generada|impreso|impresa|indicaciones|expedicion|autorizacion)\b/;
  const explicit=/^(?:(?:ultima |fecha de (?:la )?)?evolucion|fecha clinica|sesion|nutricion|(?:(?:seguimiento|evolucion) de )?psicologia)\b/;
  const labelOnly=/^(?:ultima evolucion|evolucion(?: de psicologia| del)?|seguimiento de psicologia|nutricion|psicologia|sesion|fecha(?: clinica| de (?:la )?(?:nota|evolucion|atencion|sesion))?|(?:fecha |f\.? )?(?:de )?nacimiento|fecha (?:y )?hora|hora fecha|evolucion historica)$/;
  let previous=null,inHistory=false,table=null,anchor='';
  function identify(before,after,mode){
    const left=clean(before),right=clean(after);
    const time=/^[-! ]*\d{1,2} \d{2}\b/.test(right);
    if(isBirth(left))return ['birth','Nacimiento'];
    if(/^(?:fecha (?:de )?|f\.? )?ingreso(?: del)?$/.test(left))return ['admission','Ingreso'];
    if(history.test(left)||mode)return ['history','Referencia histórica'];
    if(period.test(left)||/^(?:historia clinica|terapia fisica)$/.test(left)&&/^a \d/.test(right))
      return ['context',/\bperiodo\b/.test(left)?'Período':/\bvaloracion\b/.test(left)?'Valoración':'Referencia'];
    if(isRange(left))return ['context','Fin del período'];
    if(/\bultima evolucion(?: (?:del?|el))?$/.test(left))return ['last','Última evolución'];
    if(/\bfecha clinica$/.test(left))return ['last','Fecha clínica'];
    if(/^(?:seguimiento de |evolucion de )?psicologia$/.test(left))
      return ['main',left.startsWith('seguimiento')?'Seguimiento de Psicología':left.startsWith('evolucion')?'Evolución de Psicología':'Psicología'];
    if(/^(?:seguimiento de |evolucion de )?nutricion$/.test(left))return ['main','Nutrición'];
    if(/^(?:fecha de (?:la )?)?sesion(?: (?:n[.º°o]* ?|# ?)?\d+)?(?: (?:del?|el))?$/.test(left))return ['session','Sesión'];
    if(/^(?:fecha (?:de (?:la )?)?)?evolucion(?: (?:del?|el))?$/.test(left))
      return ['main',left.endsWith(' del')?'Evolución del':'Evolución'];
    if(/^(?:fecha (?:de (?:la )?)?nota|nota(?: del)?|fecha (?:del )?registro)$/.test(left)||
      left==='fecha'&&(anchor==='session'||/^hora\b/.test(right)))return ['note','Fecha de la nota'];
    if(/^fecha (?:de )?(?:atencion|visita|consulta|curacion)$/.test(left))return ['main','Fecha de atención'];
    if(/^fecha(?: (?:y )?hora)?$/.test(left)||/^hora fecha$/.test(left))
      return ['main',time||left.includes('hora')?'Fecha y hora':'Fecha'];
    if(/^registro (?:de (?:la |el )?)?(?:atencion|encuentro)$/.test(left)&&time)return ['main','Registro de atención'];
    if(/^registro(?: (?:n[.º°o]* ?|# ?)?\d+)?$/.test(left))return ['main','Registro'];
    if(/\b(?:visita|control|realizo|realizado|realizada|cita|consulta|atencion)\b/.test(left))
      return ['visit',/\bcontrol\b/.test(left)?'Control en nota':'Visita en nota'];
    if(!left&&time&&/\bevolucion (?:procedimiento|de)\b/.test(right))return ['main','Evolución'];
    if(!left&&time)return ['unclear','Fecha y hora','Falta confirmar a qué campo pertenece la fecha.'];
    if(/\b(?:evolucion|nota|sesion|fecha)\b/.test(left))return ['unclear','Fecha en el texto','Revisar el contexto de la fecha.'];
    return null;
  }
  for(const row of rows){
    const first=row.map.find(Boolean);
    if(!first)continue;
    const baseline=first.origin[1];
    const full=clean(row.text);
    const tokens=reviewDateParser.tokens(row.text,order);
    if(explicit.test(full)&&!history.test(clean(row.text.slice(0,tokens[0]?.from))))inHistory=false;
    if(!tokens.length){
      if(history.test(full)&&/^(?:evolucion|antecedentes?|sesion|consulta|registro|atencion)\b/.test(full))inHistory=true;
      if(/\bfecha (?:y )?hora\b/.test(full)&&!isBirth(full)){
        const start=row.text.indexOf('fecha');
        table={x:row.map[start]?.origin[0]??first.origin[0],y:baseline};
      }
      previous=labelOnly.test(full)||isBirth(full)||/^(?:fecha de )?ingreso$/.test(full)?{label:full,y:baseline}:null;
      continue;
    }
    let start=0;
    for(const [n,token] of tokens.entries()){
      let before=row.text.slice(start,token.from);
      const after=row.text.slice(token.to);
      start=token.to;
      const glyphs=[...new Set(row.map.slice(token.from,token.to).filter(Boolean))];
      if(!glyphs.length)continue;
      const left=clean(before);
      if(history.test(left)&&/^(?:evolucion|antecedentes?|sesion|consulta|registro|atencion)\b/.test(left))inHistory=true;
      if(!left&&previous&&baseline-previous.y<=35)before=previous.label;
      if(!isBirth(clean(before))&&!left&&table&&baseline-table.y<=45&&Math.abs(glyphs[0].origin[0]-table.x)<=24)
        before='fecha y hora';
      let field=identify(before,after,inHistory);
      // Do not turn an interval into two independent appointments.
      if(tokens[n+1]&&isRange(row.text.slice(token.to,tokens[n+1].from))&&field&&
         !['birth','history','visit'].includes(field[0]))field=['context','Inicio del período'];
      if(!field)continue;
      const [kind,label,reason]=field;
      if(['main','session','last','history'].includes(kind))anchor=kind;
      const box=glyphs.map(g=>glyphBox(g.quad)).reduce((a,b)=>[
        Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[2],b[2]),Math.max(a[3],b[3])]);
      const raw=row.map.slice(token.from,token.to).map(g=>g?g.char:' ').join('').trim();
      const clock=after.match(/^[\s|]*(\d\d?:\d\d(?::\d\d)?)\b/)?.[1]||'';
      const pointSize=glyphs[0].size;
      out.push({kind,label,raw,clock,pointSize,iso:token.iso,why:token.why||reason||'',page,y:(box[1]+box[3])/2,glyphs,box});
    }
    previous=null;
  }
  const value=checkBoundaries45(mergeBlocks43(out,lines,page,order),rows);
  if(cache)cache.fields={page,order,value};
  return value;
}
