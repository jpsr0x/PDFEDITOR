"""Carga de ZIP y salida real, N documentos ficticios (100 por defecto); sin datos clínicos."""
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZIP_DEFLATED
from playwright.sync_api import sync_playwright
from browser_support import chromium_path
import fitz, time, json, hashlib, sys
count=int(sys.argv[1]) if len(sys.argv)>1 else 100
assert 1<=count<=2000
free=(count+3)//4;blocked=count-free
root=Path(__file__).resolve().parents[1]
app=root/'Editor PDF 5.5.1.html'
with TemporaryDirectory() as tmp:
 tmp=Path(tmp); source=tmp/'synthetic-100.zip'; original={}; types={}
 for idx in range(count):
  kind=('free','near','barrier','edge')[idx%4]
  name=f'grupo-{idx//10:02d}/ejemplo-{idx%10:02d}.pdf'
  original[name]=(root/'tests/fixtures'/f'clearance-{kind}.pdf').read_bytes();types[name]=kind
 with ZipFile(source,'w',ZIP_DEFLATED) as z:
  for name,data in original.items():z.writestr(name,data)
 digest=hashlib.sha256(source.read_bytes()).hexdigest()
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=chromium_path(),headless=True)
  page=b.new_page(offline=True);errs=[];page.on('pageerror',lambda e:errs.append(str(e)))
  page.set_content(app.read_text(),wait_until='domcontentloaded',timeout=60000)
  page.evaluate("byId('zip46').checked=true")
  page.set_input_files('#fileInput',str(source));page.wait_for_function('!busy && entriesNow().filter(e=>!e.directory&&isPdf(e.path)).length==='+str(count),timeout=60000)
  page.fill('.findBox','ID');page.fill('.replBox','INVENTARIO NUEVO')
  page.locator('#preserveOriginalDesign').evaluate('(el)=>{el.checked=true;el.dispatchEvent(new Event("change"));}')
  start=time.monotonic()
  page.click('#previewBatchBtn');page.wait_for_function('!busy && preparedPlan53!==null',timeout=120000)
  with page.expect_download(timeout=240000) as d:page.click('#runBtn')
  page.wait_for_function('!busy&&output!==null',timeout=240000)
  page.click('#previewBatchSummary')
  summary=page.locator('#stats55').inner_text()
  assert f'{count}/{count} páginas leídas' in summary and f'{free} ajustes posibles' in summary and f'{blocked} desbordamientos' in summary,summary
  assert page.evaluate('output.zipStatus')=='verified'
  states=page.evaluate('Array.from(output.results.values(),r=>({matches:r.matches,status:r.verification.status}))')
  assert len(states)==count and sum(r['matches'] for r in states)==free
  assert sum(r['status']=='failed' for r in states)==blocked
  assert not errs,errs
  with ZipFile(d.value.path()) as z:
   assert z.testzip() is None
   names=[n for n in z.namelist() if n.lower().endswith('.pdf')];assert set(names)==set(original)
   for name in names:
    data=z.read(name)
    if types[name]!='free':assert data==original[name]
    else:
     assert data!=original[name]
     with fitz.open(stream=data,filetype='pdf') as doc:
      assert len(doc)==1 and 'INVENTARIO NUEVO' in doc[0].get_text() and 'ID' not in doc[0].get_text()
  assert hashlib.sha256(source.read_bytes()).hexdigest()==digest
  b.close()
  print(json.dumps({'documents':count,'pages':count,'modified_verified':free,'blocked_byte_identical':blocked,'zip_crc':'ok','javascript_errors':len(errs),'source_sha256':'unchanged','seconds':round(time.monotonic()-start,2)}))
