// Diagnóstico de métricas ya comprobadas; no cambia la fuente ni sus transformaciones.
const Typography52 = (()=>{
 function assess(g){
  const m=Geometry52.measure(g?.original,g?.required,g?.available);
  if(!m)return null;
  return Object.freeze({...m, fits:m.missing===0,limit:g.room?.limit||'unknown'});
 }
 return Object.freeze({assess});
})();
