async function downloadDiagnosticPdf() {
  if (busy || (!output && !importIssues.length)) return;
  const status = byId('reportStatus');
  setBusy(true);
  try {
    showMessage(status,'Preparando el informe…');
    await yieldToPage();
    const report = await boundReport45();
    const bytes = await createDiagnosticPdf(report);
    download(new Blob([bytes],{type:'application/pdf'}), 'Informe-PDF-' + (report.reportId || 'importacion') + '.pdf');
    showMessage(status,'');
  } catch {
    showMessage(status,'No se pudo generar el PDF. Comprueba que se haya cargado la biblioteca PDF o descarga el JSON.',true);
  } finally {
    setBusy(false);
  }
}

// Only these fixed descriptions and technical counts can enter the PDF.
const reportReasons = new Map(Object.entries({
  EVOLUTION_DETAIL_CHECK:['Revisión de fechas pendiente','Compara la fecha del documento con la registrada en el informe.'],
  INVALID_CALENDAR_DATE:['Fecha inválida o incompleta','Comprueba el día, el mes, el año y el día de la semana en el original.'],
  HISTORICAL_DATE_REVIEW:['Referencia protegida','Consulta Registros anteriores en Revisión de fechas. El programa conserva estas fechas.'],
  TARGET_DAY_UNAVAILABLE:['Día sin equivalente en el mes de destino','Se conservó la fecha original. Comprueba el día antes de indicar un destino manual.'],
  EVOLUTION_OUTSIDE_TARGET:['Fecha fuera del mes o año de destino','Compara la fecha o el período con el destino elegido.'],
  EVOLUTION_OUTSIDE_OCTOBER:['Fecha fuera de octubre','Compara la fecha o el período con los meses seleccionados.'],
  EVOLUTION_OUTSIDE_SEPTEMBER:['Fecha fuera de septiembre','Compara la fecha o el período con los meses seleccionados.'],
  EVOLUTION_DATE_AMBIGUOUS:['Fecha ambigua','Confirma si el día aparece antes o después del mes.'],
  EVOLUTION_AUDIT_INCOMPLETE:['Comprobación final incompleta','Comprueba las fechas y los períodos en el PDF de salida.'],
  MIXED_IMAGE_REVIEW:['Imagen con posible texto','Examina la imagen en la vista Antes y después.'],
  OUTLINES_INVISIBLE:['El cambio no aparece en la página','Se descartó la copia porque solo cambió la capa de texto.'],
  OUTLINES_REVIEW:['Texto con contornos independientes','Se conserva el original porque no se pudieron aislar las dos capas.'],
  DESBORDE:['Texto sin espacio suficiente','Se conserva el PDF sin reducir el tamaño ni invadir contenido vecino.'],
  HIDDEN_TEXT_BLOCK:['Capa de texto invisible','No se modifica una capa invisible de OCR automáticamente.'],
  GLIFO_NO_VISIBLE:['Glifo sin tinta','La extracción no garantiza que el glifo se dibuje. Se conserva el original.'],
  FUENTE_NO_VERIFICADA:['Glifo no verificable','No se confirmó la representación del glifo real.'],
  STRUCTURE_CHANGED:['Estructura modificada','Cambió una caja, enlace, marcador, anotación o campo.'],
  PARTIAL_EDIT_BLOCK:['Edición parcial bloqueada','El archivo completo conserva la entrada.'],
  ENCRYPTED_BLOCK:['PDF cifrado','No se altera automáticamente.'],
  READING_ORDER_REVIEW:['Orden de lectura distinto','El texto es seleccionable pero su orden interno requiere revisión.'],
  TEXT_GAP_REVIEW:['Hueco tras el reemplazo','Comprueba el espaciado sin deformar el texto.'],
  NARROW_TEXT_REVIEW:['Poco espacio para el texto','Comprueba la legibilidad del reemplazo.'],
  TYPOGRAPHY_CHANGED:['No se pudo conservar el estilo','Se conservó el original. Verifica la fuente, el tamaño y el color.'],
  FONT_REVIEW_47:['Fuente compatible seleccionada','Revisa el aspecto de las cifras en Antes y después. El original se conserva por separado.'],
  FONT_MISSING_47:['Fuente original incompleta','La fuente no contiene todos los caracteres necesarios. El modo fiel conserva el original para revisión.'],
  MIXED_TYPOGRAPHY_REVIEW:['El texto mezcla estilos tipográficos','Comprueba manualmente la fuente, el tamaño y el color antes de editar.'],
  SCAN_REQUIRES_RETOUCH:['Escaneo conservado sin modificar','Comprueba la lectura OCR de la imagen en Revisión de fechas.'],
  NARROW_DATE_REVIEW:['Poco espacio para la fecha','Amplía la vista y comprueba que las letras se lean completas.'],
  SCAN_NOT_CHECKED:['Escaneo sin OCR','Comprueba la página escaneada o activa el reconocimiento de texto.'],
  OCR_VISUAL_REVIEW:['Texto reconocido por OCR','Compara las cifras reconocidas con la imagen original.'],
  OCR_FAILED:['Falló el reconocimiento de texto','Revisa el escaneo y comprueba que se cargue el motor OCR.'],
  AMBIGUOUS_REPLACEMENT:['Reglas contradictorias','Deja un solo destino para cada texto de búsqueda.'],
  UNSAFE_TEXT_REMOVAL:['No se pudo retirar el texto con seguridad','Comprueba la posición de los caracteres en el original.'],
  PAGE_LAYOUT_CHANGED:['Cambió el diseño de la página','El programa descartó la edición para proteger el diseño.'],
  PAGE_COUNT_CHANGED:['Cambió el número de páginas','El programa descartó la edición. Comprueba el original.'],
  REPLACEMENT_TEXT_MISSING:['Falta el texto de destino','El programa descartó la edición. Revisa el formato del texto.'],
  OTHER_TEXT_OR_OLD_GLYPHS_PRESENT:['Texto anterior o cambios fuera del texto','El programa descartó la edición. Revisa el texto cercano.'],
  PIXELS_OUTSIDE_TARGET_CHANGED:['Diferencia visual fuera del área editada','El programa descartó la edición para proteger el resto de la página.'],
  VERIFICATION_FAILED:['No se pudo verificar la edición','Se conservó el original. Comprueba que el PDF se abra correctamente.'],
  BROWSER_PATH_ERROR:['El navegador no pudo leer la ruta','Prueba a importar la carpeta o un ZIP.'],
  FILE_READ_ERROR:['No se pudo leer el archivo','Vuelve a seleccionar el archivo o la carpeta.'],
  PDF_ENGINE_UNAVAILABLE:['Motor de PDF no disponible','Comprueba la conexión y vuelve a cargar el programa.'],
  PREFLIGHT_INCOMPLETE:['Preanálisis incompleto','Se conservó el original. Comprueba que todas las páginas se puedan leer.'],
  PROCESSING_FAILED:['Error al procesar el PDF','Comprueba que el archivo se abra y no esté protegido.'],
  NO_PDFS_FOUND:['Sin PDF en la entrada','Comprueba el contenido de la carpeta o archivo comprimido.'],
  DUPLICATE_PATH:['Ruta duplicada','Se omitió una entrada. Comprueba si ya estaba en el lote.'],
  IMPORT_FAILED:['Error de importación','Comprueba el formato y las restricciones de acceso.'],
  ARCHIVE_LIMIT:['Se excedió un límite de ZIP o RAR','Divide el lote en archivos más pequeños y vuelve a importar.'],
  ZIP_SOURCE_READ_FAILED:['No se pudo leer un archivo del ZIP','Comprueba el acceso a los archivos originales.'],
  ZIP_INTEGRITY_FAILED:['El ZIP no superó la comprobación de integridad','Vuelve a generar el archivo comprimido.'],
  ZIP_STRUCTURE_MISMATCH:['La estructura del ZIP no coincide','Comprueba las carpetas y vuelve a generar el ZIP.'],
  ZIP_BUILD_FAILED:['No se pudo generar el ZIP','Prueba a descargar los grupos por separado.'],
  UNMATCHED:['Sin coincidencias','Comprueba las reglas y si el documento ya tiene las fechas deseadas.'],
  UNKNOWN:['Revisión pendiente','Consulta el detalle de este resultado en la aplicación.']
}));

