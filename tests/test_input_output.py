"""Compara la entrada con la descarga, el ZIP y sus vistas. Solo datos sintéticos."""
import argparse
import io
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

import pymupdf as pdf
from PIL import Image
from playwright.sync_api import sync_playwright
from browser_support import chromium_path
from reportlab.pdfgen.canvas import Canvas

from test_dates import APP, pdf as simple_pdf


def specimen():
    buf = io.BytesIO()
    c = Canvas(buf, pagesize=(490, 340), invariant=True)
    c.setTitle('Control de integridad')
    for i in range(2):
        c.setFont('Helvetica', 14)
        c.bookmarkPage(f'p{i}')
        c.addOutlineEntry(f'Página {i+1}', f'p{i}')
        for x, y, text in [
            (40, 300, 'Ingreso:'), (175, 300, '01/01/2026  07:25'),
            (40, 276, 'Última evolución:'), (200, 276, f'{15+i}/09/2026'), (303, 276, '10:45'),
            (40, 252, 'Profesional:'), (175, 252, 'Ejemplo'),
            (45, 195, 'Prueba de texto'), (45, 165, 'Casa' if i == 0 else 'Estable'),
            (45, 104, 'Plaza'), (45, 68, 'Texto intacto')]:
            c.drawString(x, y, text)
        c.rect(40, 51, 250, 40, stroke=1, fill=0)
        c.linkURL('https://example.invalid/', (45, 66, 130, 85))
        c.showPage()
    c.save()
    with pdf.open(stream=buf.getvalue(), filetype='pdf') as doc:
        doc.embfile_add('control.txt', b'Adjunto de prueba.')
        doc.set_xml_metadata('<x:xmpmeta xmlns:x="adobe:ns:meta/"><dato>Prueba</dato></x:xmpmeta>')
        doc.set_page_labels([{'startpage': 0, 'prefix': 'Control-', 'style': 'D'}])
        return doc.tobytes()


def idle(page):
    page.wait_for_function('!busy && !activeFlow50', timeout=90000)


def apply(page, src, dest, expected):
    page.fill('.findBox', src)
    page.fill('.replBox', dest)
    page.click('#previewBatchBtn')
    idle(page)
    assert page.is_enabled('#runBtn')
    page.click('#runBtn')
    idle(page)
    assert page.evaluate('output.matches') == expected, page.inner_text('#counts46')


def result_bytes(page):
    return bytes(page.evaluate("""async () => {
        const r = output.results.get('control.pdf');
        return [...new Uint8Array(await r.blob.arrayBuffer())];
    }"""))


def compare(original, final):
    with pdf.open(stream=original, filetype='pdf') as a, pdf.open(stream=final, filetype='pdf') as b:
        assert len(a) == len(b) == 2 and a.metadata == b.metadata
        assert a.get_toc() == b.get_toc() and a.get_page_labels() == b.get_page_labels()
        assert a.embfile_get('control.txt') == b.embfile_get('control.txt')
        assert a.get_xml_metadata() == b.get_xml_metadata()
        for j, (src, dst) in enumerate(zip(a, b)):
            assert src.mediabox == dst.mediabox and src.cropbox == dst.cropbox and src.rotation == dst.rotation
            links = lambda pg: [(x['kind'], x['from'], x.get('uri')) for x in pg.get_links()]
            assert links(src) == links(dst)
            assert dst.get_text() == src.get_text().replace('Casa', 'Edificio comercial')
            if j == 1:
                assert src.get_pixmap(dpi=216).samples == dst.get_pixmap(dpi=216).samples
                continue
            left = src.search_for('Casa')[0]
            right = dst.search_for('Edificio comercial')[0]
            assert left.tl == right.tl and right.width > left.width + 64
            zone = (left | right) + (-1, -1, 1, 1)
            assert src.get_pixmap(dpi=216, clip=zone).samples != dst.get_pixmap(dpi=216, clip=zone).samples
            for region in [(0, 0, 490, zone.y0), (0, zone.y1, 490, 340),
                           (0, zone.y0, zone.x0, zone.y1), (zone.x1, zone.y0, 490, zone.y1)]:
                args = dict(dpi=216, clip=pdf.Rect(region))
                assert src.get_pixmap(**args).samples == dst.get_pixmap(**args).samples
            return_right = right.x1
        return return_right


