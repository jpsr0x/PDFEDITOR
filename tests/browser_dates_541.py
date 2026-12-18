"""Prueba offline del nuevo flujo con fechas en operandos separados, sin datos reales."""
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
from io import BytesIO
import json, fitz
from playwright.sync_api import sync_playwright
from browser_support import chromium_path
from test_dates import pdf, APP

def ejemplo(barrera=False, numerico=False):
    with fitz.open() as d:
        page=d.new_page(width=480,height=190)
        page.insert_font(fontname='hebo')
        ops=[]
        def grupo(parts):
            seq=['q','BT','/hebo 10 Tf','0 0 0 rg','0 Tc 0 Tw 100 Tz','0 Tr']
            for x,word in parts:
                seq += [f'1 0 0 1 {x:.5f} 140 Tm','<'+word.encode('cp1252').hex()+'> Tj']
            seq+=['ET','Q','']
            stream=d.get_new_xref()
            d.update_object(stream,'<<>>')
            d.update_stream(stream,'\n'.join(seq).encode('ascii'))
            ops.append(f'{stream} 0 R')
        x=25; items=[]
        for word in ('Fecha: 04/08/2026 10:06' if numerico else 'Fecha: Martes, 04 de Agosto de 2026 10:06 | Control').split():
            items.append((x,word))
            x+=fitz.get_text_length(word+' ',fontname='hebo',fontsize=10)
        if numerico:
            start=items[1][0]
            grupo([items[0],(start,'04'),items[2]])
            grupo([(start+11.12,'/08/2026')])
        else:grupo(items)
        d.xref_set_key(page.xref,'Contents','['+' '.join(ops)+']')
        if barrera:page.draw_line((x+1,36),(x+1,58),width=1.5)
        page.insert_text((25,125),'Fecha de nacimiento: 04/08/2026',fontsize=10)
        return d.tobytes()

def esperar(p):
    p.wait_for_function('!busy && activeFlow50===null',timeout=60000)

def descarga(p,key):
    with p.expect_download(timeout=40000) as d:p.click('#'+key)
    esperar(p)
    return d.value.path().read_bytes()

