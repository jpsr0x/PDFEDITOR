"""Letras y palabras en PDF de texto y de imagen, sin datos personales ni conexión."""
from io import BytesIO
from itertools import product
from pathlib import Path

import pymupdf
from playwright.sync_api import sync_playwright
from browser_support import chromium_path
from reportlab.pdfgen.canvas import Canvas

APP, = Path(__file__).resolve().parents[1].glob('Editor PDF *.html')


def document(line, font='Courier'):
    out = BytesIO()
    c = Canvas(out, pagesize=(430, 140), invariant=1)
    c.setFont(font, 20)
    c.drawString(30, 95, line)
    c.drawString(30, 35, '1234567890')
    c.showPage()
    c.save()
    return out.getvalue()


def load(page, data):
    if page.is_visible('#clearFiles'):
        page.click('#clearFiles')
    page.set_input_files('#fileInput', {'name': 'texto.pdf', 'mimeType': 'application/pdf', 'buffer': data})
    page.wait_for_function('!busy && entriesNow().length === 1')


def rule(page, search, replacement):
    page.fill('.findBox', search)
    page.fill('.replBox', replacement)


def run(page, whole=True, case=True, ocr=False, faithful=True, allow_block=False):
    flags = (whole, case, ocr, faithful)
    page.select_option('#fitMode54','faithful' if faithful else 'flexible')
    for key, enabled in zip(('wholeWord', 'matchCase', 'ocrEnabled'), flags[:3]):
        page.locator('#' + key).set_checked(enabled)
    page.evaluate('window.previousTestOutput = output')
    page.evaluate('previewBatch()')
    page.click('#runBtn')
    page.wait_for_function('!busy && output !== null && output !== window.previousTestOutput')
    result = page.evaluate("""async () => {
      const r = output.results.get('texto.pdf');
      return {matches: r.matches, error: r.error, status: r.verification?.status,
              issues: r.verification?.pages.map(n => n.code),
              bytes: Array.from(new Uint8Array(await r.blob.arrayBuffer()))};
    }""")
    data = bytes(result.pop('bytes'))
    if not allow_block:
        assert not result['error'] and result['status'] != 'failed', (flags, result)
    return result, data


def compare(data, expected, font='Courier'):
    # Con avances idénticos podemos comprobar cada píxel frente a un PDF independiente.
    with pymupdf.open(stream=data, filetype='pdf') as actual, \
            pymupdf.open(stream=document(expected, font), filetype='pdf') as model:
        assert len(actual) == 1
        a, b = actual[0], model[0]
        assert a.rect == b.rect
        assert a.get_text(sort=True).split() == b.get_text(sort=True).split(), a.get_text(sort=True)
        assert a.get_pixmap(dpi=144).samples == b.get_pixmap(dpi=144).samples, expected


def check_options(page):
    load(page, document('[ PATO PATOS pato Pato ]'))
    rule(page, 'PATO', 'PASO')
    choices = {
        (True, True): (1, '[ PASO PATOS pato Pato ]'),
        (True, False): (3, '[ PASO PATOS PASO PASO ]'),
        (False, True): (2, '[ PASO PASOS pato Pato ]'),
        (False, False): (4, '[ PASO PASOS PASO PASO ]'),
    }
    for flags in product((False, True), repeat=4):
        result, data = run(page, *flags)
        count, expected = choices[flags[:2]]
        assert result['matches'] == count and result['status'] == 'verified', (flags, result)
        compare(data, expected)


