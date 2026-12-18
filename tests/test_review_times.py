"""La lista de revisión muestra fechas sin horas en pantalla y al imprimir."""
from pathlib import Path
import re

from playwright.sync_api import sync_playwright
from browser_support import chromium_path

from test_dates import pdf

APP, = Path(__file__).resolve().parents[1].glob('Editor PDF *.html')


def check_rows(page, tab):
    rows = page.locator('#rvRows')
    text = rows.inner_text()
    assert not re.search(r'\b\d{1,2}:\d{2}\b', text), text
    dates = rows.locator('td:nth-child(4) small').all_inner_texts()
    if tab == 'ok':
        assert dates == ['2026-10-14'], text
    else:
        assert dates == ['2026-08-14', '2026-08-14'], text
        # Solo la primera referencia coincide con el encabezado por día y hora.
        details = rows.locator('td:nth-child(5)').all_inner_texts()
        assert details == ['Encabezado · 2026-10-14', 'Mes de origen · sin sustitución'], text
        assert rows.locator('input[data-pick]').count() == 0


def test_review_times():
    data = pdf('Evolución: 2026-10-14 08:47:21',
               'Evolución histórica: 2026-08-14 08:47:21',
               'Evolución histórica: 2026-08-14 08:48:21')
    with sync_playwright() as tools:
        browser = tools.chromium.launch(executable_path=chromium_path(), headless=True)
        page = browser.new_page(offline=True)
        errors = []
        page.on('pageerror', lambda err: errors.append(str(err)))
        page.route('https://editor.test/', lambda route: route.fulfill(path=APP, content_type='text/html'))
        page.goto('https://editor.test/')
        page.select_option('#ruleBlock', 'months')
        page.check('#monthBlocks [value="8"]')
        page.set_input_files('#fileInput', {'name': 'historial.pdf', 'mimeType': 'application/pdf',
                                            'buffer': data})
        page.wait_for_function('!busy && groups.length === 1')
        page.evaluate('startEvolutionReview()')
        assert page.evaluate('evolutionReview.buckets.suggest.length') == 0
        for tab in ('ok', 'history', 'protectedDates'):
            page.click(f'#rvTabs [data-view="{tab}"]')
            check_rows(page, tab)
            page.evaluate('renderReviewTable(true)')
            page.emulate_media(media='print')
            check_rows(page, tab)
            page.emulate_media(media='screen')
        assert not errors, errors
        browser.close()
    print('Lista de fechas sin horas en pantalla e impresión. Referencias históricas protegidas.')


if __name__ == '__main__':
    test_review_times()