def prueba():
    with sync_playwright() as w, TemporaryDirectory() as tmp:
        b=w.chromium.launch(executable_path=chromium_path(),headless=True)
        p=b.new_page(offline=True)
        p.set_default_timeout(12000)
        errors=[]
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.route('https://editor.test/',lambda route:route.fulfill(path=APP,content_type='text/html'))
        p.goto('https://editor.test/')
        p.evaluate("window.showSaveFilePicker=undefined;byId('tools46').open=true")
        p.click('details.limits > summary')
        p.check('#largeArchiveMode')
        p.click('#addPairBtn');p.locator('.removePair').last.click()
        for name,row,expected in [('lista.txt','UNO,DOS',['UNO','DOS']),('lista.tsv','"A, B"\tC',['A, B','C']),
                                  ('lista.csv','Buscar;Reemplazar\n"Martes, 04 de Agosto de 2026";"Viernes, 04 de Diciembre de 2026"',['Martes, 04 de Agosto de 2026','Viernes, 04 de Diciembre de 2026'])]:
            p.set_input_files('#importInput',dict(name=name,buffer=row.encode(),mimeType='text/plain'))
            esperar(p)
            assert p.evaluate('getPairs().map(r=>[r.find,r.repl])')==[expected]
            p.click('#clearPairs')
        for fmt in ['xls','xlsx']:
            p.evaluate("""async fmt=>{let b=XLSX.utils.book_new();XLSX.utils.book_append_sheet(b,XLSX.utils.aoa_to_sheet([['ALFA','BETA']]),'Reglas');
              await importRuleFile(new File([XLSX.write(b,{type:'array',bookType:fmt})],'reglas.'+fmt))}""",fmt)
            assert p.evaluate("getPairs()[0].repl==='BETA'");p.click('#clearPairs')
        assert p.is_disabled('#cal51Day')
        print('OK importación TXT, TSV, CSV con comas, XLS y XLSX, estado del calendario',flush=True)
        p.evaluate("""data=>{const dt=new DataTransfer();dt.items.add(new File([new Uint8Array(data)],'prueba.pdf',{type:'application/pdf'}));
          byId('drop').dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt}))}""",list(pdf('Fecha: 04/08/2026')))
        p.wait_for_function('!busy && groups.length===1');p.locator('.source-remove').click()
        source=Path(tmp)/'lote';source.mkdir()
        for name,data in [('libre',ejemplo()),('barrera',ejemplo(True)),('fragmentos',ejemplo(numerico=True))]:
            (source/(name+'.pdf')).write_bytes(data)
        p.set_input_files('#folderInput',source)
        esperar(p)
        assert p.inner_text('#pdfCount')=='3'
        p.select_option('#ruleBlock','months')
        p.check('#monthBlocks [value="8"]');p.check('#targetMonthGrid [value="12"]')
        p.uncheck('#zip46');p.uncheck('#repair46')
        p.click('#previewBatchBtn');esperar(p)
        assert p.is_enabled('#runBtn')
        p.check('#reflowDates541');assert p.is_disabled('#runBtn')
        p.click('#previewBatchBtn');esperar(p)
        p.click('#runBtn');esperar(p)
        res=p.evaluate('Array.from(output.results,([k,r])=>[k,r.matches,r.verification.pages.map(q=>q.code)])')
        print('Resultado sintético',res,flush=True)
        assert sum(r[1] for r in res)==2
        assert any(k.endswith('libre.pdf') and 'DATE_REFLOW_REVIEW' in codes for k,n,codes in res)
        assert any(k.endswith('barrera.pdf') and n==0 and 'DESBORDE' in codes for k,n,codes in res)
        p.fill('#locateNumber','1');p.click('#locateBtn');assert p.locator('.located').count()==1
        p.fill('#locateNumber','99');p.click('#locateBtn');assert 'Escribe un número' in p.inner_text('#locateNote')
        p.evaluate("document.querySelectorAll('details.result-group').forEach(d=>d.open=true)")
        item=p.locator('.result-item').filter(has_text='libre.pdf').first
        item.locator('.compare-button').click();p.wait_for_function('!byId("compareZoom").disabled')
        for zoom in ['1.5','2','3','4','1']:
            p.select_option('#compareZoom',zoom)
            assert p.evaluate('byId("compareBefore").width>0 && byId("compareAfter").width>0 && !byId("compareMessage").textContent')
        p.select_option('#compareLocation',index=1);p.keyboard.press('Escape')
        with p.expect_download() as dl:item.get_by_text('PDF',exact=True).click()
        with fitz.open(stream=dl.value.path().read_bytes(),filetype='pdf') as d:
            text=' '.join(d[0].get_text().split())
            assert 'Viernes, 04 de Diciembre de 2026 10:06 | Control' in text and 'nacimiento: 04/08/2026' in text
        report=descarga(p,'diagnosticBtn'); data=json.loads(report)
        assert data['appVersion']=='5.5.1' and len(data['documents'])==3 and b'libre.pdf' not in report
        rep_pdf=descarga(p,'diagnosticPdfBtn')
        with fitz.open(stream=rep_pdf,filetype='pdf') as d:
            assert d.page_count and len(json.loads(d.embfile_get('diagnostico-v2.json'))['documents'])==3
        for name,raw in [('res.json',report),('res.pdf',rep_pdf),('actual',None)]:
            if raw:p.set_input_files('#readReportFile45',dict(name=name,buffer=raw,mimeType='application/octet-stream'))
            else:p.click('#currentReport45')
            esperar(p)
            assert p.is_visible('#reviewView') or 'Informe comprobado' in p.inner_text('#readReportStatus45')
            if p.is_visible('#reviewView'):p.click('#rvBack')
        print('OK comparación, zoom, descarga individual, informes PDF y JSON',flush=True)
        p.click('#zipBtn');esperar(p)
        with ZipFile(BytesIO(descarga(p,'zipReady'))) as z:
            assert z.testzip() is None
            assert z.read('lote/barrera.pdf')==(source/'barrera.pdf').read_bytes()
            assert len([n for n in z.namelist() if n.endswith('.png')])==4
            assert any(n.endswith('manifiesto.csv') for n in z.namelist())
            assert any(n.endswith('manifiesto.json') for n in z.namelist())
        p.evaluate("document.querySelectorAll('details.result-group').forEach(d=>d.open=true)")
        p.locator('.result-group[data-state=review] .result-group-download').click();esperar(p)
        with ZipFile(BytesIO(descarga(p,'zipReady'))) as z:
            assert [n for n in z.namelist() if n.endswith('.pdf')]==['lote/libre.pdf']
        p.locator('.result-group[data-state=blocked] .correct-pdf').click();esperar(p)
        p.evaluate("document.querySelectorAll('details.result-group').forEach(d=>d.open=true)")
        p.locator('.result-group[data-state=blocked] .correct-group').click();esperar(p)
        assert p.evaluate('output.changed===2')
        p.click('#spacing43');esperar(p)
        assert p.evaluate('output.changed===2')
        print('OK ZIP completo y por grupo, reintentos, espaciado y reversión por barrera gráfica',flush=True)
        p.click('#clearFiles')
        p.set_input_files('#fileInput',dict(name='simple.pdf',buffer=pdf('Fecha: 04/08/2026'),mimeType='application/pdf'));esperar(p)
        p.click('#reviewBtn');esperar(p)
        assert p.is_visible('#reviewView')
        for i in range(p.locator('#rvTabs button').count()):p.locator('#rvTabs button').nth(i).click()
        p.click('[data-view=suggest]');p.fill('#rvQuery','inexistente');assert p.is_visible('#rvEmpty')
        p.click('#rvClear');p.click('#rvAll');p.click('#rvNone');p.click('#rvAll')
        p.click('#rvBack');p.click('#resumeReview')
        p.evaluate('window.print=()=>{window.testPrint=true}')
        p.click('#rvPrint');assert p.evaluate('window.testPrint')
        p.click('#rvApply');esperar(p)
        assert p.evaluate('output.changed===1')
        p.click('#rvZip');esperar(p)
        with ZipFile(BytesIO(descarga(p,'rvZipReady'))) as z:assert z.testzip() is None
        assert not errors,errors
        print('OK revisión, secciones, búsqueda, selección, llamada de impresión, aplicación y ZIP',flush=True)
        p.click('#rvBack');p.click('#clearFiles')
        # Un documento de 81 páginas cruza el límite de 80 filas de la tabla.
        with fitz.open(stream=pdf('Fecha: 08/24/2026 13:27'),filetype='pdf') as one,fitz.open() as many:
            for _ in range(81): many.insert_pdf(one)
            corpus=many.tobytes(garbage=4,deflate=True)
        p.select_option('#slashOrder','mdy')
        p.set_input_files('#fileInput',dict(name='paginas.pdf',buffer=corpus,mimeType='application/pdf'));esperar(p)
        p.click('#reviewBtn');esperar(p);p.click('[data-view=suggest]')
        assert p.locator('#rvRows tr').count()==80,p.inner_text('#rvCount')
        p.click('#rvNext');assert p.locator('#rvRows tr').count()==1
        p.locator('#rvRows [data-pick]').check()
        p.click('#rvPrev');assert p.locator('#rvRows tr').count()==80
        assert p.evaluate('evolutionReview.selected.size===1')
        p.click('#rvAll');assert p.evaluate('evolutionReview.selected.size===81')
        p.click('#rvNone');p.click('#rvBack')
        assert not errors,errors
        print('OK orden mes/día/año, paginación de 81 filas, selección individual y del conjunto',flush=True)
        b.close()

if __name__=='__main__': prueba()
