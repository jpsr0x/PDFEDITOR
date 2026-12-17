"""Reconstruye el HTML portátil con Python 3.9+ sin descargar dependencias."""
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"
ASSETS = ("pdf-lib", "jszip", "mupdf", "xlsx", "tesseract", "unrar", "ocr")
# Los componentes comparten el ámbito de un script clásico para funcionar desde disco.
SCRIPTS = (
    "calendar51", "fit54", "geometry52", "typography52", "layout52", "validation52", "resources50", "coordinator50", "monitor50", "state", "headers", "files", "archives", "imports", "dates", "controls",
    "profile53", "preflight", "batch", "reports", "events", "text", "inline-text", "date-streams541", "outlines", "ocr", "processing", "verification",
    "audit", "comparison", "calendar", "report-pdf", "date-parser", "review", "review-ui",
)


def assemble():
    template = (SRC / "template.html").read_bytes()
    assets = b"".join((ROOT / "assets" / f"{name}.html").read_bytes() for name in ASSETS)
    js = b"\n".join((SRC / f"{name}.js").read_bytes() for name in SCRIPTS)
    if b"</script" in js.lower():
        raise ValueError("El JavaScript contiene un cierre de script sin escapar.")
    for tag, data in ((b"{{CSS}}", (SRC / "styles.css").read_bytes()),
                      (b"{{JS}}", js), (b"{{ASSETS}}", assets)):
        if template.count(tag) != 1:
            raise ValueError(f"Marcador ausente o repetido en la plantilla {tag!r}")
        template = template.replace(tag, data)
    return template


if __name__ == "__main__":
    output = ROOT / "Editor PDF 5.5.1.html"
    output.write_bytes(assemble())
    print(f"{output.name} · {output.stat().st_size:,} bytes")
