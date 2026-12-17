// Perfil automático de solo lectura; no concede autorización de escritura.
const Profile53 = (()=>{
 function create(){return {fonts:new Map(),sizes:new Map(),dates:0,excluded:0,invalidOrAmbiguous:0,adaptive:0,maxMissing:0,limits:{},pages:[]};}
 function page(profile,lines,num,bounds,config){
  const fonts=new Set(),sizes=new Set();let dates=0,excluded=0,invalid=0;
  for(const line of lines){
   for(const g of line.glyphs){if(!g.char?.trim())continue;const f=String(g.fontName||'desconocida'),sz=Number(g.size);fonts.add(f);if(Number.isFinite(sz))sizes.add(Math.round(sz*100)/100);}
  }
  // Igual que la selección, contar por posición visual aun si hay varios flujos.
  if(!config.manual)for(const row of mappedRows(lines,true)){
   for(const token of reviewDateParser.tokens(row.text,config.order)){
    if(!token.iso||token.why){invalid++;continue;}
    const [year,month,day]=token.iso.split('-').map(Number);
    if(year!==config.sourceYear||!config.months.includes(month))continue;
    dates++;const p=Calendar51.propose({year,month,day},config.targetYear,config.targetMonth,'strict');if(p.status==='blocked')excluded++;
   }
  }
  for(const f of fonts)profile.fonts.set(f,(profile.fonts.get(f)||0)+1);
  for(const sz of sizes)profile.sizes.set(sz,(profile.sizes.get(sz)||0)+1);
  profile.dates+=dates;profile.excluded+=excluded;profile.invalidOrAmbiguous+=invalid;
  profile.pages.push({page:num,width:bounds[2]-bounds[0],height:bounds[3]-bounds[1],dates,excluded,possible:0,overflow:0,review:0,adaptive:0,maxMissing:0});
 }
 function metric(profile,m){const pg=profile.pages.at(-1);if(m.adaptiveReduction>0){profile.adaptive++;if(pg)pg.adaptive++;}if(pg&&["possible","overflow","review"].includes(m.status))pg[m.status]++;const a=Typography52.assess(m);if(!a)return;profile.maxMissing=Math.max(profile.maxMissing,a.missing);if(pg)pg.maxMissing=Math.max(pg.maxMissing,a.missing);profile.limits[a.limit]=(profile.limits[a.limit]||0)+1;}
 function finish(p){return {...p,fonts:[...p.fonts.keys()],sizes:[...p.sizes.keys()].sort((a,b)=>a-b)};}
 return Object.freeze({create,page,metric,finish});
})();
// La huella vincula la configuración y las entradas exactas de la sesión.
let preparedPlan53=null;
function clearPlan53(){if(preparedPlan53){preparedPlan53.scan.files.clear();preparedPlan53.cache?.clear();}preparedPlan53=null;}
function planCurrent53(entries,pairs){const p=preparedPlan53;return !!p&&p.key===reviewConfig(pairs).key&&entries.length===p.entries.length&&entries.every((e,i)=>e===p.entries[i]);}
function action53(result){if(result.error||result.blocked||result.readPages!==result.pages)return 'preserve';if(result.notes?.some(n=>n.code==='DATE_REFLOW_REVIEW'||n.code==='DATE_FONT_REVIEW')||result.profile?.adaptive||result.overflow||result.review||result.reviewPages||result.profile?.excluded)return 'review';return result.possible?'verify-edit':'review';}
