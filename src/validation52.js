// Clasificación de las fases de bloqueo. La verificación PDF existente permanece intacta.
const Validation52 = (()=>{
 function status(verification){
  if(verification?.status!=='failed')return null;
  if(verification.pages?.some(n=>n.code==='DESBORDE'&&n.geometry))return 'Bloqueo geométrico durante la preparación · Se conserva el original';
  return 'La verificación falló · Se conserva el original';
 }
 function description(g){
  const m=Typography52.assess(g);if(!m)return '';
  return ` · Faltan ${m.missing.toFixed(2)} pt (${m.mm.toFixed(2)} mm) · Variación de ancho ${m.growthPercent.toFixed(2)} %`;
 }
 function init(){
  const input=document.getElementById('layout52Width'),out=document.getElementById('layout52Result');
  if(!input||!out)return;
  function render(){
   const d=input.value.trim()===''?null:Layout52.simulate(Number(input.value));
   if(!d){out.textContent='Indica un ancho válido entre 0 y 600 pt.';return;}
   out.textContent=`Plantilla ficticia: ancho inicial ${d.initialTotal.toFixed(2)} pt; ancho requerido ${d.requiredTotal.toFixed(2)} pt; presupuesto ${d.fieldWidth.toFixed(2)} pt. `+(d.missing>0?`No cabe: faltan ${d.missing.toFixed(2)} pt.`:'El contenido cabe en la plantilla nueva sin reducir la fuente.')+' No modifica PDF.';
  }
  input.addEventListener('input',render);render();
 }
 return Object.freeze({status,description,init});
})();
