// Homeostasis: límites conservadores, no promesas de RAM libre. Sin mediciones de hardware invasivas.
function resourcePolicy50(memoryGB=globalThis.navigator?.deviceMemory){
 const compact=Number.isFinite(memoryGB)&&memoryGB>0&&memoryGB<=4;
 return Object.freeze({profile:compact?'compacto':'estándar',maxGlyphs:compact?20000:60000,maxPages:compact?96:256,concurrency:1});
}
