// Piel: panel de instrumentación. No persiste contenido, rutas ni datos de los PDF.
let activeFlow50=null;
function startFlow50(kind,total){
 const flow=createFlow50(kind,total);activeFlow50=flow;
 let last=-Infinity,previousStage='';
 const paint=data=>{
  const now=performance.now();if(now-last<100&&previousStage===data.stage&&!data.requested&&!['done','cancelled','failed'].includes(data.stage))return;
  last=now;previousStage=data.stage;
  const panel=byId('health50');if(!panel)return;panel.hidden=false;
  const labels={start:'Preparación',preflight:'Lectura y preanálisis',edit:'Edición y verificación',finalize:'Revisión y exportación',done:'Finalizado',cancelled:'Cancelado',failed:'Interrumpido'};
  byId('healthStage50').textContent=labels[data.stage]+(data.stage==='done'&&data.zip==='failed'?' · ZIP no generado':'')+(data.requested&&data.canCancel===false&&['start','preflight','edit'].includes(data.stage)?' · cancelación solicitada':'');
  byId('healthStats50').textContent=data.kind==='export'?`Exportación de resultados previos · ${data.total} PDF seleccionados.`:`Lectura ${data.scanned}/${data.total} PDF · ${data.pages} páginas · ${data.readErrors} bloqueados o con error de preanálisis. Procesados ${data.processed}/${data.total}.`;
  byId('healthResources50').textContent=`Perfil ${data.policy.profile} · ${data.policy.concurrency} PDF simultáneo · caché máx. ${data.policy.maxGlyphs.toLocaleString('es')} glifos / ${data.policy.maxPages} páginas · ${(data.elapsedMs/1000).toFixed(1)} s transcurridos.`+(data.cache?` Caché: ${data.cache.hits} aciertos, ${data.cache.peak} glifos de pico, ${data.cache.glyphs} retenidos.`:'');
  byId('healthResults50').textContent=(Object.keys(data.counts).length||data.kind==='export')?`Verificados con cambios: ${data.counts.changed||0} · revisión: ${data.counts.review||0} · bloqueados: ${data.counts.blocked||0} · errores: ${data.counts.error||0} · sin cambios: ${data.counts.unmatched||0}. ZIP: ${ {verified:'verificado',failed:'falló',not_generated:'no generado'}[data.zip]||data.zip}.`:'';
  byId('healthTimes50').textContent=Object.entries(data.durations).filter(([phase])=>phase!=='start').map(([phase,ms])=>`${labels[phase]}: ${(ms/1000).toFixed(1)} s`).join(' · ');
  byId('cancel50').disabled=!data.canCancel;byId('cancel50').hidden=!['start','preflight','edit'].includes(data.stage);
 };
 flow.subscribe(paint);paint(flow.snapshot());return flow;
}
function closeFlow50(flow){if(activeFlow50===flow)activeFlow50=null;}
function cancelFlow50(){activeFlow50?.cancel();}
