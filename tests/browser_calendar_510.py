from pathlib import Path
from playwright.sync_api import sync_playwright
from browser_support import chromium_path, load_blob
import json
root=Path(__file__).resolve().parents[1]
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=chromium_path(),headless=True)
    page=browser.new_page(offline=True)
    errors=[]; external=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('request',lambda r:external.append(r.url) if r.url.startswith(('http:','https:')) else None)
    load_blob(page, root / 'portable')
    assert page.evaluate("typeof runBatch==='function' && typeof Calendar51==='object'")
    page.get_by_text('Herramientas avanzadas', exact=True).click()
    page.locator('#calendarPlanner51 summary').click()
    page.fill('#cal51Input','31/08/2026\n02/03/2026\n31/11/2026')
    page.select_option('#cal51Policy','adaptive');page.click('#cal51Run')
    result=page.locator('#cal51Results').inner_text();assert '30 de noviembre de 2026' in result and '1 ajustadas' in result and '2 inválidas' in result,result
    page.select_option('#cal51Policy','strict');page.click('#cal51Run');assert '1 bloqueadas' in page.locator('#cal51Results').inner_text()
    page.select_option('#cal51Policy','manual');page.fill('#cal51Day','15');page.click('#cal51Run');assert '15 de noviembre de 2026' in page.locator('#cal51Results').inner_text()
    assert page.evaluate('output===null && !busy && groups.length===0 && getPairs().length===0')
    assert not errors,errors;assert not external,external
    print(json.dumps({'arranque_modular':True,'politicas_UI':3,'sin_reglas_de_edicion':True,'errores_JS':errors,'solicitudes_externas':external}))
    browser.close()
