"""Regresión de calendario, edición real, verificación visual, informes y exportación."""
import io
import json
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

import pymupdf
from playwright.sync_api import sync_playwright
from browser_support import chromium_path
from reportlab.pdfgen.canvas import Canvas

APP, = Path(__file__).resolve().parents[1].glob('Editor PDF *.html')


def pdf(*rows):
    buf = io.BytesIO()
    c = Canvas(buf, pagesize=(500, 300), invariant=1)
    c.setFont('Helvetica', 12)
    for i, row in enumerate(rows):
        c.drawString(32, 260 - 36 * i, row)
    c.showPage()
    c.save()
    return buf.getvalue()


def check_edit(original, edited, expected):
    # Verificar el texto y los píxeles con otro proceso fuera del navegador.
    with pymupdf.open(stream=original, filetype='pdf') as before, \
            pymupdf.open(stream=edited, filetype='pdf') as after:
        assert len(before) == len(after) == 1
        a, b = before[0], after[0]
        assert a.rect == b.rect and a.rotation == b.rotation
        assert b.get_text(sort=True).splitlines()[0].strip() == expected, b.get_text(sort=True)
        assert b.get_text(sort=True).splitlines()[1:] == a.get_text(sort=True).splitlines()[1:]
        assert a.get_pixmap(dpi=144).samples != b.get_pixmap(dpi=144).samples
        for clip in (pymupdf.Rect(0, 0, 500, 22), pymupdf.Rect(0, 48, 500, 300),
                     pymupdf.Rect(0, 22, 70, 48), pymupdf.Rect(340, 22, 500, 48)):
            assert a.get_pixmap(dpi=144, clip=clip).samples == b.get_pixmap(dpi=144, clip=clip).samples


def check_calendar(p):
    p.select_option('#ruleBlock', 'months')
    assert p.is_visible('#sourceYear') and p.is_hidden('#reviewOrder') and p.is_hidden('#manualRules')
    p.check('#monthBlocks [value="8"]')
    # El valor seguro por defecto es palabra completa. Para reproducir el informe
    # legado se seleccionan explícitamente las opciones con que se creó.
    assert p.is_checked('#wholeWord')
    if not p.is_visible('#wholeWord'):
        p.click('#searchOptions > summary')
    p.uncheck('#wholeWord')
    assert not p.is_checked('#alignHeader43')
    p.locator('#tools46 > summary').click()
    p.check('#alignHeader43')
    # Huella observada directamente en 4.7 para agosto → octubre con opciones predeterminadas.
    assert p.evaluate('async()=>hashText45(settingsKey(dateConfig(),monthlyPairs(dateConfig(),true),true))') == \
        '2d46f05e04e7ca22a9b4e68e18b56627faca073ca7804844817721c59be3cb43'
    for invalid in ('', '1e3', '202', '1899', '2100', '20240'):
        p.fill('#sourceYear', invalid)
        assert p.is_visible('#yearError') and p.is_disabled('#runBtn')
        assert p.evaluate('getPairs().length') == 0
    p.fill('#sourceYear', '2024')
    p.fill('#targetYear', '2024')
    p.check('#targetMonthGrid [value="8"]')
    assert p.evaluate('getPairs().length') == 0
    p.fill('#targetYear', '2025')
    assert p.evaluate("reviewConfig().rules.get('2024-08-31')[0].to") == '2025-08-31'
    assert p.evaluate('[1900,2000,2023,2024].map(y=>daysInMonth(y,2))') == [28, 29, 28, 29]
    p.check('#targetMonthGrid [value="2"]')
    assert p.evaluate("!reviewConfig().rules.has('2024-08-29')")
    p.fill('#sourceYear', '2023')
    p.fill('#targetYear', '2024')
    p.click('#previewRules summary')
    p.wait_for_function("byId('presetPreview').children.length > 0")
    preview = p.inner_text('#presetPreview')
    assert '2023-08-29 → 2024-02-29' in preview and '2024-02-30' not in preview
    assert 'Lunes, 14 de Agosto de 2023 → Miércoles, 14 de Febrero de 2024' in preview
    proposals = p.locator('#presetPreview li').filter(has_text='Propuesta de calendario')
    assert proposals.count()>0 and 'no se aplica' in proposals.first.inner_text()
    assert p.locator('#presetPreview li').count() - proposals.count() == int(p.inner_text('#pairCount'))
    p.click('#previewRules summary')
    assert p.evaluate("reviewRuleDate('03/04/2024','auto').why")
    assert p.evaluate("reviewRuleDate('2023-02-29').why")