def views(p, right, captures):
    assert p.evaluate('output.results.get("control.pdf").edits[0].box[2]') >= right
    p.evaluate("document.querySelectorAll('details.result-group').forEach(d=>d.open=true)")
    for width, height in [(1440, 900), (768, 920), (390, 844), (360, 640)]:
        p.set_viewport_size(dict(width=width, height=height))
        p.locator('.compare-button').click()
        p.wait_for_function('!byId("compareZoom").disabled')
        assert p.locator('#compareLocation option').count() == 3
        p.select_option('#compareLocation', index=1)
        if captures:
            p.locator('#comparison').screenshot(path=captures / f'vista-{width}.png')
        for zoom in ['1', '1.5', '2', '3', '4']:
            p.select_option('#compareZoom', zoom)
            assert p.evaluate("""() => {
                const a=byId('compareBefore'),b=byId('compareAfter'),d=byId('comparison');
                return !byId('compareMessage').textContent && d.scrollWidth<=d.clientWidth+1 &&
                  a.width>0 && a.height>0 && a.width===b.width && a.height===b.height &&
                  a.clientWidth===b.clientWidth && a.clientHeight===b.clientHeight;
            }""")
        p.evaluate("byId('compareBefore').parentElement.scrollTo(96,48)")
        p.wait_for_function("""() => {
          const a=byId('compareBefore').parentElement,b=byId('compareAfter').parentElement;
          return a.scrollLeft>0 && a.scrollLeft===b.scrollLeft && a.scrollTop===b.scrollTop;
        }""")
        p.select_option('#compareLocation', index=2)
        assert p.evaluate("byId('compareBefore').toDataURL()===byId('compareAfter').toDataURL()")
        p.keyboard.press('Escape')
        p.wait_for_function("!byId('comparison').open")
    p.set_viewport_size(dict(width=1440, height=900))


def check_zip(p, final):
    p.click('#zipBtn')
    idle(p)
    with p.expect_download() as saved:
        p.click('#zipReady')
    with ZipFile(saved.value.path()) as z:
        assert z.testzip() is None
        assert z.read('control.pdf') == final
        assert z.read('auxiliar.txt') == b'Casa'
        assert json.loads(z.read('Reportes/manifiesto.json'))[0]['aplicados'] == 1
        imgs = [k for k in z.namelist() if k.endswith('.png')]
        assert len(imgs) == 2
        sizes = []
        for i in imgs:
            with Image.open(io.BytesIO(z.read(i))) as img:
                sizes.append(img.size)
                # El borde derecho del reemplazo crece más de 64 puntos.
                # Aun así debe quedar margen blanco en la imagen completa.
                luma = img.convert('L')
                assert luma.getextrema()[0] < 50
                assert luma.crop((int(img.width*.84), 0, img.width, img.height)).getextrema()[0] > 245
        assert sizes[0] == sizes[1]


def check_composition(p):
    # Falla deliberada después de dos pasadas válidas. Comprobar que el estado
    # previo no se modifica si la copia final tiene contenido ajeno a las reglas.
    assert p.evaluate("""async () => {
        const prev=output.results.get('control.pdf');
        const next=await processFile({name:prev.name,file:prev.blob},
          [{find:'Plaza',repl:'Parque'}],true,true,false);
        if (next.matches!==2) throw Error('No se ejecutó la segunda sustitución');
        const input=await next.blob.arrayBuffer();
        for (const type of ['ink','meta','xml','page']) {
          const d=await PDFLib.PDFDocument.load(input,{updateMetadata:false});
          if (type==='ink') d.getPage(0).drawRectangle({x:310,y:110,width:20,height:20});
          if (type==='meta') d.setTitle('Alterado');
          if (type==='xml') d.catalog.delete(PDFLib.PDFName.of('Metadata'));
          if (type==='page') d.addPage();
          let rejected=false;
          try {await combineCorrections(prev,{...next,blob:new Blob([await saveTextChanges(d)])});}
          catch (e) {rejected=e.message.includes('difiere del original');}
          if (!rejected || prev.matches!==1) throw Error('Cambio ajeno aceptado: '+type);
        }
        await combineCorrections(prev,next);
        return next.matches===3 && next.originalFile===prev.originalFile && next.edits.length===3 &&
          next.verification.checkedPages===2 && prev.matches===1;
    }""")


