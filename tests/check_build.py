"""Verifica que los dos formatos sean reproducibles y sus scripts válidos."""
from hashlib import sha256
from pathlib import Path
import re
import subprocess
import sys
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from build import MODULES, SCRIPTS, assemble  # noqa: E402
from build_linked import build_linked  # noqa: E402


def check_build():
    data = (ROOT / 'Editor PDF 5.5.1.html').read_bytes()
    assert data == assemble(), 'Ejecuta python3 build.py antes de las pruebas.'
    assert sorted(SCRIPTS) == sorted(p.stem for p in (ROOT / 'src').glob('*.js'))
    scripts = re.findall(rb'<script(?: id="sheetjs")?>(.*?)</script>', data, flags=re.S)
    assert len(scripts) == 7, len(scripts)
    # Binario obtenido del paquete oficial de SheetJS CE. Ver LEEME para actualizarlo.
    sheetjs = re.search(rb'<script id="sheetjs">\n(.*?)\n</script>', data, flags=re.S)
    assert sheetjs and sha256(sheetjs[1]).hexdigest() == 'cc015130aa8521e7f088f88898eba949ccdcbfb38df0bd129b44b7273c3a6f41'
    for name in SCRIPTS:
        subprocess.run(['node', '--check', ROOT / 'src' / f'{name}.js'], check=True)
    for code in scripts:
        subprocess.run(['node', '--check'], input=code, check=True)
    with TemporaryDirectory() as tmp:
        dest = Path(tmp)
        build_linked(dest)
        names = [*MODULES, 'bibliotecas', 'motor-pdf']
        assert sorted(p.stem for p in (dest / 'motores').glob('*.js')) == sorted(names)
        for path in dest.rglob('*'):
            if path.is_file():
                assert path.read_bytes() == (ROOT / 'portable' / path.relative_to(dest)).read_bytes(), path.name
    print(f'Dos formatos reproducibles. Sintaxis correcta en {len(SCRIPTS)} componentes y {len(scripts)} scripts. '
          f'SHA-256 del HTML {sha256(data).hexdigest()}.')


if __name__ == '__main__':
    check_build()
