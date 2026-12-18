"""Prueba que el navegador puede ejecutar temporizadores DURANTE cada recorrido."""
from pathlib import Path
from playwright.sync_api import sync_playwright
from browser_support import chromium_path

APP, = Path(__file__).resolve().parents[1].glob('Editor PDF *.html')


def test_responsive():
    with sync_playwright() as tools:
        browser = tools.chromium.launch(executable_path=chromium_path(), headless=True)
        page = browser.new_page(offline=True)
        page.route('https://editor.test/', lambda route: route.fulfill(path=APP, content_type='text/html'))
        page.goto('https://editor.test/')
        # Observa el motor real. Encola un temporizador cuando empieza la primera página.
        # Solo puede dispararse antes de la última si el bucle cede el hilo al navegador.
        result = page.evaluate("""async () => {
          const count = 42;
          const pdf = await PDFLib.PDFDocument.create();
          const font = await pdf.embedFont('Courier');
          for (let i = 0; i < count; i++) {
            const p = pdf.addPage([220,120]);
            // El camino sin coincidencia también debe permitir las pausas.
            p.drawText(i < 21 ? 'LIBRE' : 'ALFA', {x:30,y:60,font,size:12});
          }
          const file = new File([await pdf.save()], 'prueba.pdf', {type:'application/pdf'});
          const totals = {read:0, check:0}, ticks = {};
          const observe = key => {
            if (++totals[key] === 1) setTimeout(() => ticks[key] = totals[key], 0);
          };
          const extract = extractLines, verify = checkEditedPage;
          extractLines = (...args) => {
            if (args[2]) observe('read');
            return extract(...args);
          };
          checkEditedPage = (...args) => {
            observe('check');
            return verify(...args);
          };
          try {
            const edited = await processFile({file, name:file.name},
              [{find:'ALFA',repl:'BETA'}], false, true, false);
            return {count, totals, ticks, matches:edited.matches,
                    verification:edited.verification, audit:edited.rule5};
          } finally {
            extractLines = extract;
            checkEditedPage = verify;
          }
        }""")
        browser.close()

    assert result['matches'] == 21, result
    assert result['verification']['status'] == 'verified', result
    assert result['audit']['checkedPages'] == result['count'], result
    for phase in ('read', 'check'):
        assert result['totals'][phase] == result['count'], result
        assert 0 < result['ticks'].get(phase, 0) < result['count'], result
    print("42 páginas verificadas, 21 cambios. Páginas procesadas al primer temporizador", result["ticks"])


if __name__ == '__main__':
    test_responsive()
