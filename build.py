"""Reconstruye el HTML autónomo con Python 3.10+ sin descargar dependencias."""
import json
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"
ASSETS = ("pdf-lib", "jszip", "mupdf", "xlsx", "tesseract", "unrar", "ocr")
# Para abrir desde file:// sin servidor se usan scripts clásicos. Los módulos
# publican sus símbolos en el mismo ámbito léxico, antes del núcleo de la aplicación.
# El HTML, la carpeta portátil y las pruebas Node leen el mismo orden de carga.
MANIFEST = json.loads((SRC / "scripts.json").read_text(encoding="utf-8"))
MODULES = MANIFEST["modules"]
CORE = MANIFEST["core"]
SCRIPTS = [source for source, _ in MODULES.values()] + CORE


def script_source(name):
    data = (SRC / f"{name}.js").read_bytes()
    if b"</script" in data.lower():
        raise ValueError(f"Cierre de script sin escapar en {name}.js")
    return data


def license_notices():
    # El HTML descargado también debe conservar los textos de las licencias.
    files = [ROOT / "LICENSE", *sorted((ROOT / "licenses").glob("*.txt"))]
    notices = []
    for path in files:
        if path.name == "MuPDF.txt" and path.read_bytes() == files[0].read_bytes():
            continue
        name = "GNU AGPL v3 · EditorPDF y MuPDF" if path == files[0] else path.stem
        body = escape(path.read_text(encoding="utf-8"))
        notices.append(f"<details><summary>{escape(name)}</summary><pre tabindex=\"0\">{body}</pre></details>")
    return "\n".join(notices).encode("utf-8")


def render_template(scripts):
    template = (SRC / "template.html").read_bytes()
    for tag, data in ((b"{{CSS}}", (SRC / "styles.css").read_bytes()),
                      (b"{{LICENSES}}", license_notices()), (b"{{SCRIPTS}}", scripts)):
        if template.count(tag) != 1:
            raise ValueError(f"Marcador ausente o repetido en la plantilla {tag!r}")
        template = template.replace(tag, data)
    return template


def assemble():
    assets = b"".join((ROOT / "assets" / f"{name}.html").read_bytes() for name in ASSETS)
    js = b"\n".join(map(script_source, SCRIPTS))
    return render_template(assets + b"<script>\n" + js + b"</script>")


if __name__ == "__main__":
    output = ROOT / "Editor PDF 5.5.1.html"
    output.write_bytes(assemble())
    print(f"{output.name} · {output.stat().st_size:,} bytes")