def check_batch(p):
    protected = ('Fecha de nacimiento: 2023-08-14', 'Ingreso: 2023-08-14',
                 'Texto intacto', 'Evolución histórica: 2023-08-14')
    changed = {
        'uno.pdf': (pdf('Evolución: 2023-08-14', *protected), 'Evolución: 2024-02-14'),
        'bisiesto.pdf': (pdf('Fecha: 2023-08-29'), 'Fecha: 2024-02-29'),
        'escrita.pdf': (pdf('Fecha: Lunes, 14 de Agosto del 2023'), 'Fecha: Miércoles, 14 de Febrero del 2024'),
        'barras.pdf': (pdf('Sesión: 14/08/2023'), 'Sesión: 14/02/2024'),
        'puntos.pdf': (pdf('Evolución: 2023.08.14'), 'Evolución: 2024.02.14'),
    }
    conserved = {f'caso{i}.pdf': pdf(row) for i, row in enumerate([
        'Fecha: 2023-08-30', 'Fecha: 2023-08-31', 'Fecha: 2025-08-14',
        'Fecha: 2024-02-14', 'Fecha: 31/02/2023', 'Fecha: 14 de Agosto',
        'Período 2023-08', 'Evolución histórica: 2023-08-14',
    ])}
    inputs = {name: pair[0] for name, pair in changed.items()}
    inputs.update(conserved)
    inputs['notas.txt'] = b'Contenido auxiliar'
    buf = io.BytesIO()
    with ZipFile(buf, 'w', ZIP_DEFLATED) as archive:
        for name, data in inputs.items():
            archive.writestr('carpeta/' + name, data)
    p.set_input_files('#fileInput', {'name': 'ensayo.zip', 'buffer': buf.getvalue(), 'mimeType': 'application/zip'})
    p.wait_for_function('!busy && groups.length === 1')
    p.evaluate('startEvolutionReview()')
    suggestions = p.evaluate('evolutionReview.buckets.suggest.map(s=>s.row.to)')
    assert len(suggestions) == len(changed) and '2024-02-29' in suggestions, suggestions
    assert p.evaluate('evolutionReview.buckets.protectedDates.length') >= 1
    p.click('#rvBack')
    p.evaluate('previewBatch()')
    with p.expect_download(timeout=60000) as download:
        p.click('#runBtn')
    p.wait_for_function('!busy && output !== null')
    assert p.evaluate('output.flow46.checked && !output.flow46.failed && !output.flow46.warning')
    assert p.evaluate('output.zipStatus') == 'verified'
    with ZipFile(download.value.path()) as archive:
        assert archive.testzip() is None
        assert any(name.endswith('.png') for name in archive.namelist())
        for name, (original, expected) in changed.items():
            check_edit(original, archive.read('carpeta/' + name), expected)
        for name, data in inputs.items():
            if name not in changed:
                assert archive.read('carpeta/' + name) == data, name
    issues = p.evaluate('diagnosticData().documents.map(d=>d.issues.map(n=>n.code))')
    for i in (5, 6):
        assert 'TARGET_DAY_UNAVAILABLE' in issues[i], issues
    assert not issues[8], issues[8]
    assert 'INVALID_CALENDAR_DATE' in issues[9]
    report = p.evaluate('boundReport45()')
    assert (report['sourceYear'], report['targetYear'], report['targetMonth']) == (2023, 2024, 2)
    assert 'carpeta' not in json.dumps(report) and '2023-08-14' not in json.dumps(report)
    assert p.evaluate('async r=>(await bind45(r,entriesNow().filter(e=>isPdf(e.path)),reviewConfig())).length', report) == len(inputs)-1
    content = bytes(p.evaluate('async()=>Array.from(await createDiagnosticPdf(await boundReport45()))'))
    with pymupdf.open(stream=content, filetype='pdf') as doc:
        assert 'ago · 2023' in doc[0].get_text() and 'febrero de 2024' in doc[0].get_text()
        data = json.loads(doc.embfile_get('diagnostico-v2.json'))
        assert data['binding'] and data['targetYear'] == 2024
    p.fill('#targetYear', '2025')
    assert p.evaluate('!output && !evolutionReview && !preparedArchive')
    assert p.evaluate("""async r=>{
      try { await bind45(r,entriesNow().filter(e=>isPdf(e.path)),reviewConfig()); }
      catch(e) { return e.message.includes('no coinciden con las del informe'); }
    }""", report)
    p.click('#clearFiles')


