"""Compara búsqueda y verificación con el mismo documento sintético en Chromium."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
from statistics import median

from playwright.sync_api import sync_playwright

from browser_support import chromium_path

APP = Path(__file__).resolve().parents[1] / 'Editor PDF 5.5.1.html'

# Ambos editores usan el mismo texto y las mismas 48 zonas excluidas. Cada
# medición incluye la comprobación del resultado y excluye la apertura del HTML.
PREPARE = r"""async () => {
  const rules = compilePairs([{find:'ALFA',repl:'BETA'}, {find:'café',repl:'luz'},
                              {find:'Enero',repl:'Marzo'}], true, false);
  function search(text) {
    let hits = 0;
    for (let i = 0; i < 10000; i++) hits += findMatches(text, rules).length;
    if (hits !== 20000) throw Error('Recuento incorrecto');
  }
  const pdf = await PDFLib.PDFDocument.create();
  pdf.addPage([595,842]).drawText('Vista de control', {x:40,y:420,size:12});
  const {default: mu} = await loadLocalMuPDF();
  const doc = mu.Document.openDocument(await pdf.save(), 'application/pdf');
  const a = doc.loadPage(0), b = doc.loadPage(0);
  const masks = Array.from({length:48}, (_,i) => {
    const x = 5 + (i % 3) * 85, y = 25 + Math.floor(i / 3) * 30;
    return [x, y, x + 70, y + 15];
  });
  const cases = {
    ascii: () => search('LOTE ALFA 2026: 15 de Enero de 2026. Prueba de integridad y verificacion de resultados.'),
    unicode: () => search('Café o cafe\u0301, versión 5. Última actualización de documentación y prueba de resultados.'),
    pixeles: () => {
      for (let i = 0; i < 20; i++) {
        if (sameRasterOutsideAreas(a, b, masks, mu) !== true) throw Error('Diferencia de píxeles');
      }
    }
  };
  window.sample = () => Object.fromEntries(Object.entries(cases).map(([key, fn]) => {
    const start = performance.now();
    fn();
    return [key, +(performance.now() - start).toFixed(2)];
  }));
  window.release = () => { b.destroy(); a.destroy(); doc.destroy(); };
}"""


def serve_html(path):
    return lambda route: route.fulfill(path=path, content_type='text/html')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--base', type=Path, help='HTML original de confianza para la comparación')
    args = parser.parse_args()
    files = {'base': args.base, 'actual': APP} if args.base else {'actual': APP}
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=chromium_path(), headless=True)
        pages = {}
        samples = {}
        for name, path in files.items():
            page = browser.new_page(offline=True)
            page.route('https://editor.test/', serve_html(path))
            page.goto('https://editor.test/')
            page.evaluate(PREPARE)
            page.evaluate('sample()')  # Calentamiento
            pages[name] = page
            samples[name] = dict(sha256=sha256(path.read_bytes()).hexdigest(), muestras_ms=[])
        for i in range(7):
            for name in (reversed(pages) if i % 2 else pages):
                samples[name]['muestras_ms'].append(pages[name].evaluate('sample()'))
        for name, page in pages.items():
            page.evaluate('release()')
            rows = samples[name]['muestras_ms']
            samples[name]['mediana_ms'] = {key: median(row[key] for row in rows) for key in rows[0]}
        print(json.dumps(dict(chromium=browser.version, **samples), indent=2))
        browser.close()


if __name__ == '__main__':
    main()
