"""Verifica el empaquetado y la sintaxis con Node.js, incluidos los scripts de terceros."""
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from build import assemble, SCRIPTS  # noqa: E402


def check_build():
    data = (ROOT / 'Editor PDF 5.5.1.html').read_bytes()
    assert data == assemble(), 'Ejecuta python3 build.py antes de las pruebas.'
    scripts = re.findall(rb'<script>(.*?)</script>', data, flags=re.S)
    assert len(scripts) == 7, len(scripts)
    for name in SCRIPTS:
        subprocess.run(['node', '--check', ROOT / 'src' / f'{name}.js'], check=True)
    for code in scripts:
        subprocess.run(['node', '--check'], input=code, check=True)
    print(f'HTML reproducible. Sintaxis correcta en {len(SCRIPTS)} componentes y {len(scripts)} scripts incluidos.')


if __name__ == '__main__':
    check_build()
