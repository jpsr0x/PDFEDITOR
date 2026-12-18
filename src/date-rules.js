// Calendario del lote. Los informes anteriores a 4.8 siempre usaban 2026.
const LEGACY_YEAR = 2026;
const DATE_CONFIG = Object.freeze({
  sourceYear: LEGACY_YEAR, targetYear: LEGACY_YEAR, targetMonth: 10, dateOrder: 'dmy',
  minYear: 1900, maxYear: 2099,
});
function initDateControls() {
  for (const id of ['sourceYear','targetYear']) byId(id).value = DATE_CONFIG[id];
  byId('targetMonthGrid').querySelector('input[value="'+DATE_CONFIG.targetMonth+'"]').checked = true;
  byId('slashOrder').value = DATE_CONFIG.dateOrder;
}
function selectedMonths() {
  return [...byId('monthBlocks').querySelectorAll('input:checked')].map(input => Number(input.value));
}
function readYear(id) {
  const value = byId(id).value.trim();
  const year = Number(value);
  return /^\d{4}$/.test(value) && year >= DATE_CONFIG.minYear && year <= DATE_CONFIG.maxYear ? year : null;
}
function dateConfig() {
  const manual = byId('ruleBlock').value === 'manual';
  const sourceYear = readYear('sourceYear'), targetYear = readYear('targetYear');
  const targetMonth = Number(byId('targetMonthGrid').querySelector('input:checked')?.value);
  return {
    sourceYear, targetYear, targetMonth, dateOrder: rvOrder(), manual,
    months: manual ? [] : selectedMonths(),
    period: targetYear && targetMonth ? targetYear+'-'+rvPad(targetMonth) : '',
    yearError: sourceYear && targetYear ? '' :
      'Escribe ambos años con cuatro cifras, entre '+DATE_CONFIG.minYear+' y '+DATE_CONFIG.maxYear+'.',
  };
}
const daysInMonth = (year, month) => Calendar51.days(year,month);
const samePeriod = c => c.sourceYear === c.targetYear && c.months.includes(c.targetMonth);
const sourceDate = (c, iso) => !!iso && iso.startsWith(c.sourceYear+'-');

function monthlyPairs(config, legacy = false, planningOnly = false) {
  const {sourceYear, targetYear, targetMonth: target, dateOrder: order, months} = config;
  if (config.yearError || !target || samePeriod(config)) return [];
  const rules = new Map();
  const capitalize = str => str[0].toUpperCase() + str.slice(1);
  const targetName = capitalize(monthNames[target-1]);
  const targetMM = rvPad(target);
  const targetDays = daysInMonth(targetYear, target);
  for (const month of months) {
    const name = capitalize(monthNames[month-1]);
    const mm = rvPad(month);
    const days = planningOnly ? daysInMonth(sourceYear, month) : Math.min(daysInMonth(sourceYear, month), targetDays);
    for (let day=1; day<=days; day++) {
      const dd = rvPad(day);
      const dest = Calendar51.propose({year:sourceYear,month,day},targetYear,target,planningOnly?'adaptive':'strict');
      if(!dest.target) continue;
      const destDay=Number(dest.target.slice(-2)), destDD=rvPad(destDay);
      const slash = (m,y,d) => (order==='dmy' ? d+'/'+m : m+'/'+d)+'/'+y;
      rules.set(slash(mm,sourceYear,dd), slash(targetMM,targetYear,destDD));
      rules.set(sourceYear+'-'+mm+'-'+dd, config.period+'-'+destDD);
      rules.set(dd+'-'+mm+'-'+sourceYear, destDD+'-'+targetMM+'-'+targetYear);
      const weekday = spanishDays[new Date(Date.UTC(sourceYear,month-1,day)).getUTCDay()];
      const nextDay = spanishDays[new Date(Date.UTC(targetYear,target-1,destDay)).getUTCDay()];
      for (const number of new Set([dd,String(day)])) {
        // Solo la antigua huella del informe incluye reglas parciales y períodos.
        for (const withYear of legacy ? [false, true] : [true]) {
          const oldDate = number+' de '+name+(withYear?' de '+sourceYear:'');
          const newDate = (number===dd?destDD:String(destDay))+' de '+targetName+(withYear?' de '+targetYear:'');
          if (withYear) rules.set(oldDate,newDate);
          for (const spelling of new Set([weekday,weekday.normalize('NFD').replace(/\p{M}/gu,'')])) {
            rules.set(spelling+', '+oldDate,nextDay+', '+newDate);
          }
        }
      }
    }
    if (legacy) {
      for (const label of ['Período ', 'Periodo ']) rules.set(label+sourceYear+'-'+mm, label+config.period);
    }
  }
  return [...rules].map(([find,repl])=>({find,repl}));
}

// Solo para las columnas de la lista. El lector del PDF necesita las horas originales.
function dateListValue(value) {
  if (!/\d{1,2}:\d\d/.test(value)) return value;
  const text = value.normalize('NFC');
  const plain = plainDateText(text);
  if (plain.length !== text.length) return value;
  let result = text;
  // Recorrer desde el final mantiene los índices del texto de entrada.
  for (const {from,to,iso} of reviewDateParser.tokens(plain,'dmy').reverse()) {
    const tail = text.slice(to);
    const clock = tail.match(/^(?:\s+|T)(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?(?:\s*[ap]\.?\s*m\.?)?(?![\p{L}\p{N}_:]|[.,]\d)/iu);
    if (!clock) continue;
    // El orden se valida después, según la selección del usuario.
    if (!iso && !reviewRuleDate(text.slice(from,to),'mdy')?.iso) continue;
    const rest = tail.slice(clock[0].length);
    if (/^\s*(?:[-–—+]|a\s+)\s*\d{1,2}:\d\d/i.test(rest)) continue;
    result = result.slice(0,to) + result.slice(to+clock[0].length);
  }
  return result;
}

function getPairs(config = dateConfig()) {
  if (!config.manual) return monthlyPairs(config);
  return [...pairsEl.querySelectorAll('.row')].map(row => ({
    find: row.querySelector('.findBox').value,
    repl: row.querySelector('.replBox').value,
  })).filter(pair => pair.find.trim().length > 0);
}
