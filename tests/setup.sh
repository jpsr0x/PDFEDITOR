#!/bin/sh
# Prepara las pruebas locales de Linux sin modificar Python ni paquetes del sistema.
set -eu
cd "$(dirname "$0")/.."
if [ "$#" -gt 1 ] || { [ "$#" -eq 1 ] && [ "$1" != "--firefox" ]; }; then
    echo "Uso: sh tests/setup.sh [--firefox]" >&2
    exit 2
fi
python3 -c 'import sys; sys.version_info >= (3, 10) or sys.exit("Se requiere Python 3.10 o posterior.")'
for tool in node "${PDFTOPPM:-pdftoppm}" pdftotext; do
    command -v "$tool" >/dev/null || { echo "Falta $tool. Consulta LEEME.md." >&2; exit 1; }
done
node -e 'if (Number(process.versions.node.split(".")[0]) < 20) throw Error("Se requiere Node.js 20 o posterior.")'
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
if [ -n "${CHROMIUM_PATH:-}" ]; then
    test -x "$CHROMIUM_PATH" || { echo "Revisa CHROMIUM_PATH." >&2; exit 1; }
elif ! command -v chromium >/dev/null && ! command -v chromium-browser >/dev/null; then
    .venv/bin/python -m playwright install chromium
fi
if [ "$#" -eq 1 ]; then
    .venv/bin/python -m playwright install firefox
fi
.venv/bin/python -m pip check
echo "Entorno preparado. Ejecuta .venv/bin/python -B tests/run_541.py --cantidad 2000 --registro resultados"
