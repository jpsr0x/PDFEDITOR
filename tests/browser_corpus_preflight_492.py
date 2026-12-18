"""Preanálisis de un archivo local en Chromium, sin exportar ni editar PDF.
Uso: python tests/browser_corpus_preflight_492.py archivo.rar
Imprime solo métricas agregadas, nunca nombres individuales ni texto de los PDF.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright
from browser_support import chromium_path
import hashlib, json, sys, time
app=Path(__file__).resolve().parents[1]/'Editor PDF 5.5.1.html'
source=Path(sys.argv[1]).resolve()
def digest(path):
 h=hashlib.sha256()
 with path.open('rb') as f:
  for chunk in iter(lambda:f.read(1024*1024),b''):h.update(chunk)
 return h.hexdigest()
original_hash=digest(source)
with sync_playwright() as w:
 browser=w.chromium.launch(executable_path=chromium_path(),headless=True,args=['--disable-dev-shm-usage'])
 page=browser.new_page(offline=True);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.set_content(app.read_text(),wait_until='domcontentloaded',timeout=60000)
 page.click('details.limits > summary')
 page.check('#largeArchiveMode');page.set_input_files('#fileInput',str(source));page.wait_for_function('!busy',timeout=240000)
 imported=page.evaluate('({pdf:entriesNow().filter(e=>!e.directory&&isPdf(e.path)).length,entries:entriesNow().length,errors:importIssues})')
 assert imported['pdf'] and not imported['errors'],imported
 page.select_option('#ruleBlock','months');page.evaluate('''()=>{for(const i of byId('monthBlocks').querySelectorAll('input'))i.checked=[8,9,10].includes(Number(i.value));byId('targetMonthGrid').querySelector('input[value="11"]').checked=true;byId('preserveOriginalDesign').checked=true;refresh();}''')
 start=time.monotonic()
 page.evaluate('''()=>{window.qa={n:0,pages:0,read:0,raw:0,measured:0,reviewPages:0,possible:0,overflow:0,review:0,blockedOrError:0,groups:{},notes:{}};const fn=preflightFile49;preflightFile49=async(...args)=>{const r=await fn(...args);qa.n++;for(const k of ['pages','raw','measured','reviewPages','possible','overflow','review'])qa[k]+=r[k];qa.read+=r.readPages;qa.blockedOrError+=!!(r.error||r.blocked);const g=classifyPreflight491(r);qa.groups[g]=(qa.groups[g]||0)+1;for(const n of r.notes)qa.notes[n.code]=(qa.notes[n.code]||0)+1;return r;};}''')
 page.click('#previewBatchBtn');page.wait_for_function('!busy',timeout=600000)
 results=page.evaluate('qa');assert results['n']==imported['pdf'];assert page.evaluate('output===null');assert not errors,errors
 print(json.dumps({'imported':imported,'results':results,'source_sha256_unchanged':digest(source)==original_hash,'seconds':round(time.monotonic()-start,2),'javascript_errors':len(errors)},indent=2))
 browser.close()
