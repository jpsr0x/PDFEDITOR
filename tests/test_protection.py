"""Comprueba protección, cifrado y OCR real sin red con documentos sintéticos."""
from hashlib import sha256
from pathlib import Path
from secrets import token_hex

import pymupdf
from playwright.sync_api import sync_playwright
from browser_support import chromium_path

APP, = Path(__file__).resolve().parents[1].glob('Editor PDF *.html')


def make_documents():
    with pymupdf.open() as source:
        sheet = source.new_page(width=480, height=200)
        sheet.insert_text((48, 76), 'Documento de prueba', fontsize=22)
        sheet.insert_text((48, 119), 'Fecha: 2026-08-15', fontsize=22)
        plain = source.tobytes()
        encrypted = source.tobytes(encryption=pymupdf.PDF_ENCRYPT_AES_256,
                                   user_pw=token_hex(12), owner_pw=token_hex(12))
        image = sheet.get_pixmap(matrix=pymupdf.Matrix(2, 2))
    with pymupdf.open() as scan:
        sheet = scan.new_page(width=480, height=200)
        sheet.insert_image(sheet.rect, pixmap=image)
        assert not sheet.get_text()
        scanned = scan.tobytes(deflate=True)
    # El comentario prueba la detección preventiva, no la validez de una firma.
    return {'control.pdf': plain, 'indicio.pdf': plain + b'\n% /ByteRange [0 1 2 3]\n',
            'clave.pdf': encrypted, 'imagen.pdf': scanned}


def test_protection():
    documents = make_documents()
    with sync_playwright() as tools:
        browser = tools.chromium.launch(executable_path=chromium_path(), headless=True)
        page = browser.new_page(offline=True)
        page.route('https://editor.test/', lambda route: route.fulfill(path=APP, content_type='text/html'))
        page.goto('https://editor.test/')
        page.set_input_files('#fileInput', [
            {'name': name, 'mimeType': 'application/pdf', 'buffer': data}
            for name, data in documents.items()
        ])
        page.wait_for_function('!busy && entriesNow().length === 4')
        page.fill('.findBox', '2026-08-15')
        page.fill('.replBox', '2026-10-15')
        result = page.evaluate("""async () => {
          byId('ocrEnabled').checked = true;
          byId('repair46').checked = byId('zip46').checked = false;
          const recognize = readLocalOCR, results = {};
          // Observa la lectura devuelta por el Worker sin sustituir el reconocimiento.
          readLocalOCR = async bitmap => {
            const data = await recognize(bitmap);
            results.ocr = data.data.text;
            return data;
          };
          try {
            await previewBatch(); await runBatch();
            for (const [path, r] of output.results) {
              results[path] = {
                hash: await reviewHash(await r.blob.arrayBuffer()), matches: r.matches,
                status: r.verification?.status, issues: r.verification?.pages.map(p => p.code),
                error: r.error
              };
            }
            return results;
          } finally { readLocalOCR = recognize; }
        }""")
        browser.close()

    assert result['control.pdf']['matches'] == 1, result
    assert result['control.pdf']['status'] == 'verified', result
    for name in ('indicio.pdf', 'clave.pdf', 'imagen.pdf'):
        assert result[name]['matches'] == 0, result
        assert result[name]['hash'] == sha256(documents[name]).hexdigest(), result
    assert 'SIGNED_BLOCK' in result['indicio.pdf']['issues'], result
    assert 'ENCRYPTED_BLOCK' in result['clave.pdf']['issues'], result
    assert result['clave.pdf']['status'] == 'failed', result
    assert 'SCAN_REQUIRES_RETOUCH' in result['imagen.pdf']['issues'], result
    assert 'Documento de prueba' in result['ocr'] and '2026-08-15' in result['ocr'], result
    print('Control editado. Indicio de firma, PDF con clave y escaneo con OCR conservados byte a byte.')


if __name__ == '__main__':
    test_protection()
