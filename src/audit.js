const monthNames = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
const monthPattern = monthNames.concat('setiembre','ene','feb','mar','abr','may','jun','jul','ago','sep','sept','oct','nov','dic').join('|');
const auditDate = new RegExp('\\b(?:(\\d{4})[-/.](\\d{1,2})(?:[-/.](\\d{1,2}))?|(\\d{1,2})([-/.])(\\d{1,2})\\5(\\d{2,4})|(\\d{1,2})[\\s.-]+(?:de\\s+)?('+monthPattern+')(?:[\\s.-]+(?:de(?:l)?\\s+)?(\\d{4}))?|('+monthPattern+')\\s+(?:de\\s+)?(\\d{4}))\\b','gi');

function dateIssue(m, config) {
  const {targetMonth: target, targetYear, dateOrder} = config;
  const outside = 'EVOLUTION_OUTSIDE_TARGET';
  let year = m[1] || m[7] || m[10] || m[12];
  if (year?.length === 2) year = '20' + year;
  if (year && Number(year) !== targetYear) return outside;
  function checkMonthDay(month,day){
    if(month<1||month>12||day&&(Number(day)<1||Number(day)>daysInMonth(targetYear,month)))return 'INVALID_CALENDAR_DATE';
    return month===target ? null : outside;
  }
  if (m[4]) {
    const a = Number(m[4]), b = Number(m[6]);
    if (m[5] === '/' && dateOrder !== 'auto') return dateOrder==='mdy' ? checkMonthDay(a,m[6]) : checkMonthDay(b,m[4]);
    if (m[5] === '/' && a>0 && b>0 && a <= 12 && b <= 12 && a !== b) return 'EVOLUTION_DATE_AMBIGUOUS';
    return m[5]==='/' && b>12 ? checkMonthDay(a,m[6]) : checkMonthDay(b,m[4]);
  }
  const month = m[9] || m[11];
  const monthKey=month?.toLowerCase();
  const monthNumber=monthKey ? (monthNames.indexOf(monthKey)+1 || ({setiembre:9,ene:1,feb:2,mar:3,abr:4,may:5,jun:6,jul:7,ago:8,sep:9,sept:9,oct:10,nov:11,dic:12}[monthKey]||0)) : 0;
  return checkMonthDay(month ? monthNumber : Number(m[2]),m[8]||m[3]);
}

function checkEvolutionFields(lines, config) {
  let count = 0;
  const issues = new Set();
  const field = /\b(?:evolucion(?:es)?|periodo|fecha\s+(?:de\s+(?:la\s+)?)?(?:atencion|consulta|visita|nota|sesion))\b|^\s*fecha\s*:/;
  const excluded = /\b(?:nacimiento|antecedentes?|ingreso|egreso)\b/;
  const normalized = lines.map(line => line.text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase());
  const seen = new Set();
  for (const [i, line] of normalized.entries()) {
    const label = field.test(line) || specialtyHeader.test(line.trim());
    if (!label || excluded.test(line) || /\bhistoric[oa]s?\b/.test(line)) continue;
    let value = line;
    let row = i;
    if (!Array.from(value.matchAll(auditDate)).length && normalized[i+1] &&
        !excluded.test(normalized[i+1]) && !field.test(normalized[i+1]) &&
        /^\s*[:–-]?\s*(?:\d|lunes|martes|miercoles|jueves|viernes|sabado|domingo)/.test(normalized[i+1])) {
      value = normalized[i+1];
      row++;
    }
    for (const date of value.matchAll(auditDate)) {
      // Una subcadena de una referencia no representa una fecha fuera del mes.
      if(/[\p{L}\d][./-]$/u.test(value.slice(0,date.index))||/^[./-][\p{L}\d]/u.test(value.slice(date.index+date[0].length)))continue;
      const key = row + '/' + date.index;
      if (seen.has(key)) continue;
      seen.add(key);
      count++;
      const issue = dateIssue(date, config);
      if (issue) issues.add(issue);
    }
  }
  return {count, issues};
}

function evolutionRows(lines) {
  // Exported dates may be drawn in a separate stream, after the rest of the page.
  const fragments = fragmentedNumericDates(lines);
  const consumed = new Set(fragments.flatMap(date=>date.glyphs));
  const pieces = fragments.length ? lines.map(line=>{
    const glyphs = line.glyphs.filter(g=>!consumed.has(g));
    return {glyphs,text:glyphs.map(g=>g.char).join('')};
  }).concat(fragments) : lines;
  const parts = pieces.filter(line=>line.text.trim()).map(line => {
    const first = line.glyphs[0];
    return {text:line.text.trim(), x:first.origin[0], y:first.origin[1], size:first.size};
  }).sort((a,b)=>a.y-b.y || a.x-b.x);
  const rows = [];
  for (const part of parts) {
    let row = rows.at(-1);
    if (!row || part.y-row.y > Math.min(3,part.size*.35)) {
      row = {y:part.y, parts:[]};
      rows.push(row);
    }
    row.parts.push(part);
  }
  for (const row of rows) {
    row.parts.sort((a,b)=>a.x-b.x);
    row.text = row.parts.map(p=>p.text).join(' ');
  }
  // The FECHA / HORA table puts the value below its column heading.
  for (const [i,row] of rows.entries()) {
    const header = row.parts.find(p=>/^fecha\s*:?\s*$/i.test(p.text));
    if (!header || !/\bhora\b/i.test(row.text)) continue;
    for (let j=i+1;j<rows.length && rows[j].y-row.y<=40;j++) {
      const cell = rows[j].parts.find(p=>Math.abs(p.x-header.x)<=14 && /^\d/.test(p.text) && Array.from(p.text.matchAll(auditDate)).length);
      if (cell) {row.text = 'Fecha: ' + cell.text; break;}
    }
  }
  return rows;
}

async function auditTargetDates(bytes, verification, mupdf, checkDestination=true) {
  const config = dateConfig();
  const pauseIfNeeded = makePagePause();
  let doc;
  let checked = 0;
  const notes = [];
  try {
    doc = mupdf.Document.openDocument(bytes, 'application/pdf');
    for (let i = 0; i < doc.countPages(); i++) {
      await pauseIfNeeded();
      const page = doc.loadPage(i);
      try {
        const lines=extractLines(page,true);
        const found=checkEvolutionFields(evolutionRows(lines),config);
        auditFields47(lines,i+1,found,config);
        checked += found.count;
        for (const code of found.issues) {
          if (!checkDestination && code==='EVOLUTION_OUTSIDE_TARGET') continue;
          notes.push({page:i+1, code});
        }
      } finally {page.destroy();}
    }
  } catch {notes.push({page:null, code:'EVOLUTION_AUDIT_INCOMPLETE'});}
  finally {doc?.destroy();}
  for (const note of notes) if(!verification.pages.some(item=>item.page===note.page && item.code===note.code)) verification.pages.push(note);
  if (notes.length && verification.status !== 'failed') verification.status = 'review';
  verification.evolutionDates = checked;
}
