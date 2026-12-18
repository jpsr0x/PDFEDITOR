// Cerebro y sistema nervioso: ciclo de vida local, señales agregadas y cancelación cooperativa.
// No decide si una edición es segura; esa responsabilidad sigue en el verificador PDF.
class Cancelled50 extends Error {constructor(){super('Lote cancelado por el usuario');this.name='Cancelled50';}}
function createFlow50(kind,total,policy=resourcePolicy50(),clock=()=>performance.now()){
 const allowed={start:['preflight','edit','finalize','cancelled','failed'],preflight:['edit','done','cancelled','failed'],edit:['finalize','cancelled','failed'],finalize:['done','failed'],done:[],cancelled:[],failed:[]};
 const began=clock(),subscribers=new Set(),durations={};let stage='start',since=began,requested=false,scanned=0,processed=0,pages=0,readErrors=0,counts={},cache=null,zip='not_generated';
 const snapshot=()=>({kind,total,stage,scanned,processed,pages,readErrors,counts:{...counts},policy,cache:cache?{...cache}:null,zip,requested,canCancel:['start','preflight','edit'].includes(stage)&&!requested,elapsedMs:Math.round(clock()-began),durations:{...durations}});
 function emit(){const data=snapshot();for(const fn of subscribers){try{fn(data)}catch{/* un observador no puede interrumpir un lote */}}}
 function transition(next){if(!allowed[stage].includes(next))throw Error('Transición no válida: '+stage+' → '+next);if(next==='edit'&&kind==='batch'&&(stage!=='preflight'||scanned!==total))throw Error('Falta completar el preanálisis');if(next==='finalize'&&kind!=='export'&&processed!==total)throw Error('Falta completar el procesamiento');if(next==='done'&&kind==='preview'&&scanned!==total)throw Error('Falta completar la lectura');const now=clock();durations[stage]=Math.round(now-since);since=now;stage=next;emit();}
 return {snapshot,subscribe(fn){subscribers.add(fn);return ()=>subscribers.delete(fn)},transition,
  cancel(){if(!snapshot().canCancel)return false;requested=true;emit();return true;},
  check(){if(requested)throw new Cancelled50();},
  async checkpoint(pause=yieldToPage){await pause();this.check();},
  recordScan(r){if(stage!=='preflight'||scanned>=total)throw Error('Conteo de lectura inválido');scanned++;pages+=r.readPages||0;readErrors+=Number(!!(r.error||r.blocked));emit();},
  recordResult(group){if(stage!=='edit'||processed>=total)throw Error('Conteo de edición inválido');processed++;counts[group]=(counts[group]||0)+1;emit();},
  recordFinal(groups,zipStatus){counts={...groups};zip=zipStatus||'not_generated';emit();},
  recordCache(stats){cache={...stats};emit();}
 };
}
