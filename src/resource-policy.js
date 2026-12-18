// Límites conservadores, sin mediciones de hardware invasivas.
function resourcePolicy50(memoryGB=globalThis.navigator?.deviceMemory){
 const compact=Number.isFinite(memoryGB)&&memoryGB>0&&memoryGB<=4;
 return Object.freeze({profile:compact?'compacto':'estándar',maxGlyphs:compact?20000:60000,maxPages:compact?96:256,concurrency:1});
}

// La comparación usa dos pixmaps RGB, y el OCR crea copias RGBA en canvas.
// Evitar reservas superiores a 64 MiB por imagen, sin reducir la resolución.
function canRasterizePage(page, scale) {
  const [left, top, right, bottom] = page.getBounds();
  const width = Math.ceil(right * scale) - Math.floor(left * scale);
  const height = Math.ceil(bottom * scale) - Math.floor(top * scale);
  return width > 0 && height > 0 && width <= 32767 && height <= 32767 &&
    width * height <= 16 * 1024 * 1024;
}
