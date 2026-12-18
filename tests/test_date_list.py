"""Quitar la hora de los valores de la lista sin modificar los relojes del PDF."""
from pathlib import Path

from playwright.sync_api import sync_playwright
from browser_support import chromium_path
import pymupdf

from test_dates import pdf

APP, = Path(__file__).resolve().parents[1].glob('Editor PDF *.html')


def test_date_list():
    with sync_playwright() as tools:
        browser = tools.chromium.launch(executable_path=chromium_path(), headless=True)
        page = browser.new_page(offline=True)
        errors = []
        page.on('pageerror', lambda err: errors.append(str(err)))
        page.route('https://editor.test/', lambda route: route.fulfill(path=APP, content_type='text/html'))
        page.goto('https://editor.test/')

        def pairs():
            return page.evaluate('getPairs().map(({find,repl})=>[find,repl])')

        # La lista manual permite editar texto sin abrir los ajustes de fechas.
        assert page.is_hidden('#sourceYear') and page.is_hidden('#reviewOrder')
        assert page.is_visible('#runStatus') and 'fechas' not in page.inner_text('#runStatus')
        assert page.evaluate("""[...document.querySelectorAll('[aria-describedby]')].every(el =>
          el.getAttribute('aria-describedby').split(' ').every(id => document.getElementById(id)))""")
        page.fill('.findBox', 'Árbol')
        page.fill('.replBox', 'áRBOL')
        assert pairs() == [['Árbol', 'áRBOL']] and page.is_hidden('#sourceYear')
        page.click('#clearPairs')
        page.click('#dateOptions > summary')
        page.select_option('#reviewOrder', 'dmy')
        page.check('#targetMonthGrid [value="8"]')
        page.locator('.findBox').press_sequentially('01/07/2026 16:48:05')
        page.locator('.findBox').press('Tab')
        page.fill('.replBox', '01/08/2026 19:24')
        page.locator('.replBox').press('Tab')
        assert pairs() == [['01/07/2026', '01/08/2026']], pairs()

        examples = [
            ('SESIÓN: 01/07/2026 16:48 | ATENCION', 'SESIÓN: 01/07/2026 | ATENCION'),
            ('Jueves, 16 de julio de 2026 16:17', 'Jueves, 16 de julio de 2026'),
            ('07/25/2026 4:48 p. m.', '07/25/2026'),
            ('2026-07-01T16:48:10', '2026-07-01'),
            ('Hora 16:48', 'Hora 16:48'),
            ('2026-07 16:48', '2026-07 16:48'),
            ('31/02/2026 16:48', '31/02/2026 16:48'),
            ('01/07/2026 16:48:88', '01/07/2026 16:48:88'),
            ('01/07/2026 16:48-17:00', '01/07/2026 16:48-17:00'),
        ]
        assert page.evaluate('rows=>rows.map(dateListValue)', [a for a, _ in examples]) == [b for _, b in examples]
        page.click('#clearPairs')
        csv = b'Buscar;Reemplazar\n01/07/2026 16:48;01/08/2026 19:24\n'
        page.set_input_files('#importInput', {'name': 'lista.csv', 'buffer': csv, 'mimeType': 'text/csv'})
        page.wait_for_function("!busy && byId('rulesStatus').textContent.includes('lista.csv')")
        assert pairs() == [['01/07/2026', '01/08/2026']]
        original = pdf('SESIÓN: 01/07/2026 16:48 | ATENCION (VISITA) DOMICILIARIA',
                       'SESIÓN: 01/07/2026 08:19:05 | OTRO REGISTRO',
                       'Fecha de nacimiento: 01/07/2026 16:48', 'Turno 16:48')
        page.set_input_files('#fileInput', {'name': 'original.pdf', 'buffer': original, 'mimeType': 'application/pdf'})
        page.wait_for_function('!busy && groups.length === 1')
        page.evaluate("byId('zip46').checked=false")
        page.evaluate('async()=>{await previewBatch();await runBatch()}')
        result = page.evaluate("""async()=>{
          const r=output.results.get('original.pdf');
          return {bytes:Array.from(new Uint8Array(await r.blob.arrayBuffer())), count:r.matches,
                  status:r.verification.status, notes:r.verification.pages};
        }""")
        assert result['count'] == 2 and result['status'] != 'failed', result['notes']
        with pymupdf.open(stream=original, filetype='pdf') as before, \
                pymupdf.open(stream=bytes(result['bytes']), filetype='pdf') as after:
            text = ' '.join(after[0].get_text(sort=True).split())
            assert '01/08/2026 16:48 | ATENCION' in text, text
            assert '01/08/2026 08:19:05 | OTRO REGISTRO' in text, text
            assert 'Nacimiento: 01/07/2026 16:48'.lower() in text.lower() and 'Turno 16:48' in text
            for value in ['16:48', '08:19:05']:
                boxes = before[0].search_for(value)
                assert boxes and boxes == after[0].search_for(value)
                for box in boxes:
                    assert before[0].get_pixmap(clip=box, dpi=144).samples == after[0].get_pixmap(clip=box, dpi=144).samples
        # Excel. Dos horas distintas pueden ocultar una contradicción entre reglas.
        page.evaluate("""async()=>{
          const book=XLSX.utils.book_new();
          const sheet=XLSX.utils.aoa_to_sheet([['01/07/2026 12:05','02/08/2026 09:49']]);
          XLSX.utils.book_append_sheet(book,sheet,'Fechas');
          await importRuleFile(new File([XLSX.write(book,{type:'array',bookType:'xlsx'})],'reglas.xlsx'));
        }""")
        assert pairs()[-1] == ['01/07/2026', '02/08/2026'], pairs()
        assert page.is_visible('#ruleConflicts') and page.evaluate('output===null')
        page.evaluate('async()=>{await previewBatch();await runBatch()}')
        assert page.evaluate("output.results.get('original.pdf').matches") == 0
        assert not errors, errors
        browser.close()
    print('Lista manual, CSV y Excel sin horas. Horas y posiciones intactas en el PDF. Conflicto detectado.')


if __name__ == '__main__':
    test_date_list()
