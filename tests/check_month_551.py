"""Aceptación del lote de 5 PDF / 9 páginas. Solo se imprimen recuentos.

Comprueba agosto a diciembre de 2026. Las zonas salen del texto de entrada y
del calendario, sin usar las cajas indicadas por el editor ni sus informes.
"""
import argparse
import calendar
import io
import json
import math
import os
import re
import subprocess
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
import pymupdf as pdf
from PIL import Image

from test_matrix_551 import structure

NUMBER = re.compile(r'(?:[0-3]\d([./-]))08\1(?:2026)|2026([./-])08\2[0-3]\d')
DAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']
LONG = re.compile(r'(?:' + '|'.join(DAYS) + r'),\s*(\d{1,2})\s*de\s*agosto\s*de\s*2026', re.I)
PROTECTED = re.compile(r'generad[ao]\s*el', re.I)


def expected(line, expand):
    if PROTECTED.search(line):
        return line

    def month(m):
        k = 5 if m[2] else 3
        return m[0][:k] + '12' + m[0][k + 2:]

    def written(m):
        day = DAYS[calendar.weekday(2026, 12, int(m[1]))]
        return f'{day}, {m[1]} de Diciembre de 2026'

    line = NUMBER.sub(month, line)
    return LONG.sub(written, line) if expand else line


def text(raw):
    result = subprocess.check_output(['pdftotext', '-layout', '-', '-'], input=raw, stderr=subprocess.PIPE)
    return result.decode().splitlines()


def pixels(raw, page, engine, scale):
    if engine == 'mupdf':
        pix = page.get_pixmap(matrix=pdf.Matrix(scale, scale), alpha=False)
        return np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, pix.n)
    index = str(page.number + 1)
    args = [os.environ.get('PDFTOPPM', 'pdftoppm'), '-cropbox', '-r', str(72 * scale),
            '-singlefile', '-f', index, '-l', index, '-']
    data = subprocess.check_output(args, input=raw, stderr=subprocess.PIPE)
    with Image.open(io.BytesIO(data)) as im:
        return np.array(im)


def rows(page):
    result = defaultdict(list)
    flags = pdf.TEXTFLAGS_RAWDICT & ~pdf.TEXT_PRESERVE_IMAGES
    for block in page.get_text('rawdict', flags=flags)['blocks']:
        for line in block.get('lines', []):
            for span in line['spans']:
                for c in span['chars']:
                    if c['c'].strip():
                        x, y = c['origin']
                        result[round(y, 1)].append((x, c['c'], c['bbox'], span['size'], span['font'], span['color']))
    return {y: sorted(items) for y, items in result.items()}


def area(items):
    return [func(x[2][i] for x in items) for i, func in enumerate([min, min, max, max])]


def regions(before, after, expand, total):
    assert before.keys() == after.keys(), 'Línea nueva o eliminada'
    masks = []
    for y, items in before.items():
        target = after[y]
        source = ''.join(x[1] for x in items)
        result = ''.join(x[1] for x in target)
        assert ''.join(expected(source, expand).split()) == result, 'Texto inesperado'
        allowed = set()
        if PROTECTED.search(source):
            total['protegidas'] += 1
        else:
            for m in NUMBER.finditer(source):
                start = m.start() + (5 if m[2] else 3)
                masks.append(area(items[start:start + 2]))
                allowed.update([start, start + 1])
                total['numéricas'] += 1
                for old, new in zip(items[start:start + 2], target[start:start + 2]):
                    assert abs(old[0] - new[0]) <= .01 and old[3:] == new[3:], 'Cambio de estilo de una cifra'
            m = LONG.search(source) if expand else None
            if m:
                total['escritas'] += 1
                end = m.end()
                new_end = end + len(result) - len(source)
                delta = target[new_end][0] - items[end][0]
                assert -.01 <= delta < 25
                for old, new in zip(items[end:], target[new_end:]):
                    assert old[1] == new[1] and old[3:] == new[3:] and abs(new[0] - old[0] - delta) <= .01
                if abs(delta) > .01:
                    assert re.match(r'\d\d:\d\d\|', source[end:]), 'Se movió algo ajeno a la hora y su detalle'
                    total['horas desplazadas'] += 1
                    end, new_end = len(items), len(target)
                masks.append(area(items[m.start():end] + target[m.start():new_end]))
                allowed.update(range(m.start(), len(items)))
        for j, (old, new) in enumerate(zip(items, target)):
            if j not in allowed:
                assert old[1] == new[1] and old[3:] == new[3:]
                assert abs(old[0] - new[0]) <= .01 and all(abs(x - z) <= .01 for x, z in zip(old[2], new[2]))
    return masks


def check(original, final, expand, scale):
    total = Counter(archivos=1, idénticos=int(original == final))
    wanted = ''.join(expected(line, expand) for line in text(original))
    assert ''.join(wanted.split()) == ''.join(''.join(text(final)).split()), 'Texto distinto según Poppler'
    with pdf.open(stream=original, filetype='pdf') as a, pdf.open(stream=final, filetype='pdf') as b:
        assert len(a) == len(b) and not b.is_repaired and a.metadata == b.metadata
        assert a.get_toc() == b.get_toc() and a.get_xml_metadata() == b.get_xml_metadata()
        assert a.get_page_labels() == b.get_page_labels() and a.embfile_names() == b.embfile_names()
        assert all(a.embfile_get(k) == b.embfile_get(k) for k in a.embfile_names())
        for p, q in zip(a, b):
            total['páginas'] += 1
            assert structure(p) == structure(q)
            masks = regions(rows(p), rows(q), expand, total)
            for engine in ('mupdf', 'poppler'):
                left, right = pixels(original, p, engine, scale), pixels(final, q, engine, scale)
                assert left.shape == right.shape
                diff = np.any(left != right, axis=2)
                total[engine + '_examinados'] += diff.size
                for x0, y0, x1, y1 in masks:
                    box = diff[math.floor(y0 * scale):math.ceil(y1 * scale),
                               math.floor(x0 * scale):math.ceil(x1 * scale)]
                    assert box.any(), 'Falta un cambio visible'
                    box[:] = False
                total[engine + '_fuera'] += int(diff.sum())
                assert not diff.any(), 'Píxeles modificados fuera de la selección'
    return total


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('originales', type=Path)
    parser.add_argument('copias', type=Path)
    parser.add_argument('--ampliar', action='store_true', help='Se permitió ampliar las fechas escritas')
    parser.add_argument('--escala', type=int, default=3, choices=[2, 3, 4])
    args = parser.parse_args()
    files = lambda d: {f.relative_to(d): f for f in d.rglob('*') if f.is_file() and f.suffix.lower() == '.pdf'}
    source, output = files(args.originales), files(args.copias)
    assert len(source) == 5 and source.keys() == output.keys(), 'Se esperan cinco pares con las mismas rutas'
    total = Counter()
    for i, (name, path) in enumerate(source.items(), 1):
        assert not path.samefile(output[name])
        try:
            total.update(check(path.read_bytes(), output[name].read_bytes(), args.ampliar, args.escala))
        except Exception as exc:
            raise SystemExit(f'Fallo en el par {i} ({type(exc).__name__}).') from None
    assert total['páginas'] == 9 and total['protegidas'] == 3 and total['numéricas'] == 17
    assert total['escritas'] == (2 if args.ampliar else 0)
    assert total['horas desplazadas'] == int(args.ampliar) and total['idénticos'] == int(not args.ampliar)
    print(json.dumps(dict(total), ensure_ascii=False))


if __name__ == '__main__':
    main()
