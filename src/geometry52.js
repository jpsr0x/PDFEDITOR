// Geometría de solo lectura: unidades PDF (pt). No concede autorización de escritura.
const Geometry52 = (()=>{
 const valid=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0;
 function measure(original,required,available){
  if(![original,required,available].every(valid)||original===0||available<original) return null;
  const missing=Math.max(0,required-available);
  return Object.freeze({original,required,available,missing,mm:missing*25.4/72,growthPercent:(required-original)/original*100});
 }
 return Object.freeze({measure});
})();