def run(browser_name='chromium', captures=None):
    if captures:
        captures.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as tools:
        engine = getattr(tools, browser_name)
        args = {'executable_path': chromium_path()} if browser_name == 'chromium' else {}
        b = engine.launch(headless=True, **args)
        p = b.new_page(offline=True, accept_downloads=True, viewport=dict(width=1440, height=900))
        errors, external = [], []
        p.on('pageerror', lambda err: errors.append(str(err)))
        if browser_name == 'chromium':
            p.route('https://editor.test/', lambda r: r.fulfill(path=APP, content_type='text/html'))
            p.goto('https://editor.test/')
        else:
            p.goto(APP.as_uri())
        p.on('request', lambda r: external.append(r.method) if r.url.startswith(('http:', 'https:')) else None)
        p.evaluate('window.showSaveFilePicker=undefined')
        p.click('#tools46 > summary')
        assert not p.is_checked('#alignHeader43')
        p.uncheck('#zip46')
        raw = specimen()
        buf = io.BytesIO()
        with ZipFile(buf, 'w', ZIP_DEFLATED) as z:
            z.writestr('control.pdf', raw)
            z.writestr('auxiliar.txt', b'Casa')
        p.set_input_files('#fileInput', dict(name='lote.zip', mimeType='application/zip', buffer=buf.getvalue()))
        idle(p)
        apply(p, 'Inexistente', 'Cambio', 0)
        assert result_bytes(p) == raw
        p.check('#alignHeader43')
        assert p.evaluate('!output && !preparedArchive && !preparedPlan53')
        apply(p, 'Inexistente', 'Cambio', 0)
        assert result_bytes(p) == raw
        apply(p, 'Casa', 'Edificio comercial', 1)
        assert p.evaluate("!output.results.get('control.pdf').aligned")
        final = result_bytes(p)
        right = compare(raw, final)
        views(p, right, captures)
        check_zip(p, final)
        check_composition(p)
        p.click('#spacing43')
        idle(p)
        assert p.evaluate("""() => {const r=output.results.get('control.pdf');
          return r.matches===1 && r.aligned===2 && r.verification.checkedPages===2;}""")
        with pdf.open(stream=result_bytes(p), filetype='pdf') as doc:
            assert doc[0].search_for('Edificio comercial') and doc[1].search_for('Estable')
        apply(p, '15/09/2026', '15/10/2026', 1)
        assert p.evaluate("output.results.get('control.pdf').aligned===1")
        with pdf.open(stream=raw, filetype='pdf') as a, pdf.open(stream=result_bytes(p), filetype='pdf') as d:
            assert d[0].search_for('15/10/2026') and not d[0].search_for('15/09/2026')
            assert d[1].get_pixmap(dpi=216).samples == a[1].get_pixmap(dpi=216).samples
        p.click('#clearFiles')
        protected = simple_pdf('Fecha: 04/08/2026 10:06', 'Documento generado el 04/08/2026 12:00')
        p.set_input_files('#fileInput', dict(name='control.pdf', mimeType='application/pdf', buffer=protected))
        idle(p)
        apply(p, '04/08/2026', '04/10/2026', 0)
        assert result_bytes(p) == protected
        p.click('#dateOptions > summary')
        p.select_option('#reviewOrder', 'dmy')
        apply(p, '04/08/2026', '04/10/2026', 1)
        with pdf.open(stream=result_bytes(p), filetype='pdf') as d:
            assert d[0].search_for('04/10/2026 10:06') and d[0].search_for('04/08/2026 12:00')
        assert not errors and not external, (errors, external)
        print(browser_name, b.version, 'OK · originales, vistas, zoom, ZIP, campos protegidos y pasadas múltiples')
        b.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--browser', choices=('chromium', 'firefox'), default='chromium')
    parser.add_argument('--captures', type=Path)
    args = parser.parse_args()
    run(args.browser, args.captures)
