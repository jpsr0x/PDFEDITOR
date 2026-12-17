"""Prueba el arranque modular mediante URL Blob locales, sin red externa."""
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZIP_DEFLATED
from playwright.sync_api import sync_playwright
import fitz, json, hashlib, sys, time
root=Path(__file__).resolve().parents[1];sys.path.insert(0,str(root))
from build_linked import build_linked
count=int(sys.argv[1]) if len(sys.argv)>1 else 100
assert 4<=count<=2000
with TemporaryDirectory() as tmp:
 tmp=Path(tmp);app=tmp/'portable';build_linked(app);source=tmp/'synthetic.zip';original={};types={}
 for i in range(count):
  kind=('free','near','barrier','edge')[i%4];name=f'grupo-{i//10:03d}/ejemplo-{i%10:02d}.pdf';original[name]=(root/'tests/fixtures'/f'clearance-{kind}.pdf').read_bytes();types[name]=kind
 with ZipFile(source,'w',ZIP_DEFLATED) as z:
  for name,data in original.items():z.writestr(name,data)
 sha=hashlib.sha256(source.read_bytes()).hexdigest()
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True)
  page=b.new_page(offline=True);errors=[];external=[];requests=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('request',lambda r:external.append(r.url) if r.url.startswith(('http:','https:')) else None);downloads=[];page.on('download',lambda d:downloads.append(d.suggested_filename))
  def boot(target,missing=False):
   html=(app/'index.html').read_text();requests=[]
   for module in ('calendario','ajuste','perfil','geometria','tipografia','distribucion','verificacion','recursos','coordinador','monitor','bibliotecas','motor-pdf'):
    name=f'./motores/{module}.js';source_code=(app/'motores'/f'{module}.js').read_text()
    url=target.evaluate("code=>URL.createObjectURL(new Blob([code],{type:'application/javascript'}))",source_code)
    if missing and module=='coordinador':target.evaluate('url=>URL.revokeObjectURL(url)',url)
    html=html.replace('src="'+name+'"','src="'+url+'"');requests.append(name)
   target.set_content(html,wait_until='domcontentloaded',timeout=60000)
   return requests
  requests=boot(page)
  assert page.evaluate("typeof runBatch==='function' && document.querySelectorAll('script[src]').length===0 && byId('boot50').hidden")
  assert len(requests)==12,requests
  page.set_input_files('#fileInput',str(source));page.wait_for_function(f'!busy && entriesNow().filter(e=>!e.directory&&isPdf(e.path)).length==={count}',timeout=60000)
  page.fill('.findBox','ID');page.fill('.replBox','INVENTARIO NUEVO')
  page.locator('#preserveOriginalDesign').evaluate('(el)=>{el.checked=true;el.dispatchEvent(new Event("change"));}')
  # Cancelación durante una operación real. Una espera artificial hace reproducible el clic.
  page.evaluate("window.savedPreflight50=preflightFile49;preflightFile49=async(...args)=>{await new Promise(r=>setTimeout(r,100));return savedPreflight50(...args)};void 0")
  page.click('#previewBatchBtn');page.wait_for_function("activeFlow50?.snapshot().stage==='preflight'");page.click('#cancel50');page.wait_for_function('!busy&&activeFlow50===null')
  page.click('#health50 > summary')
  assert page.locator('#healthStage50').inner_text()=='Cancelado';assert page.evaluate('output===null')
  page.evaluate('preflightFile49=savedPreflight50;void 0');page.evaluate("byId('zip46').checked=true")
  # Cancelación durante edición: no exportar un lote incompleto.
  page.evaluate("window.savedProcess50=processFile;processFile=async(...args)=>{await new Promise(r=>setTimeout(r,100));return savedProcess50(...args)};void 0")
  page.click('#previewBatchBtn');page.wait_for_function('!busy && preparedPlan53!==null',timeout=120000)
  page.click('#runBtn');page.wait_for_function("activeFlow50?.snapshot().stage==='edit'",timeout=120000);page.click('#cancel50');page.wait_for_function('!busy&&activeFlow50===null',timeout=60000);assert page.locator('#healthStage50').inner_text()=='Cancelado';assert page.evaluate('output===null && activePreflightCache49===null');assert not downloads
  page.evaluate('processFile=savedProcess50;void 0')
  # Un lote nuevo no hereda la cancelación ni la caché del anterior.
  page.click('#previewBatchBtn');page.wait_for_function('!busy && preparedPlan53!==null',timeout=120000)
  start=time.monotonic()
  with page.expect_download(timeout=240000) as download:page.click('#runBtn')
  page.wait_for_function('!busy&&output!==null',timeout=240000)
  assert page.evaluate("output.zipStatus==='verified' && output.preflightCache.glyphs===0 && activeFlow50===null")
  assert page.locator('#healthStage50').inner_text()=='Finalizado'
  free=(count+3)//4;blocked=count-free
  assert f'Verificados con cambios: {free}' in page.locator('#healthResults50').inner_text()
  with ZipFile(download.value.path()) as z:
   assert z.testzip() is None;assert {n for n in z.namelist() if n.lower().endswith('.pdf')}==set(original)
   for name in original:
    data=z.read(name)
    if types[name]!='free':assert data==original[name]
    else:
     assert data!=original[name]
     with fitz.open(stream=data,filetype='pdf') as doc:assert len(doc)==1 and 'INVENTARIO NUEVO' in doc[0].get_text() and 'ID' not in doc[0].get_text()
  assert hashlib.sha256(source.read_bytes()).hexdigest()==sha
  seconds=round(time.monotonic()-start,2)
  # Exportación manual: monitor y ZIP comprobados sin iniciar otra edición.
  page.evaluate("window.showSaveFilePicker=undefined;void 0")
  page.evaluate('downloadBatch()');page.wait_for_function('!busy&&activeFlow50===null',timeout=120000)
  assert 'Exportación de resultados previos' in page.locator('#healthStats50').inner_text()
  assert 'ZIP: verificado' in page.locator('#healthResults50').inner_text()
  assert page.locator('#zipReady').is_visible()
  # Guardar aplicación produce un HTML sin referencias externas.
  with page.expect_download(timeout=30000) as export:page.click('#downloadToolBtn')
  standalone=Path(export.value.path()).read_text();assert '<script src=' not in standalone
  # Se prueba el documento descargado en una página nueva para no redeclarar variables.
  new=b.new_page(offline=True);newerr=[];new.on('pageerror',lambda e:newerr.append(str(e)));new.set_content(standalone,wait_until='domcontentloaded',timeout=60000);assert new.evaluate("typeof runBatch==='function' && typeof createFlow50==='function'");assert not newerr,newerr
  # Verificar aviso visible cuando falta un módulo (en un contexto de navegación nuevo).
  broken=b.new_page(offline=True);boot(broken,missing=True);assert broken.locator('#boot50').is_visible();assert broken.evaluate("typeof runBatch==='undefined'")
  assert not errors,errors;assert not external,external
  print(json.dumps({'PDF':count,'verificados_con_cambios':free,'bloqueados_byte_a_byte':blocked,'cancelacion_preanalisis':True,'cancelacion_edicion':True,'reinicio':True,'ZIP_CRC':True,'exportacion_manual':True,'HTML_guardado_reabierto':True,'modulo_ausente':True,'errores_JS':len(errors),'solicitudes_externas':len(external),'segundos_edicion_exportacion':seconds}))
  b.close()
