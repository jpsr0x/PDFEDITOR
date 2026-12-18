"""Regresión de 46 entradas y 12 reglas con MuPDF y Poppler, sin documentos personales."""
import base64
import io
import math
import os
import subprocess
from collections import Counter
from pathlib import Path
from tempfile import TemporaryDirectory

import pymupdf as fitz
from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright
from browser_support import chromium_path
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas

# Regla, búsqueda, destino, documentos con cambios, sustituciones permitidas.
CASES = [
    ('palabra', 'Casa', 'Mesa', 16, 18),
    ('ausente', 'Irrepetible', 'Mesa', 0, 0),
    ('larga', 'Casa', 'Edificio comercial', 13, 15),
    ('mes', '', '', 8, 9),
    ('frase', 'Casa Azul', 'Mesa Roja', 4, 4),
    ('corta', 'Casa', 'A', 31, 44),
    ('parcial', 's', 'n', 1, 1),
    ('idéntica', 'Casa', 'Casa', 0, 0),
    ('borrado', 'Casa', '', 31, 44),
    ('acentos', 'Árbol', 'Niño', 1, 1),
    ('fecha', '15/09/2026', '15/10/2026', 6, 7),
    ('flexible', 'Casa', 'Maquinaria', 31, 44),
]


def make(d):
    pdfmetrics.registerFont(TTFont('Vera', 'Vera.ttf'))

    def pdf(n, lines, font='Helvetica', deco=None):
        c = Canvas(str(d / (n + '.pdf')), pagesize=(490, 320), invariant=True)
        c.setFont(font, 14)
        for j, s in enumerate(lines):
            if s == '--':
                c.showPage()
                c.setFont(font, 14)
                continue
            if isinstance(s, str):
                c.drawString(45, 278 - 28 * j, s)
            else:
                c.drawString(*s)
        if deco:
            deco(c)
        c.showPage()
        c.save()

    def header(x=200, space=103, y=0):
        return [
            (40, 250 - y, 'Ingreso:'), (175, 250 - y, '01/01/2026  07:25'),
            (40, 226 - y, 'Última evolución:'), (x, 226 - y, '15/09/2026'),
            (x + space, 226 - y, '10:45'), (40, 202 - y, 'Profesional:'), (175, 202 - y, 'Ejemplo')
        ]

    pdf('01-normal', ['Prueba inicial', 'Casa Azul, casa y CASAS.', 'Fijo'])
    pdf('02-final', ['Prueba', 'Casa'])
    pdf('03-texto-largo', ['Casa', '--', 'Texto en otra página'])
    pdf('04-sin-cambio', ['Prueba completa', 'Campo estable'])
    pdf('05-cabecera', header())
    pdf('06-cabeceraPalabra', header() + [(45, 150, 'Casa')])
    pdf('07-cabeceraSinHora', header(185)[:4])
    pdf('08-ancho', [(45, 230, 'Casa'), (81, 230, 'Z')])
    pdf('09-grid', [(45, 230, 'Casa')], deco=lambda c: c.rect(40, 222, 43, 25))
    pdf('10-cabeceraPagina', header() + ['--', (45, 150, 'Casa')])
    pdf('11-fecha', ['Evolución: 15/09/2026 12:01', 'Fecha de nacimiento: 15/09/2026', 'Antecedentes: 15/09/2026'])
    pdf('12-fechaISO', ['Evolución: 2026-09-15 12:01', 'Ingreso: 2026-07-09', 'Fecha de nacimiento: 2026-09-15'])
    pdf('13-fechaTexto', ['Evolución: 15 de Septiembre de 2026 12:01'])
    pdf('14-fechaContexto', ['Factura: 15/09/2026', 'Código: 2026-09-15', 'Período: 2026-09'])
    pdf('15-muchos', ['Casa Casa Casa', 'Prueba', 'Casa Casa'])
    pdf('16-courier', ['Casa Azul'], 'Courier')
    pdf('17-times', ['Casa Azul'], 'Times-Roman')
    pdf('18-negrita', ['Casa Azul'], 'Helvetica-Bold')
    pdf('19-rojo', [], deco=lambda c: (c.setFillColorRGB(0.7, 0.1, 0.4), c.drawString(60, 180, 'Casa Roja')))
    pdf('20-incrustado', ['Casa Azul', 'Mesa Roja'], 'Vera')
    pdf('21-comentario', ['Casa'], deco=lambda c: c.addLiteral('% /ByteRange [0 7 14 21]'))
    pdf('22-rótulo', ['Casa', 'Rótulo', 'Árbol, niño y pingüino.'])
    pdf('23-cabeceras', header(188, 85) + header(204, 92, 105))
    pdf('24-doble', ['Casa Azul Casa Azul', 'CAMPO DE PRUEBA'])
    pdf('25-sola', ['Casa'])
    pdf('26-unido', ['Casablanca', 'UnaCASA', 'casa1', 'La Casa', 'áCasa', 'casas'])
    pdf('27-enlaces', ['Casa', 'Documento de ejemplo'], deco=lambda c: c.linkURL('https://example.invalid', (45, 245, 180, 266)))
    pdf('28-largo', [(10, 177, 'Casa')])
    pdf('29-cerca', [(420, 186, 'Casa')])
    pdf('30-tres', ['Casa', '--', 'Casa', '--', 'Casa'])
    pdf('31-conEspacios', ['Esta Casa tiene varios espacios'])
    pdf('32-lateral', ['Casa'], deco=lambda c: (c.saveState(), c.translate(195, 50), c.rotate(90), c.drawString(0, 0, 'Casa'), c.restoreState()))
    pdf('33-no-visible', ['Fijo'], deco=lambda c: c.addLiteral('BT /F1 12 Tf 3 Tr 1 0 0 1 60 150 Tm (Casa) Tj ET'))
    pdf('34-vacio', [])
    pdf('35-protegido', ['Casa'])
    doc = fitz.open(d / '35-protegido.pdf')
    b = doc.tobytes(encryption=fitz.PDF_ENCRYPT_AES_256, user_pw='muestra', owner_pw='control')
    doc.close()
    (d / '35-protegido.pdf').write_bytes(b)
    pdf('36-fechaFinal', ['Última evolución: 15/09/2026 10:45'])
    pdf('37-acro', ['Casa', 'Fijo'], deco=lambda c: c.acroForm.textfield(name='texto', x=60, y=60, width=170, height=20, value='Ejemplo'))
    pdf('38-entrada', ['Mesa', 'Azul'])
    pdf('39-margen', [(26, 12, 'Casa')])
    pdf('40-especial', ['Casa (datos) \\ []'])
    for rot in (90, 180, 270):
        doc = fitz.open(d / '01-normal.pdf')
        doc[0].set_rotation(rot)
        doc.save(d / f'R{rot}.pdf')
        doc.close()
    doc = fitz.open(d / '01-normal.pdf')
    doc[0].set_cropbox(fitz.Rect(30, 15, 460, 280))
    doc.save(d / 'Crop.pdf')
    doc.close()
    (d / 'mal.pdf').write_bytes(b'no es un pdf')
    (d / 'cero.pdf').write_bytes(b'')


