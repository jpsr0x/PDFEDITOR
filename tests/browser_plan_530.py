"""Prueba local con cuatro PDF de inventario sintéticos, sin Internet."""
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright
from zipfile import ZipFile
import sys, json
root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root))
from build_linked import build_linked
with TemporaryDirectory() as td:
    app=Path(td)/'app';build_linked(app)
    fixture_names=['free','near','barrier','edge']
    fixtures={f'clearance-{n}.pdf':(root/'tests/fixtures'/f'clearance-{n}.pdf').read_bytes() for n in fixture_names}
    with sync_playwright() as pw:
        b=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
        page=b.new_page(offline=True);errors=[];external=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('request',lambda r:external.append(r.url) if r.url.startswith(('http:','https:')) else None)
        mode='file'
        try:
            page.goto((app/'index.html').as_uri(),wait_until='domcontentloaded',timeout=60000)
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
        assert page.evaluate("typeof runBatch==='function' && typeof Validation52==='object' && byId('boot50').hidden")
        page.get_by_text('Herramientas avanzadas', exact=True).click()
        page.locator('#layoutLab52 summary').click()
        assert '6.87 pt' in page.locator('#layout52Result').inner_text()
        page.fill('#layout52Width','154');assert 'cabe en la plantilla nueva' in page.locator('#layout52Result').inner_text()
        assert page.evaluate('output===null && !busy && getPairs().length===0')
        # La vista previa de calendario no genera reglas de escritura adicionales.
        page.select_option('#ruleBlock','months');page.locator('#monthBlocks input').evaluate_all('(a)=>a.forEach(e=>e.checked=false)');page.check('#monthBlocks input[value="8"]');page.check('#targetMonthGrid input[value="11"]');page.select_option('#slashOrder','mdy');page.locator('#previewRules summary').click()
        page.wait_for_function('byId("presetPreview").textContent.includes("31 de Agosto")',timeout=5000)
        assert '31 de Agosto de 2026 → 30 de Noviembre de 2026 · Propuesta de calendario (no se aplica)' in page.locator('#presetPreview').inner_text()
        assert page.evaluate("getPairs().length===180 && !getPairs().some(x=>x.find==='2026-08-31')")
        # Propuestas dinámicas para meses cortos y cambios de año; las reglas ejecutables conservan su alcance.
        for y,m,ty,tm,src,dst in [(2026,1,2026,2,'2026-01-31','2026-02-28'),(2028,1,2028,2,'2028-01-31','2028-02-29'),(2028,2,2029,2,'2028-02-29','2029-02-28'),(2099,12,1900,2,'2099-12-31','1900-02-28')]:
            assert page.evaluate("""([y,m,ty,tm,src,dst])=>{const c={sourceYear:y,targetYear:ty,targetMonth:tm,dateOrder:'dmy',months:[m],period:ty+'-'+rvPad(tm)};return monthlyPairs(c,false,true).some(p=>p.find===src&&p.repl===dst)&&!monthlyPairs(c).some(p=>p.find===src)}""",[y,m,ty,tm,src,dst])
        page.select_option('#ruleBlock','manual')
        page.set_input_files('#fileInput',[str(root/'tests/fixtures'/n) for n in fixtures]);page.wait_for_function('!busy && entriesNow().filter(e=>!e.directory&&isPdf(e.path)).length===4',timeout=60000)
        page.fill('.findBox','ID');page.fill('.replBox','INVENTARIO NUEVO')
        page.evaluate("byId('preserveOriginalDesign').checked=true;byId('zip46').checked=true")
        assert page.locator('#runBtn').is_disabled()
        page.click('#previewBatchBtn');page.wait_for_function('!busy && activeFlow50===null',timeout=60000)
        assert page.locator('#runBtn').is_enabled()
        assert page.evaluate('preparedPlan53.scan.results.size===4 && [...preparedPlan53.scan.results.values()].every(r=>r.profile.pages.length===1)')
        page.fill('.replBox','OTRO');assert page.locator('#runBtn').is_disabled()
        page.fill('.replBox','INVENTARIO NUEVO');assert page.locator('#runBtn').is_disabled()
        page.click('#previewBatchBtn');page.wait_for_function('!busy && activeFlow50===null',timeout=60000)
        assert page.locator('#runBtn').is_enabled()
        page.click('#previewBatchSummary')
        assert '3 desbordamientos' in page.locator('#stats55').inner_text()
        assert 'mm)' in page.locator('#previewBatchList').inner_text()
        with page.expect_download(timeout=120000) as download: page.click('#runBtn')
        page.wait_for_function('!busy && output!==null',timeout=120000)
        assert page.evaluate("output.zipStatus==='verified' && output.preflightCache.hits>=4 && output.preflightCache.glyphs===0")
        assert page.locator('.result-item').filter(has_text='Bloqueo geométrico durante la preparación').count()==3
        with ZipFile(download.value.path()) as z:
            assert z.testzip() is None
            for n,source in fixtures.items():
                match=[x for x in z.namelist() if x.endswith(n)];assert len(match)==1,(n,match)
                assert (z.read(match[0])==source)==('free' not in n),n
        assert not errors,errors;assert not external,external
        print(json.dumps({'arranque':mode,'PDF':4,'modificado':1,'bloqueados_intactos':3,'ZIP_CRC':True,'diagnostico':True,'simulador':True,'errores_JS':len(errors),'solicitudes_externas':len(external)}))
        b.close()
