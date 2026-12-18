const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const calendar=vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src/calendar-planner.js'),'utf8')+'\nCalendar51');
let checked=0;
for(let y=1900;y<=2099;y++)for(let m=1;m<=12;m++){
  const last=new Date(Date.UTC(y,m,0)).getUTCDate();assert.equal(calendar.days(y,m),last);
  for(let d=1;d<=last;d++)for(let t=1;t<=12;t++){
    const targetLast=new Date(Date.UTC(y,t,0)).getUTCDate();
    const a=calendar.propose({year:y,month:m,day:d},y,t,'adaptive');
    const expected=`${y}-${String(t).padStart(2,'0')}-${String(Math.min(d,targetLast)).padStart(2,'0')}`;
    assert.equal(a.target,expected);assert.equal(a.status,d>targetLast?'adjusted':'valid');
    const s=calendar.propose({year:y,month:m,day:d},y,t,'strict');assert.equal(s.status,d>targetLast?'blocked':'valid');checked++;
  }
}
for(const [raw,y,m,target] of [
 ['31/08/2026',2026,11,'2026-11-30'],['31/01/2026',2026,2,'2026-02-28'],['31/01/2028',2028,2,'2028-02-29'],['29/02/2028',2029,2,'2029-02-28'],['31/12/2026',2027,1,'2027-01-31'],['31/01/2000',2000,2,'2000-02-29'],['31/01/2100',2100,2,'2100-02-28']]) assert.equal(calendar.propose(calendar.parse(raw),y,m,'adaptive').target,target);
assert.ok(calendar.parse('31/11/2026').error);assert.ok(calendar.parse('02/03/2026').error);assert.ok(calendar.parse('martes, 31 de agosto de 2026').error);assert.ok(calendar.parse('31/08').error);assert.ok(calendar.parse('31/08/0000').error);
assert.equal(calendar.parse('08/31/2026','mdy').day,31);assert.equal(calendar.parse('2026-08-31T10:27:00').clock,'10:27:00');
assert.equal(calendar.propose(calendar.parse('lunes, 31 de agosto de 2026 10:27'),2026,11,'adaptive').display,'lunes, 30 de noviembre de 2026 10:27');
assert.equal(calendar.propose(calendar.parse('2026-08-31'),2026,11,'manual',15).target,'2026-11-15');
assert.equal(calendar.propose(calendar.parse('2026-08-31'),2026,11,'manual',31).status,'blocked');assert.equal(calendar.days(1,2),28);assert.equal(calendar.weekday(1,1,1),'lunes');assert.equal(calendar.days(400,2),29);
console.log(JSON.stringify({combinaciones:checked,politicas_por_combinacion:2,casos_limite:'correctos'}));
