"""Tres modos reales, preanálisis obligatorio y ZIP offline. Solo PDF ficticios."""
from pathlib import Path
from playwright.sync_api import sync_playwright
from zipfile import ZipFile
import json
root=Path(__file__).resolve().parents[1]
app=root/'portable'
fixtures={n:(root/'tests/fixtures'/f'adaptive-{n}.pdf').read_bytes() for n in ['tight','free']}
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
    page=b.new_page(offline=True);errors=[];external=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('request',lambda r:external.append(r.url) if r.url.startswith(('http:','https:')) else None)
    mode='file'
    try:
        page.goto((app/'index.html').as_uri(),wait_until='domcontentloaded',timeout=30000)
        assert page.evaluate("typeof runBatch==='function' && byId('boot50').hidden")
    except Exception:
        mode='blob';page.close();page=b.new_page(offline=True);errors=[];external=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('request',lambda r:external.append(r.url) if r.url.startswith(('http:','https:')) else None)
        html=(app/'index.html').read_text()
        for module in (app/'motores').glob('*.js'):
            url=page.evaluate("code=>URL.createObjectURL(new Blob([code],{type:'application/javascript'}))",module.read_text())
            html=html.replace(f'src="./motores/{module.name}"',f'src="{url}"')
        page.set_content(html,wait_until='domcontentloaded',timeout=60000)
    assert page.evaluate("typeof Fit54==='object' && typeof runBatch==='function' && byId('boot50').hidden")
    page.select_option('#ruleBlock','manual')
    page.set_input_files('#fileInput',[str(root/'tests/fixtures'/f'adaptive-{n}.pdf') for n in fixtures])
    page.wait_for_function('!busy && entriesNow().filter(e=>!e.directory&&isPdf(e.path)).length===2',timeout=60000)
    page.fill('.findBox','ABCDEFGHIJKLMNOP');page.fill('.replBox','ABCDEFGHIJKLMNOPQ')
    page.locator('#searchOptions summary').click()
    page.evaluate("byId('zip46').checked=true;byId('repair46').checked=false")
    for fit,changed in [('faithful',1),('adaptive',2),('flexible',2)]:
        page.select_option('#fitMode54',fit)
        assert page.evaluate('Fit54.mode()')==fit
        assert page.locator('#runBtn').is_disabled()
        page.click('#previewBatchBtn');page.wait_for_function('!busy && activeFlow50===null',timeout=60000)
        assert page.locator('#runBtn').is_enabled()
        if fit=='adaptive':
            assert page.evaluate('[...preparedPlan53.scan.results.values()].reduce((n,r)=>n+r.profile.adaptive,0)')==1
            page.select_option('#fitLimit54','3');assert page.locator('#runBtn').is_disabled()
            page.select_option('#fitLimit54','8');assert page.locator('#runBtn').is_disabled()
            page.click('#previewBatchBtn');page.wait_for_function('!busy && activeFlow50===null',timeout=60000)
            assert page.locator('#runBtn').is_enabled()
        with page.expect_download(timeout=120000) as download:page.click('#runBtn')
        page.wait_for_function('!busy && output!==null',timeout=120000)
        assert page.evaluate("output.zipStatus==='verified' && output.changed===%d"%changed)
        if fit=='adaptive':assert page.evaluate("[...output.results.values()].some(r=>r.verification.pages.some(p=>p.code==='ADAPTIVE_SIZE_REVIEW'))")
        with ZipFile(download.value.path()) as z:
            assert z.testzip() is None
            for n,source in fixtures.items():
                matching=[x for x in z.namelist() if x.endswith(f'adaptive-{n}.pdf')];assert len(matching)==1
                assert (z.read(matching[0])==source)==(fit=='faithful' and n=='tight')
        print(json.dumps({'arranque':mode,'modo':fit,'PDF':2,'modificados':changed,'CRC':True,'errores_JS':len(errors),'red':len(external)}),flush=True)
    assert not errors,errors;assert not external,external
    b.close()
