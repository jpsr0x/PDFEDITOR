"""Prueba de UI en Chromium sin navegación externa (HTML local inyectado)."""
from pathlib import Path
from playwright.sync_api import sync_playwright
from browser_support import chromium_path
from zipfile import ZipFile
from io import BytesIO
root=Path(__file__).resolve().parents[1]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=chromium_path(),headless=True)
 pg=b.new_page(offline=True); errors=[]
 pg.on('pageerror',lambda e: errors.append(str(e)))
 pg.set_content((root/'Editor PDF 5.5.1.html').read_text(),wait_until='domcontentloaded',timeout=30000)
 pg.evaluate("byId('zip46').checked=true")
 pg.set_input_files('#fileInput',[str(root/'tests/fixtures'/f'clearance-{name}.pdf') for name in ['free','near','barrier','edge']])
 pg.wait_for_function('!busy && entriesNow().length === 4')
 pg.fill('.findBox','ID');pg.fill('.replBox','INVENTARIO NUEVO')
 pg.locator('#preserveOriginalDesign').evaluate('(el) => {el.checked=true; el.dispatchEvent(new Event("change"));}')
 # Comprobar que todos los PDF se analizan antes de cualquier llamada a processFile.
 pg.evaluate('''()=>{window.trace49=[];const a=preflightFile49,b=processFile;preflightFile49=async(...args)=>{const r=await a(...args);trace49.push('scan');return r;};processFile=async(...args)=>{trace49.push('edit');return b(...args);};}''')
 pg.click('#previewBatchBtn');pg.wait_for_function('!busy && byId("stats55").textContent.startsWith("Preanálisis:")',timeout=60000)
 pg.click('#previewBatchSummary')
 summary=pg.locator('#stats55').inner_text(); print(summary)
 assert '4/4 páginas leídas' in summary and '1 ajustes posibles' in summary and '3 desbordamientos' in summary
 assert pg.evaluate('output===null')
 with pg.expect_download(timeout=60000) as download:
  pg.click('#runBtn')
 pg.wait_for_function('!busy && output !== null',timeout=60000)
 with ZipFile(download.value.path()) as archive:
  assert archive.testzip() is None
  for name in ['near','barrier','edge']:
   filename=f'clearance-{name}.pdf';assert archive.read(filename)==(root/'tests/fixtures'/filename).read_bytes()
  assert archive.read('clearance-free.pdf')!=(root/'tests/fixtures/clearance-free.pdf').read_bytes()
 assert pg.evaluate('output.zipStatus')=='verified'
 print('OK ZIP descargado en Chromium y originales bloqueados idénticos byte por byte.')
 results=pg.evaluate('''async()=>Array.from(output.results,([name,r])=>({name,matches:r.matches,status:r.verification.status,issues:r.verification.pages}))''')
 print(results); assert len(results)==4 and sum(r['matches'] for r in results)==1
 assert sum(r['status']=='failed' for r in results)==3
 assert pg.evaluate('trace49')==['scan']*4+['edit']*4
 cache=pg.evaluate('output.preflightCache');print(cache);assert cache['hits']>=4 and cache['glyphs']==0 and cache['peak']<=60000
 assert '4/4 páginas leídas' in pg.locator('#stats55').inner_text()
 pg.locator('.result-group:not([hidden])').evaluate_all('(groups)=>groups.forEach(g=>g.open=true)')
 assert 'Ancho original:' in pg.locator('body').inner_text()
 assert not errors, errors
 b.close()
 print('OK UI: carga de cuatro PDF, aplicación de reglas, diagnóstico geométrico visible, sin excepciones JavaScript.')
