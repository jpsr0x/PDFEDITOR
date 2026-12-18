"""Construye la distribución modular local (sin servidor, npm ni red)."""
import json
import sys
from html.parser import HTMLParser
from pathlib import Path

from build import ASSETS, CORE, MODULES, ROOT, render_template, script_source


class ScriptCollector(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=False)
        self.scripts = []
        self.current = None

    def handle_starttag(self, tag, attrs):
        if tag == "script":
            self.current = [dict(attrs), ""]

    def handle_data(self, data):
        if self.current is not None:
            self.current[1] += data

    def handle_endtag(self, tag):
        if tag == "script" and self.current is not None:
            self.scripts.append(self.current)
            self.current = None


def wrapper(items, guard=""):
    # Reinsertar el contenido antes de quitar el enlace permite «Guardar aplicación»
    # sin red, incluso cuando el usuario abrió inicialmente la carpeta portátil.
    prefix = """// EditorPDF 5.5.1 — componente local generado a partir de src/ y assets/.
(()=>{const anchor=document.currentScript;
const insert=(content,type,id)=>{
  const script=document.createElement('script');
  if(type)script.type=type;
  if(id)script.id=id;
  script.textContent=content;
  anchor.before(script);
};
"""
    calls = []
    for attrs, data in items:
        args = (data, attrs.get("type", ""), attrs.get("id", ""))
        calls.append("insert(" + ",".join(map(json.dumps, args)) + ");\n")
    return (prefix + guard + "".join(calls) + "anchor.remove();\n})();\n").encode("utf-8")


def boot_guard():
    names = [symbol for _, symbol in MODULES.values()]
    names.extend(["PDFLib", "JSZip", "XLSX", "Tesseract", "loadLocalMuPDF", "localRar"])
    missing = [f"typeof {name}==='undefined'" for name in names]
    missing.extend(f"!document.getElementById('{name}')" for name in ("local-mupdf-zip", "ocr-kit43", "sheetjs"))
    return "if(" + "||".join(missing) + "){document.getElementById('boot50').hidden=false;return;}\n"


def build_linked(dest):
    dest = Path(dest)
    motors = dest / "motores"
    motors.mkdir(parents=True, exist_ok=True)
    for filename, (source, _) in MODULES.items():
        data = script_source(source).decode("utf-8")
        (motors / f"{filename}.js").write_bytes(wrapper([({}, data)]))
    scripts = []
    for name in ASSETS:
        parser = ScriptCollector()
        parser.feed((ROOT / "assets" / f"{name}.html").read_text(encoding="utf-8"))
        parser.close()
        if not parser.scripts or parser.current is not None:
            raise ValueError(f"Recurso incompleto en {name}.html")
        scripts.extend(parser.scripts)
    (motors / "bibliotecas.js").write_bytes(wrapper(scripts))
    core = b"\n".join(map(script_source, CORE)).decode("utf-8")
    (motors / "motor-pdf.js").write_bytes(wrapper([({}, core)], boot_guard()))
    alert = ('<p id="boot50" hidden role="alert" style="padding:12px;background:#fff2eb;color:#9b382d">'
             'Falta un componente del motor. Extrae toda la carpeta y abre index.html nuevamente.</p>')
    tags = "\n".join(
        f"""<script src="./motores/{name}.js" onerror="document.getElementById('boot50').hidden=false"></script>"""
        for name in (*MODULES, "bibliotecas", "motor-pdf")
    )
    (dest / "index.html").write_bytes(render_template((alert + "\n" + tags).encode("utf-8")))


if __name__ == "__main__":
    build_linked(sys.argv[1] if len(sys.argv) > 1 else ROOT / "portable")
