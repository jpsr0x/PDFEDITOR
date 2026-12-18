"""El texto seleccionable y los contornos independientes deben coincidir."""
from pathlib import Path

import pymupdf
from playwright.sync_api import sync_playwright
from browser_support import chromium_path

APP, = Path(__file__).resolve().parents[1].glob('Editor PDF *.html')


def document(word='LI', missing=False, draw=True):
    # Cada letra tiene un avance de 20 puntos. Solo el formulario pinta la tinta.
    shapes = {'L': [(2, 0), (2, 16), (6, 16), (6, 4), (16, 4), (16, 0)],
              'I': [(8, 0), (8, 16), (12, 16), (12, 0)]}
    with pymupdf.open() as doc:
        page = doc.new_page(width=150, height=90)

        def obj(dictionary, stream=None):
            ref = doc.get_new_xref()
            doc.update_object(ref, f'<<{dictionary}>>')
            if stream is not None:
                doc.update_stream(ref, stream.encode('ascii'))
            return f'{ref} 0 R'

        proc = obj('', '1 0 0 0 1 1 d1\n')
        cmap = obj('', '''/CIDInit /ProcSet findresource begin
12 dict begin begincmap
/CIDSystemInfo << /Registry (Synthetic) /Ordering (Unicode) /Supplement 0 >> def
/CMapName /TestUnicode def
/CMapType 2 def
1 begincodespacerange <00> <FF> endcodespacerange
2 beginbfchar <01> <004C> <02> <0049> endbfchar
endcmap CMapName currentdict /CMap defineresource pop end end''')
        font = obj(f'''/Type /Font /Subtype /Type3 /FontMatrix [1 0 0 1 0 0]
            /FontBBox [0 0 1 1] /FirstChar 1 /LastChar 2 /Widths [1 1]
            /Encoding << /Type /Encoding /Differences [1 /C1 /C2] >>
            /CharProcs << /C1 {proc} /C2 {proc} >> /ToUnicode {cmap}''')
        paths = 'q\n0.2 0.3 0.4 rg\n1 0 0 1 30 40 cm\n'
        for i, char in enumerate(word):
            if missing and i == 1:
                continue
            paths += f'{i * 20} 0 m\nh\n'
            for j, (x, y) in enumerate(shapes[char]):
                paths += f'{i * 20 + x} {y} {"l" if j else "m"}\n'
            paths += 'h\n'
        form = obj('/Type /XObject /Subtype /Form /BBox [0 0 150 90] /Resources <<>>',
                   paths + 'f\nQ\n')
        codes = ' 0 '.join('<01>' if c == 'L' else '<02>' for c in word)
        paint = 'q /Drawing Do Q\n' if draw else ''
        contents = obj('', f'{paint}0 0 10 10 re f\nBT /F1 20 Tf 30 40 Td [{codes}] TJ ET')
        doc.xref_set_key(page.xref, 'Resources', f'<< /Font << /F1 {font} >> /XObject << /Drawing {form} >> >>')
        doc.xref_set_key(page.xref, 'Contents', contents)
        return doc.tobytes()


def read(data):
    with pymupdf.open(stream=data, filetype='pdf') as doc:
        return doc[0].get_text().strip(), doc[0].get_pixmap(dpi=144).samples


def test_outlines():
    original, expected = document(), document('IL')
    assert read(original)[0] == 'LI' and read(expected)[0] == 'IL'
    assert read(original)[1] != read(expected)[1]
    # Un recurso sin Do conserva los contornos en el PDF pero no los muestra.
    unused = document(draw=False)
    assert read(unused)[0] == 'LI' and read(unused)[1] != read(original)[1]
    assert read(unused)[1] == read(document('IL', draw=False))[1]
    with sync_playwright() as tools:
        browser = tools.chromium.launch(executable_path=chromium_path(), headless=True)
        page = browser.new_page(offline=True)
        page.route('https://editor.test/', lambda route: route.fulfill(path=APP, content_type='text/html'))
        page.goto('https://editor.test/')
        for data, dest, status, code in (
            (original, 'IL', 'verified', None),
            (document(missing=True), 'IL', 'review', 'OUTLINES_REVIEW'),
            (original, 'IX', 'review', 'OUTLINES_REVIEW'),
            (unused, 'IL', 'failed', 'OUTLINES_INVISIBLE'),
        ):
            for faithful in (True, False):
                result = page.evaluate("""async ([bytes, repl, faithful]) => {
                  byId('preserveOriginalDesign').checked = faithful;
                  const file = new File([Uint8Array.from(bytes)], 'tipo3.pdf', {type:'application/pdf'});
                  const r = await processFile({file, name:file.name}, [{find:'LI', repl}], true, true, false);
                  return {status:r.verification.status, matches:r.matches, issues:r.verification.pages,
                          data:Array.from(new Uint8Array(await r.blob.arrayBuffer()))};
                }""", [list(data), dest, faithful])
                output = bytes(result.pop('data'))
                assert result['status'] == status, result
                if status == 'verified':
                    assert result['matches'] == 1, result
                    assert read(output) == read(expected)
                else:
                    assert result['matches'] == 0, result
                    assert any(issue['code'] == code for issue in result['issues']), result
                    assert output == data
        browser.close()
    print('Tipo 3 verificado en ambos modos. Sin contorno visible o letra, original intacto.')


if __name__ == '__main__':
    test_outlines()
