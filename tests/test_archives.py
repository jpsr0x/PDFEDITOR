"""Prueba la importación local con los lectores ZIP y RAR reales del HTML."""
from base64 import b64encode
from io import BytesIO
from pathlib import Path
from struct import pack, pack_into
from zipfile import ZipFile, ZIP_DEFLATED
from zlib import crc32
from playwright.sync_api import sync_playwright
from browser_support import chromium_path

APP, = Path(__file__).resolve().parents[1].glob('Editor PDF *.html')


def make_zip(files, declared=None):
    buf = BytesIO()
    with ZipFile(buf, 'w', ZIP_DEFLATED) as archive:
        archive.comment = b'local'
        for path, content in files:
            archive.writestr(path, content)
    data = bytearray(buf.getvalue())
    if declared is not None:
        pack_into('<I', data, data.index(b'PK\x01\x02') + 24, declared)
    return data


def make_zip64(files):
    data = make_zip(files)
    end = data.rindex(b'PK\x05\x06')
    size = end - data.index(b'PK\x01\x02')
    footer = pack('<IQHHIIQQQQ', 0x06064b50, 44, 45, 45, 0, 0, len(files), len(files), size, end - size)
    locator = pack('<IIQI', 0x07064b50, 0, end, 1)
    pack_into('<HHII', data, end + 8, 0xffff, 0xffff, 0xffffffff, 0xffffffff)
    return data[:end] + footer + locator + data[end:]


def make_rar(declared=3, volume=False, encrypted=False):
    # RAR 4 con un archivo de tres bytes en modo almacenamiento.
    def header(kind, flags=0, extra=b''):
        body = pack('<BHH', kind, flags, len(extra) + 7) + extra
        return pack('<H', crc32(body) & 0xffff) + body

    name = b'b.pdf'
    meta = pack('<IIBIIBBHI', 3, declared, 3, crc32(b'XYZ'), 0x58010000,
                20, 0x30, len(name), 0o100644)
    return (b'Rar!\x1a\x07\x00' + header(0x73, int(volume), bytes(6))
            + header(0x74, 0x8004 if encrypted else 0x8000, meta + name)
            + b'XYZ' + header(0x7b))


