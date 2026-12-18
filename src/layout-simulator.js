// Laboratorio de distribución exclusivamente para una plantilla ficticia propia.
// No recibe PDFs, contenido extraído, coordenadas de archivos ni genera reglas de edición.
const Layout52 = (()=>{
 const DEMO=Object.freeze({original:100.76,required:107.63,neighbor:42,gap:4});
 function simulate(fieldWidth){
  if(!Number.isFinite(fieldWidth)||fieldWidth<0||fieldWidth>600)return null;
  const {original,required,neighbor,gap}=DEMO;
  // En una plantilla nueva se reserva el ancho necesario antes de escribir el contenido.
  return Object.freeze({fieldWidth,original,required,neighbor,gap,
   initialTotal:original+gap+neighbor,requiredTotal:required+gap+neighbor,
   missing:Math.max(0,required+gap+neighbor-fieldWidth)});
 }
 return Object.freeze({simulate});
})();
