from pathlib import Path
from playwright.sync_api import sync_playwright
import json
root=Path(__file__).resolve().parents[1]
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
    page=browser.new_page(offline=True)
    errors=[]; external=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('request',lambda r:external.append(r.url) if r.url.startswith(('http:','https:')) else None)
    html=(root/'portable/index.html').read_text()
    for name in ('calendario','ajuste','perfil','geometria','tipografia','distribucion','verificacion','recursos','coordinador','monitor','bibliotecas','motor-pdf'):
        url=page.evaluate("code=>URL.createObjectURL(new Blob([code],{type:'application/javascript'}))",(root/'portable/motores'/f'{name}.js').read_text())
        html=html.replace(f'src="./motores/{name}.js"',f'src="{url}"')
    page.set_content(html,wait_until='domcontentloaded',timeout=60000)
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
