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
 pg.set_content((next(root.glob('Editor PDF *.html'))).read_text(),wait_until='domcontentloaded',timeout=30000)
 pg.evaluate("byId('zip46').checked=false")
 pg.set_input_files('#fileInput',[str(root/'tests/fixtures'/f'clearance-{name}.pdf') for name in ['free','near','barrier','edge']])
 pg.wait_for_function('!busy && entriesNow().length === 4')
 pg.fill('.findBox','ID');pg.fill('.replBox','INVENTARIO NUEVO')
 pg.locator('#preserveOriginalDesign').evaluate('(el) => {el.checked=true; el.dispatchEvent(new Event("change"));}')
 pg.evaluate('previewBatch()')
 pg.click('#runBtn');pg.wait_for_function('!busy && output !== null',timeout=60000)
 results=pg.evaluate('''async()=>Array.from(output.results,([name,r])=>({name,matches:r.matches,status:r.verification.status,issues:r.verification.pages}))''')
 print(results); assert len(results)==4 and sum(r['matches'] for r in results)==1
 assert sum(r['status']=='failed' for r in results)==3
 pg.locator('.result-group:not([hidden])').evaluate_all('(groups)=>groups.forEach(g=>g.open=true)')
 assert 'Ancho original:' in pg.locator('body').inner_text()
 assert not errors, errors
 b.close()
 print('OK UI: carga de cuatro PDF, aplicación de reglas, diagnóstico geométrico visible, sin excepciones JavaScript.')
