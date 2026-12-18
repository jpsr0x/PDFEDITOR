"""Selección del navegador y arranque de la distribución portátil sin servidor."""
import os
import re
import shutil
from pathlib import Path

from playwright.sync_api import Error


def chromium_path():
    """Si no hay Chromium local, None deja a Playwright usar su propio navegador."""
    custom = os.getenv("CHROMIUM_PATH")
    if custom:
        path = Path(custom)
        if not path.is_file() or not os.access(path, os.X_OK):
            raise FileNotFoundError("CHROMIUM_PATH debe apuntar a un ejecutable de Chromium.")
        return str(path.resolve())
    return shutil.which("chromium") or shutil.which("chromium-browser")


def load_blob(page, app, *, missing=None):
    """Usa los módulos enumerados en index.html y respeta su orden de carga."""
    html = (app / "index.html").read_text(encoding="utf-8")
    scripts = re.findall(r'<script src="(\./motores/[\w-]+\.js)"', html)
    for src in scripts:
        code = (app / src).read_text(encoding="utf-8")
        url = page.evaluate("s=>URL.createObjectURL(new Blob([s],{type:'application/javascript'}))", code)
        if Path(src).stem == missing:
            page.evaluate("url=>URL.revokeObjectURL(url)", url)
        html = html.replace(f'src="{src}"', f'src="{url}"')
    page.set_content(html, wait_until="domcontentloaded", timeout=60000)
    return scripts


def open_portable(browser, app, *, timeout=60000):
    """Solo el bloqueo explícito de file:// activa el modo Blob."""
    errors, external = [], []

    def offline_page():
        page = browser.new_page(offline=True)
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("request", lambda req: external.append(req.url) if req.url.startswith(("http:", "https:")) else None)
        return page

    page = offline_page()
    try:
        page.goto((app / "index.html").as_uri(), wait_until="domcontentloaded", timeout=timeout)
    except Error as error:
        if "net::ERR_BLOCKED_BY_ADMINISTRATOR" not in str(error):
            raise
        page.close()
        page = offline_page()
        load_blob(page, app)
        mode = "blob"
    else:
        assert page.evaluate("typeof runBatch==='function' && byId('boot50').hidden")
        mode = "file"
    return page, errors, external, mode