def test_archives():
    with sync_playwright() as tools:
        browser = tools.chromium.launch(executable_path=chromium_path(), headless=True)
        page = browser.new_page(offline=True)
        page.route('https://editor.test/', lambda route: route.fulfill(path=APP, content_type='text/html'))
        page.set_content(APP.read_text(),wait_until='domcontentloaded',timeout=60000)
        limits = page.evaluate('ARCHIVE_LIMITS')
        max_bytes = limits['unpackedMiB'] * 2**20

        def load(name, data, *, read=True, keep=False):
            return page.evaluate("""async ([name, data, read, keep]) => {
              const file = new File([Uint8Array.from(atob(data), c => c.charCodeAt(0))], name);
              try {
                const entries = await asSource(file).load();
                if (keep) groups.push({name, entries});
                const output = {};
                if (read) for (const entry of entries)
                  output[entry.path] = entry.directory ? null : await (await entry.read()).text();
                return output;
              } catch (error) { return error.message; }
            }""", [name, b64encode(data).decode(), read, keep])

        simple = [('a.pdf', b'abc')]
        normal = [('docs/', b''), ('docs/a.pdf', b'abc'), ('vacio.txt', b'')]
        assert load('lote.zip', make_zip(normal)) == {'docs': None, 'docs/a.pdf': 'abc', 'vacio.txt': ''}
        assert load('otro.zip', make_zip64(simple)) == {'a.pdf': 'abc'}
        divided = make_zip64(simple)
        pack_into('<I', divided, divided.index(b'PK\x06\x07') + 16, 2)
        assert 'volúmenes' in load('partido.zip', divided)
        assert 'CRC' in load('vacio.zip', make_zip(simple, 0), read=False)
        corrupt = make_zip(simple)
        pack_into('<I', corrupt, corrupt.index(b'PK\x01\x02') + 16, crc32(b'abd'))
        assert 'CRC' in load('dano.zip', corrupt)
        assert 'Ruta inválida' in load('rutas.zip', make_zip([('../a.pdf', b'abc')]))
        encrypted = make_zip(simple)
        pack_into('<H', encrypted, encrypted.index(b'PK\x01\x02') + 8, 1)
        assert 'contraseña' in load('cifrado.zip', encrypted)
        assert 'contraseña' in load('cifrado.rar', make_rar(encrypted=True))
        assert 'volúmenes' in load('parte.rar', make_rar(volume=True))
        assert load('lote.rar', make_rar()) == {'b.pdf': 'XYZ'}
        assert 'dañado' in load('incompleto.zip', make_zip(simple)[:-7])
        assert 'no coincide' in load('incoherente.zip', make_zip(simple, 1))
        assert 'no coincide' in load('truncado.zip', make_zip(simple, 4))
        assert 'descomprimidos' in load('grande.rar', make_rar(max_bytes + 1), read=False)
        assert 'descomprimidos' in load('grande.zip', make_zip(simple, max_bytes + 1), read=False)
        many = [(f'{i}.pdf', b'') for i in range(limits['entries'] + 1)]
        assert 'archivos y carpetas' in load('muchos.zip', make_zip(many), read=False)
        # La suma incluye grupos aceptados de ambos formatos y se libera al quitarlos.
        assert load('lote.rar', make_rar(), keep=True) == {'b.pdf': 'XYZ'}
        assert 'descomprimidos' in load('otro.zip', make_zip(simple, max_bytes - 2), read=False)
        assert 'archivos y carpetas' in load('otros.zip', make_zip(many[:-1]), read=False)
        page.evaluate('groups.pop().name')
        assert load('exacto.zip', make_zip(simple, max_bytes), read=False, keep=True) == {}
        assert 'descomprimidos' in load('lote.rar', make_rar())
        assert page.evaluate("""async () => {
          groups.pop();
          const large = {size: ARCHIVE_LIMITS.packedMiB * 2**20 + 1,
                         arrayBuffer() { throw Error('lectura prematura'); }};
          for (const read of [readZip, readRar]) {
            try { await read(large); return false; }
            catch (e) { if (!e.message.includes('MiB comprimidos')) return false; }
          }
          return true;
        }""")
        # Modo ampliado explícito: límite comprimido aumenta, límites de seguridad restantes no cambian.
        page.click('details.limits > summary')
        page.check('#largeArchiveMode')
        assert page.evaluate('activeArchiveLimits()') == {'entries':2000,'packedMiB':256,'unpackedMiB':256}
        assert page.evaluate("""() => {
          const size = 203 * 2**20;
          archiveBudget({size}).addSize(227 * 2**20);
          try { archiveBudget({size:257*2**20});return false; }
          catch(e){if(!e.message.includes('256 MiB comprimidos'))return false;}
          try { archiveBudget({size}).addSize(257*2**20);return false; }
          catch(e){return e.message.includes('256 MiB descomprimidos');}
        }""")
        page.uncheck('#largeArchiveMode')
        assert page.evaluate('activeArchiveLimits().packedMiB') == 128
        page.set_input_files('#fileInput', [
            {'name': 'lote.zip', 'mimeType': 'application/zip', 'buffer': bytes(make_zip(simple))},
            {'name': 'lote.rar', 'mimeType': 'application/vnd.rar', 'buffer': make_rar(max_bytes)},
        ])
        page.wait_for_function('!busy && groups.length === 1')
        assert 'descomprimidos' in page.inner_text('#fileError')
        assert page.evaluate('diagnosticData().importIssues') == ['ARCHIVE_LIMIT']
        assert page.inner_text('#pdfCount') == '1'
        browser.close()
    print('ZIP y RAR comprobados. Rutas, datos, archivos incompletos y límites acumulados.')


if __name__ == '__main__':
    test_archives()