for(const [code,text] of Object.entries(blockCodes))reportReasons.set(code,text);
function reportGroup(d) {
  if (['changed','unmatched','blocked','review','error'].includes(d.group)) return d.group;
  // Older anonymous JSON reports only recorded the verification status.
  if (d.status==='verified') return 'changed';
  if (d.status==='unchanged') return 'unmatched';
  if (d.status==='review') return 'review';
  return d.issues.some(i=>['PREFLIGHT_INCOMPLETE','PROCESSING_FAILED','BROWSER_PATH_ERROR','PDF_ENGINE_UNAVAILABLE','FILE_READ_ERROR'].includes(i.code))
    ? 'error' : 'blocked';
}

function reportRanges(values) {
  const sorted = [...values].sort((a,b)=>a-b);
  const ranges = [];
  for (let i=0; i<sorted.length; i++) {
    const start = sorted[i];
    while (sorted[i+1]===sorted[i]+1) i++;
    ranges.push(start===sorted[i]?String(start):start+'-'+sorted[i]);
  }
  return ranges.join(', ') || 'General';
}

async function createDiagnosticPdf(report) {
  const {PDFDocument,StandardFonts,rgb}=PDFLib;
  const pdf=await PDFDocument.create();
  pdf.setTitle('Informe de revisión de PDF');
  pdf.setAuthor('Revisión local');
  pdf.setCreator('Buscar y reemplazar en PDF');
  const regular=await pdf.embedFont(StandardFonts.Helvetica);
  const bold=await pdf.embedFont(StandardFonts.HelveticaBold);
  const W=595.28,H=841.89,X=36,R=W-X,B=H-58,inner=R-X;
  const ink='173735', teal='126353', mint='E5F4EE', grey='4D6665', muted='F1F5F4', white='FFFFFF';
  const amber='91520B', red='A13530', blue='345987';
  const color=hex=>rgb(...hex.match(/../g).map(x=>parseInt(x,16)/255));
  const num=n=>Number.isSafeInteger(n)&&n>=0?n:0;
  const fmt=n=>String(num(n)).replace(/\B(?=(\d{3})+(?!\d))/g,'.');
  const id=/^[A-F0-9]{8}$/.test(report.reportId || '') ? 'LOTE '+report.reportId : 'INFORME ANÓNIMO';
  let page,y;
  function box(x,t,w,h,c) {
    if (w>0) page.drawRectangle({x,y:H-t-h,width:w,height:h,color:color(c)});
  }
  function text(value,x,t,size=10,c=ink,strong=false,right=false) {
    const font=strong?bold:regular;
    const s=String(value);
    page.drawText(s,{x:x-(right?font.widthOfTextAtSize(s,size):0),y:H-t-size,size,font,color:color(c)});
  }
  function wrap(s,width,font=regular,size=10) {
    const lines=[];
    let line='';
    for (const word of s.split(' ')) {
      const test=line?line+' '+word:word;
      if (line && font.widthOfTextAtSize(test,size)>width) {lines.push(line);line=word;}
      else line=test;
    }
    return [...lines,line];
  }
  function start(title,cover=false) {
    page=pdf.addPage([W,H]);
    box(0,0,W,cover?112:79,ink);
    box(X,23,18,3,'82D9B4');
    text('CONTROL DE PDF',X+26,18,9,'A2E1C9',true);
    text(id,R,18,9,'CBEFE0',true,true);
    text(title,X,cover?39:35,cover?26:20,white,true);
    y=cover?131:96;
  }
  const docs=report.documents;
  const groups={changed:[],review:[],blocked:[],error:[],unmatched:[]};
  const byReason=new Map();
  const reasons=new Map();
  const general=new Map();
  const lookup=code=>reportReasons.get(code)||reportReasons.get('UNKNOWN');
  let changes=0,applied=0;
  for (const d of docs) {
    const group=reportGroup(d);
    groups[group].push(d);
    changes+=num(d.appliedReplacements);
    if (d.appliedReplacements||d.alignedBlocks) applied++;
    const map=new Map();
    for (const note of d.issues) {
      const code=reportReasons.has(note.code)?note.code:'UNKNOWN';
      if (!map.has(code)) map.set(code,new Set());
      if (num(note.page)) map.get(code).add(note.page);
    }
    if (!map.size && group!=='changed') map.set(group==='unmatched'?'UNMATCHED':'UNKNOWN',new Set());
    if (group!=='unmatched' && group!=='changed') for (const code of map.keys())
      byReason.set(code,(byReason.get(code)||0)+1);
    reasons.set(d,map);
  }
  for (const code of report.importIssues) general.set(code,(general.get(code)||0)+1);
  if (report.zipStatus==='failed') general.set(report.zipIssue||'ZIP_BUILD_FAILED',1);
  const selected=String(report.ruleBlock).split(',').map(Number).filter(m=>m>=1&&m<=12);
  const origin=report.ruleBlock==='manual'?'Lista manual':selected.map(m=>monthNames[m-1].slice(0,3)).join(', ')||'Sin selección';
  const target=monthNames[report.targetMonth-1];
  const order={dmy:'día/mes/año',mdy:'mes/día/año',auto:'orden automático'}[report.dateOrder];
  const scopeText=[origin+' · '+(report.sourceYear||'sin año'), 'Destino · '+target+' de '+(report.targetYear||'año sin definir'),order].filter(Boolean).join('    |    ');
  start('Informe de revisión',true);
  text(scopeText,X,82,Math.min(9.5,inner/regular.widthOfTextAtSize(scopeText,1)),'D9ECE6');
  const stats=[['PDF PROCESADOS',docs.length],['PDF CON CAMBIOS',applied],['REEMPLAZOS',changes]];
  const adjusted=docs.reduce((n,d)=>n+num(d.alignedBlocks),0);
  if(adjusted)stats.push(['BLOQUES ALINEADOS',adjusted]);
  const card=(inner-8*(stats.length-1))/stats.length;
  stats.forEach(([label,n],i)=>{
    const x=X+i*(card+8);
    box(x,y,card,67,i===0?mint:muted);
    text(label,x+13,y+11,8.7,grey,true);
    text(fmt(n),x+13,y+24,23,i===0?teal:ink,true);
  });
  const reviewChanged=groups.review.filter(d=>d.appliedReplacements||d.alignedBlocks).length;
  const summary=[
    ['Modificados y verificados',groups.changed.length,teal],
    ['Para revisión',groups.review.length,amber],
    ['Sin coincidencias',groups.unmatched.length,blue],
    ['Bloqueados por verificación o reglas',groups.blocked.length,'A64628'],
    ['Con error de lectura o procesamiento',groups.error.length,red]
  ];
  text('Resultado del lote',X,220,15,ink,true);
  text('PDF',R,224,9,grey,true,true);
  let x=X;
  box(X,249,inner,9,muted);
  for (const [,n,c] of summary) {
    const w=inner*n/(docs.length||1);
    box(x,249,w,9,c);
    x+=w;
  }
  y=270;
  for(const [label,n,c] of summary) {
    box(X,y+4,7,7,c);
    text(label,X+17,y,10.5,ink,true);
    if (label==='Para revisión' && n) text(fmt(reviewChanged)+' con cambios   /   '+fmt(n-reviewChanged)+' sin cambios',X+177,y,9.5,grey);
    text(fmt(n),R,y,10.5,c,true,true);
    y+=23;
  }
  box(X,394,inner,1,'D9E4DF');
  text('Motivos de revisión y bloqueo',X,411,15,ink,true);
  const ranking=[...byReason].sort((a,b)=>b[1]-a[1]);
  if (ranking.length) {
    text('Cada cifra cuenta PDF distintos. Un mismo PDF puede tener varios avisos.',X,436,9.5,grey);
    y=461;
    for(const [code,n] of ranking.slice(0,4)) {
      text(lookup(code)[0],X,y,10);
      box(X+300,y+4,172,6,muted);
      box(X+300,y+4,172*n/ranking[0][1],6,'D29444');
      text(fmt(n),R,y,10,amber,true,true);
      y+=22;
    }
    if(ranking.length>4) text('El detalle incluye los demás motivos.',X,y,9,grey);
  } else text(docs.length?'No se registraron avisos de revisión, bloqueos ni errores en los PDF.':'Aún no hay PDF procesados. Revisa la importación.',X,441,10,grey);
  const zip=report.zipStatus==='verified'?'Verificado':report.zipStatus==='failed'?'Falló la exportación':'Sin generar';
  box(X,571,inner,78,muted);
  text('IMPORTACIÓN',X+13,583,8.6,grey,true);
  text('ZIP COMPLETO',X+inner*.65,583,8.6,grey,true);
  const inputCount=report.importIssues.length;
  text(inputCount?fmt(inputCount)+(inputCount===1?' aviso de entrada':' avisos de entrada'):'Sin avisos registrados',X+13,599,11,inputCount?amber:ink,true);
  text(zip,X+inner*.65,599,11,report.zipStatus==='failed'?red:ink,true);
  text(general.size?lookup(general.keys().next().value)[0]+'  ·  Consulta el detalle en la página 2.':'El estado del ZIP completo se actualiza al generar una nueva descarga.',X+13,623,9.4,grey);
  const log5=docs.filter(d=>d.rule5);
  if(log5.length){
    const count=s=>log5.filter(d=>d.rule5.status===s).length;
    text('Regla 5    /    '+rvNum(log5.length,'comprobado','comprobados')+'    /    '+rvNum(count('repaired'),'reparado','reparados')+'    /    '+rvNum(count('reverted'),'revertido','revertidos')+'    /    '+rvNum(count('pending'),'pendiente','pendientes'),X,654,9,teal,true);
  }
  const hasDetails=docs.length>groups.changed.length||general.size;
  box(X,669,inner,104,mint);
  box(X,669,4,104,teal);
  text(docs.length?'Cómo ubicar cada PDF':'Antes de procesar',X+16,683,12,teal,true);
  const help=report.schemaVersion===2&&docs.length?'En Resultados, abre Opciones y revisión manual. Para localizar un PDF, escribe su número. Para retomar este informe, carga las mismas copias y reglas, y pulsa Leer informe PDF o JSON.':!docs.length?'Revisa los avisos de importación y vuelve a cargar los archivos necesarios.':
    report.reportId?'En Resultados, confirma que el lote coincida. Escribe el número del PDF en el buscador y pulsa Localizar. La página mostrará la ruta y las opciones disponibles.':
    'Busca el número del PDF al principio de cada resultado en el lote original. La numeración puede cambiar al volver a importar la carpeta.';
  wrap(help,inner-32).forEach((line,i)=>text(line,X+16,705+14*i,10));
  text(hasDetails?'En las siguientes páginas se detallan los avisos y los PDF sin coincidencias.':'Todos los PDF del lote figuran como modificados y verificados.',X+16,748,9.5,teal,true);

  // Keep each reason with its page numbers, including long lists across page breaks.
  function detailPage() { start('Detalle de resultados'); }
  if (general.size) {
    detailPage();
    text('Avisos del lote',X,y,14,ink,true);
    y+=27;
    for (const [code,count] of general) {
      if (y+52>B) detailPage();
      const [reason,action]=lookup(code);
      box(X,y,inner,44,'FEF4E4');
      text(reason+(count>1?' ('+fmt(count)+')':''),X+10,y+6,10.5,amber,true);
      text(action,X+10,y+23,9.5);
      y+=50;
    }
    y+=7;
  } else if (hasDetails) detailPage();
  const sections=[
    ['Errores de lectura o procesamiento',groups.error,red],
    ['Bloqueados por verificación o reglas',groups.blocked,red],
    ['Para revisión sin cambios',groups.review.filter(d=>!d.appliedReplacements&&!d.alignedBlocks),amber],
    ['Para revisión con cambios',groups.review.filter(d=>d.appliedReplacements||d.alignedBlocks),amber],
    ['Sin coincidencias',groups.unmatched,blue]
  ];
  for (const [title,list,c] of sections) {
    if (!list.length) continue;
    function heading(more) {
      text(title+(more?' (continuación)':''),X,y,13,c,true);
      text(fmt(list.length)+' PDF',R,y+2,10,c,true,true);
      y+=23;
      box(X,y,inner,21,ink);
      for(const [label,offset] of [['N.º PDF',9],['PÁGINAS',67],['MOTIVO Y SIGUIENTE PASO',164]])
        text(label,X+offset,y+6,8.4,white,true);
      text('CAMBIOS',R-9,y+6,8.4,white,true,true);
      y+=21;
    }
    let stripe=0;
    for (const d of list) {
      const rows=[];
      for (const [code,values] of reasons.get(d)) {
        const [reason,action]=lookup(code);
        const lines=wrap(reportRanges(values),88,regular,9.2);
        const advice=wrap(action,289,regular,9.1);
        for(let offset=0;offset<lines.length;offset+=10){
          const pages=lines.slice(offset,offset+10);
          rows.push({reason,advice,pages,h:13+Math.max(14+advice.length*11,pages.length*11)});
        }
      }
      const totalHeight=rows.reduce((sum,row)=>sum+row.h,0);
      if (!stripe) {
        if (y+44+(totalHeight<=B-140?totalHeight:rows[0].h)>B) detailPage();
        heading(false);
      } else if(y+totalHeight>B && totalHeight<=B-140) {detailPage();heading(true);}
      for (const {reason,advice,pages,h} of rows) {
        if(y+h>B){detailPage();heading(true);}
        if(stripe%2===0)box(X,y,inner,h,muted);
        text(num(d.document),X+9,y+7,10,teal,true);
        pages.forEach((s,i)=>text(s,X+67,y+7+11*i,9.2));
        text(reason,X+164,y+6,9.8,ink,true);
        advice.forEach((s,i)=>text(s,X+164,y+20+i*11,9.1,grey));
        text(fmt(num(d.appliedReplacements)+num(d.alignedBlocks)),R-10,y+7,10,ink,true,true);
        y+=h;
      }
      stripe++;
    }
    y+=16;
  }
  let first5=true;
  for(const d of log5){
    const log=d.rule5;
    if(log.status==='checked')continue;
    const final5={repaired:'Reparado',reverted:'Copia descartada',pending:'Para revisión'}[log.status];
    for(const f of log.findings){
      const lines5=wrap(lookup(f.code)[0],inner-242,regular,9.4);
      const height=14+12*lines5.length;
      if(first5||y+height>B){
        first5=false;
        start('Regla 5 · Autorreparación');
        text('Cada fila identifica el motivo del ajuste y el resultado de la comprobación posterior.',X,y,10,grey);
        y+=24;
        box(X,y,inner,23,ink);
        for(const [label,offset] of [['PDF',8],['PÁG.',64],['RESULTADO',120],['MOTIVO',230]])text(label,X+offset,y+6,9,white,true);
        y+=23;
      }
      text(num(d.document),X+8,y+7,9.4,teal,true);
      text(num(f.page)||'General',X+64,y+7,9.4,grey);
      text(final5,X+120,y+7,9.4,log.status==='repaired'?teal:amber,true);
      lines5.forEach((line,j)=>text(line,X+230,y+7+12*j,9.4,ink));
      y+=height;box(X,y-1,inner,1,muted);
    }
  }
  const pages=pdf.getPages();
  pages.forEach((p,i)=>{
    page=p;
    box(X,H-43,inner,1,'D6E3DF');
    text(i?'Cambios por PDF, sin sumar filas repetidas.  General = sin página específica.':'Informe anónimo   /   Sin nombres, rutas, imágenes ni contenido de los PDF.',X,H-31,8.5,grey);
    text('Página '+(i+1)+' de '+pages.length,R,H-32,9,teal,true,true);
  });
  if(report.schemaVersion===2)await pdf.attach(new TextEncoder().encode(JSON.stringify(report)),reportFile45,{mimeType:'application/json',description:'Diagnóstico técnico para la Regla 5'});
  return pdf.save();
}