def check_manual(p):
    p.select_option('#ruleBlock', 'manual')
    assert p.is_hidden('#sourceYear') and p.is_visible('#manualRules')
    p.click('#dateOptions > summary')
    p.select_option('#reviewOrder', 'mdy')
    p.fill('#targetYear', '2024')
    p.click('#dateOptions > summary')
    p.fill('.findBox', '08/25/2023')
    p.fill('.replBox', '02/25/2024')
    original = pdf('Fecha: 08/25/2023')
    p.set_input_files('#fileInput', {'name': 'manual.pdf', 'mimeType': 'application/pdf', 'buffer': original})
    p.wait_for_function('!busy && groups.length === 1')
    p.evaluate("byId('zip46').checked=false")
    p.evaluate('async()=>{await previewBatch();await runBatch()}')
    result = "async()=>Array.from(new Uint8Array(await output.results.get('manual.pdf').blob.arrayBuffer()))"
    check_edit(original, bytes(p.evaluate(result)), 'Fecha: 02/25/2024')
    assert p.is_hidden('#sourceYear')
    p.click('#dateOptions > summary')
    p.fill('#sourceYear', '2022')
    assert p.is_disabled('#reviewBtn') and p.is_visible('#yearError')
    p.evaluate('async()=>{await previewBatch();await runBatch()}')
    assert bytes(p.evaluate(result)) == original
    p.fill('#sourceYear', '2023')
    p.fill('#targetYear', '2025')
    assert p.is_visible('#yearError')
    p.evaluate('async()=>{await previewBatch();await runBatch()}')
    assert bytes(p.evaluate(result)) == original


def check_year_change(p):
    p.click('#clearFiles')
    p.select_option('#ruleBlock', 'months')
    p.uncheck('#monthBlocks [value="8"]')
    p.check('#monthBlocks [value="2"]')
    p.fill('#sourceYear', '2024')
    p.fill('#targetYear', '2025')
    docs = {
        'misma.pdf': pdf('Evolución: 2024-02-14'),
        'salto.pdf': pdf('Evolución: 2024-02-29'),
    }
    with pymupdf.open() as doc:
        sheet = doc.new_page(width=375, height=320)
        sheet.insert_text((40, 240), 'Evolución: 2024-02-14', fontsize=12, rotate=90)
        docs['rotada.pdf'] = doc.tobytes()
    with pymupdf.open() as doc:
        sheet = doc.new_page(width=375, height=320)
        x = 44
        for part in ('Evolución: ', '2024-', '02-', '14'):
            sheet.insert_text((x, 58), part, fontsize=12)
            x += pymupdf.get_text_length(part, fontsize=12)
        docs['fragmentos.pdf'] = doc.tobytes()
    p.set_input_files('#fileInput', [
        {'name': name, 'mimeType': 'application/pdf', 'buffer': data} for name, data in docs.items()
    ])
    p.wait_for_function('!busy && entriesNow().length===4')
    p.evaluate('async()=>{await previewBatch();await runBatch()}')
    for name, original in docs.items():
        data, status = p.evaluate("""async name=>{
          const r=output.results.get(name);
          return [Array.from(new Uint8Array(await r.blob.arrayBuffer())), r.verification.status];
        }""", name)
        if name == 'misma.pdf':
            check_edit(original, bytes(data), 'Evolución: 2025-02-14')
            assert status == 'verified'
        else:
            assert bytes(data) == original and status == 'review', name


def test_dates():
    with sync_playwright() as tools:
        browser = tools.chromium.launch(executable_path=chromium_path(), headless=True)
        p = browser.new_page(offline=True)
        errors = []
        p.on('pageerror', lambda err: errors.append(str(err)))
        p.route('https://editor.test/', lambda route: route.fulfill(path=APP, content_type='text/html'))
        p.goto('https://editor.test/')
        check_calendar(p)
        check_batch(p)
        check_manual(p)
        check_year_change(p)
        assert not errors, errors
        browser.close()
    print('Calendario, revisión, PDF, zonas intactas, informe, ZIP y reglas manuales comprobados.')


if __name__ == '__main__':
    test_dates()
