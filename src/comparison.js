function comparisonBounds(a,b) {
  if (!a || !b) return a||b;
  return a.map((v,i)=>i<2?Math.min(v,b[i]):Math.max(v,b[i]));
}

function renderComparison(doc, point, targetWidth, mupdf, consume) {
  let page, pix, device;
  try {
    page = doc.loadPage(point.page - 1);
    const [l,t,r,b] = page.getBounds();
    const crop = comparisonBounds(point.preview,point.box);
    const pad = crop ? Math.max(16,Math.min(36,crop[3]-crop[1]+12)) : 0;
    const bounds = crop ? [Math.max(l,crop[0]-40),Math.max(t,crop[1]-pad),
      Math.min(r,crop[2]+64),Math.min(b,crop[3]+pad)] : [l,t,r,b];
    const width = Math.max(1,bounds[2]-bounds[0]);
    const displayScale = targetWidth / width;
    const scale = Math.min(Math.max(crop ? 3 : 1.8,displayScale),3200 / Math.max(width,bounds[3]-bounds[1]));
    const pixels = bounds.map((v,i) => i<2 ? Math.floor(v*scale) : Math.ceil(v*scale));
    pix = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB,pixels,true);
    pix.clear(255);
    device = new mupdf.DrawDevice(mupdf.Matrix.identity,pix);
    page.run(device,mupdf.Matrix.scale(scale,scale));
    device.close();
    return consume(pix);
  } finally {device?.destroy(); pix?.destroy(); page?.destroy();}
}

function drawComparison(blobBytes, point, canvas, mupdf, zoom) {
  const doc = mupdf.Document.openDocument(blobBytes,'application/pdf');
  try {
    const width = canvas.parentElement.clientWidth * zoom * Math.min(2,window.devicePixelRatio || 1);
    renderComparison(doc,point,width,mupdf,pix => {
      canvas.width = pix.getWidth();
      canvas.height = pix.getHeight();
      canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(pix.getPixels()),canvas.width,canvas.height),0,0);
    });
  } finally {doc.destroy();}
}

async function addChangeImages(zip, folder, result, reportEntries) {
  const {default:mupdf} = await mupdfModule;
  let before, after;
  try {
    before = mupdf.Document.openDocument(await result.originalFile.arrayBuffer(),'application/pdf');
    after = mupdf.Document.openDocument(await result.blob.arrayBuffer(),'application/pdf');
    for (const [index,edit] of result.edits.entries()) {
      const stem = folder+'/pagina-'+edit.page+'-cambio-'+String(index+1).padStart(3,'0');
      for (const [suffix,doc] of [['antes',before],['despues',after]]) {
        const path = stem+'-'+suffix+'.png';
        const png = renderComparison(doc,edit,960,mupdf,pix=>pix.asPNG().slice());
        zip.file(path,png,{createFolders:true});
        reportEntries.push({path,directory:false});
      }
      if (index % 8 === 0) await yieldToPage();
    }
  } finally {after?.destroy(); before?.destroy();}
}

async function showComparison(entry,result,focus) {
  const dialog = byId('comparison'), select = byId('compareLocation');
  const canvases = ['compareBefore','compareAfter'].map(byId);
  const panels = canvases.map(c=>c.parentElement);
  const zoom = byId('compareZoom');
  zoom.value = '1';
  zoom.disabled = true;
  panels.forEach((panel,i) => {
    panel.onscroll = () => {
      const other = panels[1-i];
      if (other.scrollLeft !== panel.scrollLeft) other.scrollLeft = panel.scrollLeft;
      if (other.scrollTop !== panel.scrollTop) other.scrollTop = panel.scrollTop;
    };
  });
  const message = byId('compareMessage');
  select.replaceChildren();
  select.disabled = true;
  byId('comparePath').textContent = entry.path;
  message.textContent = 'Cargando vista…';
  for (const canvas of canvases) canvas.width = canvas.height = 0;
  const points = [];
  for (let page = 1; page <= result.verification.pageCount; page++) {
    const marked = result.verification.pages.some(note => note.page === page);
    points.push({page,label:'Página '+page+(marked?' · revisar':'')});
    for (const [index, edit] of (result.edits || []).filter(e => e.page === page).entries()) {
      points.push({...edit,label:'Página '+page+' · cambio '+(index+1)});
    }
  }
  if (focus?.box) points.unshift({...focus,label:'Página '+focus.page+' · fecha seleccionada'});
  points.forEach(p => select.add(new Option(p.label)));
  select.selectedIndex = Math.max(0,points.findIndex(p => p.label.includes('revisar')));
  if (!points.some(p => p.label.includes('revisar'))) select.selectedIndex = Math.max(0,points.findIndex(p=>p.box));
  if (focus) select.selectedIndex = focus.box ? 0 : Math.max(0, points.findIndex(p=>p.page===focus.page));
  let active = true;
  dialog.addEventListener('close',() => {
    active = false; select.onchange = null;
    zoom.onchange = null;
    panels.forEach(panel=>panel.onscroll=null);
    for (const canvas of canvases) canvas.width = canvas.height = 0;
  },{once:true});
  dialog.showModal();
  try {
    const buffers = await Promise.all([result.originalFile.arrayBuffer(),result.blob.arrayBuffer()]);
    const {default:mupdf} = await mupdfModule;
    if (!active) return;
    const render = (keepCenter=false) => {
      try {
        const panel = panels[0];
        const centerX = (panel.scrollLeft + panel.clientWidth/2) / Math.max(1,panel.scrollWidth);
        const centerY = (panel.scrollTop + panel.clientHeight/2) / Math.max(1,panel.scrollHeight);
        const factor = Number(zoom.value);
        canvases.forEach((c,i) => {
          c.style.width = (factor*100)+'%';
          drawComparison(buffers[i],points[select.selectedIndex],c,mupdf,factor);
        });
        panels.forEach(p=>p.scrollTo(keepCenter ? centerX*p.scrollWidth-p.clientWidth/2 : 0,
          keepCenter ? centerY*p.scrollHeight-p.clientHeight/2 : 0));
        message.textContent = '';
      } catch {message.textContent = 'No se pudo mostrar esta página.'; canvases.forEach(c=>c.width=0);}
    };
    select.onchange = () => render();
    zoom.onchange = () => render(true);
    zoom.disabled = false;
    select.disabled = false;
    render();
  } catch {if (active) message.textContent = 'No se pudo abrir la comparación.';}
}
