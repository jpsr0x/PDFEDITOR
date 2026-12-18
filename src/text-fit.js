// Política de ajuste tipográfico. Sin modificar reglas de calendario ni mover vecinos.
// Adaptativo usa los controles de escritura y verificación del modo fiel.
const Fit54 = (()=>{
 const limits=Object.freeze([0,3,5,8,10]);
 function mode(){return byId('preserveOriginalDesign')?.checked===false?'flexible':byId('fitMode54')?.value==='adaptive'?'adaptive':'faithful';}
 function limit(){const raw=byId('fitLimit54')?.value;const n=raw===''||raw==null?8:Number(raw);return limits.includes(n)?n:0;}
 function eligible(run){
  // Solo texto ordinario de reglas manuales. No ampliar el alcance de fechas,
  // cifras, OCR, contornos, ni permitir sustituciones parciales de palabras.
  return mode()==='adaptive'&&byId('ruleBlock')?.value==='manual'&&
   typeof run.source==='string'&&typeof run.text==='string'&&
   /\p{L}/u.test(run.source)&&/\p{L}/u.test(run.text)&&!/[\p{N}]/u.test(run.source+run.text)&&
   !dateLike45(run.source)&&!dateLike45(run.text)&&!run.background&&!run.adjacentWord&&
   run.glyphs?.length>0&&run.direction?.[0]>.999&&Math.abs(run.direction[1])<.001&&
   runTypographyIsUniform(run);
 }
 function plan(natural,room,size,maxReduction){
  if(![natural,room,size,maxReduction].every(Number.isFinite)||natural<=0||room<=0||size<=0||!limits.includes(maxReduction))return null;
  if(natural<=room)return {x:1,y:1,aspect:1,reduction:0};
  // Reducción uniforme: preserva proporción de glifos. No se amplían textos.
  const scale=room/natural,reduction=(1-scale)*100;
  if(reduction>maxReduction+1e-8||size*scale<8-1e-8)return null;
  return {x:scale,y:scale,aspect:1,reduction};
 }
 function candidate(run,natural,room,sameFont){return sameFont&&eligible(run)?plan(natural,room,run.style.size,limit()):null;}
 return Object.freeze({mode,limit,plan,candidate});
})();