def check_letters(page):
    original = document('[ PATO ]', 'Helvetica')
    load(page, original)
    for search, whole in [('T', True), ('t', False), ('pato', True)]:
        rule(page, search, 'S')
        result, data = run(page, whole=whole)
        assert result['matches'] == 0 and result['status'] == 'unchanged', result
        assert data == original
    # Helvetica S is wider than T; faithful mode must not compress it.
    rule(page, 'T', 'S')
    result, data = run(page, whole=False, allow_block=True)
    assert result['matches'] == 0 and result['status'] == 'failed', result
    assert 'DESBORDE' in result['issues'] and data == original, result
    # A shorter glyph keeps the original advance. Verify the gap and unchanged neighbors.
    rule(page, 'T', 't')
    result, data = run(page, whole=False)
    assert result['matches'] == 1 and result['status'] == 'review', result
    assert 'TEXT_GAP_REVIEW' in result['issues'], result
    with pymupdf.open(stream=data, filetype='pdf') as edited, \
            pymupdf.open(stream=original, filetype='pdf') as source:
        a, b = edited[0], source[0]
        assert a.get_text(sort=True).split() == ['[', 'PAt', 'O', ']', '1234567890'], a.get_text(sort=True)
        left, _, right, _ = b.search_for('T')[0]
        for clip in ((0, 0, left - 1, 140), (right + 1, 0, 430, 140), (0, 55, 430, 140)):
            assert a.get_pixmap(dpi=144, clip=clip).samples == b.get_pixmap(dpi=144, clip=clip).samples
    load(page, document('[ papagayo ]'))
    rule(page, 'A', 'E')
    result, data = run(page, whole=False, case=False)
    assert result['matches'] == 3 and result['status'] == 'verified', result
    compare(data, '[ pEpEgEyo ]')


def check_import(page):
    load(page, document('[ ÁRBOL árbol piña X X1 X_ ]'))
    page.click('#clearPairs')
    csv = 'Buscar,Reemplazar con\nÁRBOL,árbol\nárbol,ÁRBOL\npiña,NiÑa\nX,x\n'
    page.set_input_files('#importInput', {'name': 'lista.csv', 'mimeType': 'text/csv', 'buffer': csv.encode()})
    page.wait_for_function('!busy && getPairs().length === 4')
    result, data = run(page)
    assert result['matches'] == 4 and result['status'] == 'verified', result
    compare(data, '[ árbol ÁRBOL NiÑa x X1 X_ ]')
    page.click('#clearPairs')


def check_scan(page):
    with pymupdf.open(stream=document('Documento de prueba', 'Helvetica'), filetype='pdf') as doc, \
            pymupdf.open() as scan:
        img = doc[0].get_pixmap(dpi=144)
        sheet = scan.new_page(width=430, height=140)
        sheet.insert_image(sheet.rect, pixmap=img)
        assert not sheet.get_text()
        original = scan.tobytes(deflate=True)
    load(page, original)
    rule(page, 'PRUEBA', 'ENSAYO')
    for ocr, faithful, case, issue in [
        (False, False, False, 'SCAN_NOT_CHECKED'),
        (True, True, False, 'SCAN_REQUIRES_RETOUCH'),
        (True, False, True, 'OCR_VISUAL_REVIEW'),
    ]:
        result, data = run(page, case=case, ocr=ocr, faithful=faithful)
        assert issue in result['issues'] and result['matches'] == 0 and data == original, result
    result, data = run(page, case=False, ocr=True, faithful=False)
    assert result['status'] == 'review' and 'OCR_VISUAL_REVIEW' in result['issues'], result
    assert result['matches'] == 1
    with pymupdf.open(stream=data, filetype='pdf') as edited, \
            pymupdf.open(stream=original, filetype='pdf') as source:
        assert edited[0].get_text().strip() == 'ENSAYO'
        for clip in ((0, 0, 155, 140), (0, 55, 430, 140)):
            assert edited[0].get_pixmap(dpi=144, clip=clip).samples == source[0].get_pixmap(dpi=144, clip=clip).samples


def test_words():
    with sync_playwright() as tools:
        browser = tools.chromium.launch(executable_path=chromium_path(), headless=True)
        page = browser.new_page(offline=True)
        errors = []
        page.on('pageerror', lambda err: errors.append(str(err)))
        page.route('https://editor.test/', lambda route: route.fulfill(path=APP, content_type='text/html'))
        page.goto('https://editor.test/')
        page.evaluate("byId('zip46').checked=false")
        page.click('details:has(#wholeWord) > summary')
        check_options(page)
        check_import(page)
        check_scan(page)
        check_letters(page)
        assert not errors, errors
        browser.close()
    print('16 combinaciones, letras, palabras, acentos, CSV, píxeles y OCR comprobados.')


if __name__ == '__main__':
    test_words()
