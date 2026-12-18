"""Importación local de listas y conservación del último resultado ante errores."""
from base64 import b64decode
from pathlib import Path

from playwright.sync_api import sync_playwright

from browser_support import chromium_path
from test_archives import make_zip
from test_dates import pdf

APP, = Path(__file__).resolve().parents[1].glob('Editor PDF *.html')


def workbook(page, rows, kind='xlsx'):
    encoded = page.evaluate("""([rows, kind]) => {
      const book = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), 'Reglas');
      XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Ignorar','Otra hoja']]), 'Notas');
      return XLSX.write(book, {type:'base64', bookType:kind, compression:true});
    }""", [rows, kind])
    return b64decode(encoded)


def test_rule_import():
    with sync_playwright() as tools:
        browser = tools.chromium.launch(executable_path=chromium_path(), headless=True)
        page = browser.new_page(offline=True)
        errors = []
        page.on('pageerror', lambda err: errors.append(str(err)))
        page.route('https://editor.test/', lambda route: route.fulfill(path=APP, content_type='text/html'))
        page.goto('https://editor.test/')

        def load(name, data, error=None):
            page.set_input_files('#importInput', {
                'name': name, 'buffer': bytes(data), 'mimeType': 'application/octet-stream',
            })
            page.wait_for_function("!busy && !byId('rulesStatus').hidden")
            status = page.locator('#rulesStatus')
            message = status.text_content()
            assert status.evaluate("el => el.classList.contains('error')") == bool(error), (name, message)
            assert (error or name) in message, (name, message)
            assert page.is_enabled('#importBtn')

        def pairs():
            return page.evaluate('getPairs().map(({find,repl}) => [find,repl])')

        load('lista.txt', 'Buscar;Reemplazar por\r\nALFA;BETA\r\n'.encode('utf-8-sig'))
        load('lista.csv', b'"Uno, dos","Dijo ""hola"""\nBorrar,\n')
        load('lista.tsv', 'Señal\tCafé\n'.encode())
        load('lista.xls', workbook(page, [['Antes', 'Después'], ['Mar', 'Sol']], 'xls'))
        xlsx = workbook(page, [['Río', 'Lago']])
        load('lista.xlsx', xlsx)
        expected = [['ALFA', 'BETA'], ['Uno, dos', 'Dijo "hola"'], ['Borrar', ''],
                    ['Señal', 'Café'], ['Mar', 'Sol'], ['Río', 'Lago']]
        assert pairs() == expected, pairs()

        # Un PDF realmente editado permite detectar también la pérdida del resultado descargable.
        page.set_input_files('#fileInput', {
            'name': 'original.pdf', 'buffer': pdf('ALFA'), 'mimeType': 'application/pdf',
        })
        page.wait_for_function('!busy && groups.length === 1')
        page.evaluate("async () => { byId('zip46').checked = false; await previewBatch(); await runBatch(); }")
        assert page.evaluate("output.results.get('original.pdf').matches === 1")
        blob = page.evaluate_handle("output.results.get('original.pdf').blob")

        corrupt = bytearray(xlsx)
        corrupt[corrupt.index(b'PK\x01\x02') + 16] ^= 1
        entry = [('[Content_Types].xml', b'abc')]
        empty_crc = make_zip(entry, declared=0)
        excess = [['Buscar', 'Reemplazar']] + [['A', 'B']] * 2001
        rejected = [
            ('incompleto.csv', b'A,B\nSin destino', 'dos columnas'),
            ('comillas.csv', b'A,B\nC,"incompleto', 'comillas'),
            ('comillas_interiores.csv', b'A,B\nC,ab"cd', 'comillas'),
            ('error.xlsx', workbook(page, [['A', 'B'], ['C', {'t': 'e', 'v': 7}]]), 'celda'),
            ('extra.csv', b'A,B,C', 'dos columnas'),
            ('sin_origen.tsv', b'\tB', 'dos columnas'),
            ('codificacion.txt', b'A,\xff', 'UTF-8'),
            ('celda.csv', b'A,' + b'B' * 4097, '4.096'),
            ('grande.csv', bytes(8 * 2**20 + 1), '8 MiB'),
            ('filas.csv', b'A,B\n' * 2001, '2.000'),
            ('acumulado.csv', b'A,B\n' * (2001 - len(expected)), '2.000'),
            ('texto.xls', b'A,B', 'formato XLS'),
            ('texto.xlsx', b'A,B', 'formato XLSX'),
            ('parcial.xlsx', workbook(page, [['A', 'B'], ['C']]), 'dos columnas'),
            ('filas.xlsx', workbook(page, excess), '2.001'),
            ('truncado.xlsx', xlsx[:-10], 'dañado'),
            ('crc.xlsx', corrupt, 'CRC'),
            ('vacio.xlsx', empty_crc, 'CRC'),
            ('tamano.xlsx', make_zip(entry, declared=2), 'no coincide'),
            ('limite.xlsx', make_zip(entry, declared=32 * 2**20 + 1), '32 MiB'),
        ]
        for name, data, reason in rejected:
            load(name, data, reason)
            assert pairs() == expected, name
            assert page.evaluate("old => output?.results.get('original.pdf')?.blob === old", blob), name
            assert page.is_enabled('#zipBtn'), name

        load('corregida.csv', b'C,D')
        assert pairs() == expected + [['C', 'D']] and page.evaluate('output === null')
        assert not errors, errors
        browser.close()
    print(f'TXT, CSV, TSV, XLS y XLSX. {len(rejected)} listas rechazadas sin perder reglas ni resultados.')


if __name__ == '__main__':
    test_rule_import()
