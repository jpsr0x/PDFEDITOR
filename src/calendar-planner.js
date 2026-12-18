// Motor de calendario gregoriano. No modifica documentos ni genera reglas de edición.
const Calendar51 = (() => {
  const months = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
  const weekdays = ['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];
  const normalize = s => s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
  const integer = (v,min,max) => Number.isInteger(v)&&v>=min&&v<=max;
  const leap = y => integer(y,1,9999) && y%4===0 && (y%100!==0 || y%400===0);
  function days(y,m) {
    if(!integer(y,1,9999)||!integer(m,1,12)) return NaN;
    return [31,leap(y)?29:28,31,30,31,30,31,31,30,31,30,31][m-1];
  }
  const valid = (y,m,d) => integer(d,1,days(y,m));
  const pad = n => String(n).padStart(2,'0');
  const iso = ({year,month,day}) => `${String(year).padStart(4,'0')}-${pad(month)}-${pad(day)}`;
  function weekday(y,m,d) {
    if(!valid(y,m,d)) return null;
    // setUTCFullYear evita la interpretación especial de años 0–99 de Date.UTC.
    const date=new Date(0);date.setUTCFullYear(y,m-1,d);return weekdays[date.getUTCDay()];
  }
  function parse(raw,order='auto') {
    if(!['auto','dmy','mdy'].includes(order)) return {error:'Orden de fecha desconocido.'};
    const s=String(raw).trim();
    const matchClock=s.match(/(?:\s+|T)((?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?)$/);
    const clock=matchClock?.[1]||'';
    const body=matchClock?s.slice(0,matchClock.index).trim():s;
    let y,m,d,wd='', hit;
    if((hit=body.match(/^(\d{4})([-/.])(\d{1,2})\2(\d{1,2})$/))) {
      y=+hit[1];m=+hit[3];d=+hit[4];
    } else if((hit=body.match(/^(\d{1,2})([-/.])(\d{1,2})\2(\d{4})$/))) {
      const a=+hit[1],b=+hit[3];y=+hit[4];
      if(order==='auto'&&a!==b&&a<=12&&b<=12) return {error:'Fecha ambigua: selecciona D/M/A o M/D/A.'};
      const us=order==='mdy'||order==='auto'&&b>12;
      m=us?a:b;d=us?b:a;
    } else if((hit=normalize(body).match(/^(?:(domingo|lunes|martes|miercoles|jueves|viernes|sabado),?\s+)?(\d{1,2})\s+de\s+([a-z]+)\s+del?\s+(\d{4})$/))) {
      wd=hit[1]||'';d=+hit[2];m=months.indexOf(hit[3])+1;y=+hit[4];
    } else return {error:'Formato no reconocido o fecha incompleta.'};
    if(!valid(y,m,d)) return {error:'Fecha de origen inválida.'};
    if(wd&&wd!==normalize(weekday(y,m,d))) return {error:'El día de la semana no coincide con la fecha de origen.'};
    return {year:y,month:m,day:d,clock};
  }
  function propose(source,y,m,policy='strict',manualDay=null) {
    if(!source||source.error||!valid(source.year,source.month,source.day)) return {status:'invalid',reason:source?.error||'Fecha de origen inválida.'};
    const max=days(y,m);
    if(!Number.isFinite(max)||!['strict','adaptive','manual'].includes(policy))return {status:'invalid',reason:'Destino o política inválidos.'};
    let d=source.day;
    if(policy==='manual') {
      if(!integer(manualDay,1,max)) return {status:'blocked',reason:`Selecciona un día válido (1–${max}).`};
      d=manualDay;
    } else if(d>max) {
      if(policy==='strict') return {status:'blocked',reason:`El mes de destino tiene ${max} días.`};
      d=max;
    }
    const target={year:y,month:m,day:d,clock:source.clock||''};
    return {status:d===source.day?'valid':'adjusted',source:iso(source),target:iso(target),day:weekday(y,m,d),clock:target.clock,reason:d===source.day?'Día conservado.':'Día ajustado explícitamente.',display:`${weekday(y,m,d)}, ${d} de ${months[m-1]} de ${y}${target.clock?' '+target.clock:''}`};
  }
  return Object.freeze({days,leap,valid,weekday,parse,propose});
})();

function initCalendar51() {
  const get=id=>document.getElementById(id);
  const month=get('cal51Month');
  for(let i=1;i<=12;i++) {const opt=document.createElement('option');opt.value=i;opt.textContent=new Intl.DateTimeFormat('es-CO',{month:'long',timeZone:'UTC'}).format(new Date(Date.UTC(2026,i-1,1)));month.append(opt);}
  month.value='11';
  const manual=get('cal51Policy');
  manual.addEventListener('change',()=>{get('cal51Day').disabled=manual.value!=='manual';});
  get('cal51Run').addEventListener('click',()=>{
    const out=get('cal51Results');out.replaceChildren();
    const lines=get('cal51Input').value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
    if(lines.length>1000){out.textContent='Máximo 1.000 fechas por simulación.';return;}
    if(!lines.length){out.textContent='Introduce al menos una fecha de planificación.';return;}
    const year=Number(get('cal51Year').value),m=Number(month.value),p=manual.value;
    const counts={valid:0,adjusted:0,blocked:0,invalid:0};
    const list=document.createElement('ul');list.className='paths';
    for(const raw of lines){
      const source=Calendar51.parse(raw,get('cal51Order').value);
      const r=Calendar51.propose(source,year,m,p,Number(get('cal51Day').value));counts[r.status]++;
      const li=document.createElement('li');li.textContent=`${raw} → ${r.display||'Sin propuesta'} · ${r.reason}`;list.append(li);
    }
    const summary=document.createElement('p');summary.textContent=`${lines.length} fechas · ${counts.valid} válidas · ${counts.adjusted} ajustadas · ${counts.blocked} bloqueadas · ${counts.invalid} inválidas. Solo simulación.`;out.append(summary,list);
  });
}