def apply_rule(page, paths, case, src, dest):
    if page.is_visible('#clearFiles'):
        page.click('#clearFiles')
    page.set_input_files('#fileInput', paths)
    page.wait_for_function('n=>!busy && Number(byId("pdfCount").textContent)===n', arg=len(paths))
    # Activar la alineación para detectar cualquier cambio en cabeceras ajenas a la regla.
    page.evaluate("""opts=>{
        for (const [id,checked] of Object.entries(opts)) {
            const el=byId(id);
            el.checked=checked;
            el.dispatchEvent(new Event('change',{bubbles:true}));
        }
    }""", dict(zip46=False, alignHeader43=True, wholeWord=case != 'parcial', matchCase=False,
               repair46=True, ocrEnabled=False))
    page.select_option('#fitMode54', 'flexible' if case == 'flexible' else 'faithful')
    if case == 'mes':
        page.select_option('#ruleBlock', 'months')
        page.check('#monthBlocks input[value="9"]')
        page.check('#targetMonthGrid input[value="10"]')
    else:
        page.select_option('#ruleBlock', 'manual')
        page.fill('.findBox', src)
        page.fill('.replBox', dest)
    page.click('#previewBatchBtn')
    page.wait_for_function('!busy', timeout=60000)
    page.click('#runBtn')
    page.wait_for_function('!busy && !!output', timeout=120000)
    return page.evaluate("""async()=>Promise.all([...output.results].map(async ([name,r])=>{
        const reader=new FileReader();
        const data=await new Promise((resolve,reject)=>{
            reader.onerror=()=>reject(reader.error);
            reader.onload=()=>resolve(reader.result.split(',')[1]);
            reader.readAsDataURL(r.blob);
        });
        return {name,edits:r.edits||[],matches:r.matches,aligned:r.aligned,data};
    }))""")


def structure(page):
    return (
        page.mediabox, page.cropbox, page.trimbox, page.bleedbox, page.artbox, page.rect,
        page.rotation, page.get_label(),
        [(l['kind'], l['from'], l.get('uri'), l.get('to'), l.get('page')) for l in page.get_links()],
        [(a.type, a.rect, a.info, a.flags) for a in page.annots()],
        [(w.field_name, w.field_type, w.field_value, w.rect) for w in page.widgets()],
        [(i['digest'], i['bbox'], i['transform']) for i in page.get_image_info(hashes=True)],
    )


def render(data, page, engine):
    if engine == 'mupdf':
        pixels = page.get_pixmap(dpi=144, alpha=False)
        return Image.frombytes('RGB', (pixels.width, pixels.height), pixels.samples)
    cmd = [os.environ.get('PDFTOPPM', 'pdftoppm'), '-r', '144', '-cropbox', '-singlefile',
           '-f', str(page.number + 1), '-l', str(page.number + 1), '-']
    raw = subprocess.check_output(cmd, input=data, stderr=subprocess.PIPE)
    with Image.open(io.BytesIO(raw)) as image:
        return image.convert('RGB')


def compare(source, final, edits, key):
    with fitz.open(stream=source, filetype='pdf') as a, fitz.open(stream=final, filetype='pdf') as b:
        assert not b.is_repaired and len(a) == len(b) and a.metadata == b.metadata, key
        assert a.get_toc() == b.get_toc() and a.get_xml_metadata() == b.get_xml_metadata(), key
        for i, (p, q) in enumerate(zip(a, b), 1):
            assert structure(p) == structure(q), (key, i)
            areas = [rect for e in edits if e['page'] == i for rect in (e.get('areas') or [e['box']])]
            if not areas:
                assert p.get_text() == q.get_text(), (key, i)
            for engine in ('mupdf', 'poppler'):
                left, right = render(source, p, engine), render(final, q, engine)
                assert left.size == right.size, (key, i, engine)
                diff = ImageChops.difference(left, right)
                assert bool(diff.getbbox()) == bool(areas), (key, i, engine)
                for x0, y0, x1, y1 in areas:
                    bounds = (math.floor(x0*2), math.floor(y0*2), math.ceil(x1*2), math.ceil(y1*2))
                    diff.paste((0, 0, 0), bounds)
                assert not diff.getbbox(), (key, i, engine, diff.getbbox())
        return len(a)


def run():
    from test_dates import APP

    with sync_playwright() as tools, TemporaryDirectory() as tmp:
        make(Path(tmp))
        paths = sorted(Path(tmp).glob('*.pdf'))
        original = {f.name: f.read_bytes() for f in paths}
        assert len(original) == 46
        browser = tools.chromium.launch(executable_path=chromium_path(), headless=True)
        page = browser.new_page(offline=True, locale='es-ES')
        errors = []
        page.on('pageerror', lambda err: errors.append(str(err)))
        page.route('https://editor.test/', lambda r: r.fulfill(path=APP, content_type='text/html'))
        page.goto('https://editor.test/')
        total = Counter()
        for case, src, dest, changed, count in CASES:
            records = apply_rule(page, paths, case, src, dest)
            assert len(records) == 46 and {r['name'] for r in records} == set(original), case
            assert sum(r['matches'] for r in records) == count, case
            assert sum(bool(r['matches']) for r in records) == changed, case
            for rec in records:
                name = rec['name']
                key = (case, name)
                source, final = original[name], base64.b64decode(rec['data'], validate=True)
                assert (source != final) == bool(rec['matches']), key
                if case not in ('mes', 'fecha'):
                    assert not rec['aligned'], key
                if source != final:
                    total['páginas comparadas'] += compare(source, final, rec['edits'], key)
            total.update(dict(casos=len(records), cambios=count, modificados=changed, intactos=len(records)-changed))
            print(case, changed, 'PDF modificados,', count, 'sustituciones', flush=True)
        assert not errors, errors
        assert all(original[f.name] == f.read_bytes() for f in paths)
        print(dict(total))
        browser.close()


if __name__ == '__main__':
    run()
