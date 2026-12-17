"""Construye la distribución modular local (sin servidor, npm ni red)."""
from pathlib import Path
from html.parser import HTMLParser
import json
from build import ROOT, SRC, ASSETS, SCRIPTS

class ScriptCollector(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=False)
        self.scripts=[]; self.current=None
    def handle_starttag(self, tag, attrs):
        if tag=='script': self.current=[dict(attrs), '']
    def handle_data(self, data):
        if self.current is not None: self.current[1]+=data
    def handle_endtag(self, tag):
        if tag=='script' and self.current is not None:
            self.scripts.append(self.current); self.current=None

def wrapper(items, guard=''):
    prefix='''// EditorPDF 5.5.1 — componente local generado a partir de src/assets.
(()=>{const anchor=document.currentScript;
const insert=(content,type,id)=>{const script=document.createElement('script');if(type)script.type=type;if(id)script.id=id;script.textContent=content;anchor.before(script);};
'''
    return prefix+guard+'\n'+''.join('insert('+','.join(json.dumps(v,ensure_ascii=True) for v in (data,attrs.get('type',''),attrs.get('id','')))+');\n' for attrs,data in items)+'anchor.remove();\n})();\n'

def build_linked(dest):
    dest=Path(dest); motors=dest/'motores';motors.mkdir(parents=True,exist_ok=True)
    modules={'calendario':'calendar51','ajuste':'fit54','geometria':'geometry52','tipografia':'typography52','distribucion':'layout52','verificacion':'validation52','recursos':'resources50','coordinador':'coordinator50','monitor':'monitor50','perfil':'profile53'}
    for filename,source in modules.items():
        (motors/(filename+'.js')).write_text(wrapper([({},(SRC/(source+'.js')).read_text(encoding='utf-8'))]),encoding='utf-8')
    scripts=[]
    for name in ASSETS:
        parser=ScriptCollector();parser.feed((ROOT/'assets'/(name+'.html')).read_text(encoding='utf-8'));scripts.extend(parser.scripts)
    (motors/'bibliotecas.js').write_text(wrapper(scripts),encoding='utf-8')
    core='\n'.join((SRC/(n+'.js')).read_text(encoding='utf-8') for n in SCRIPTS if n not in modules.values())
    guard="if(typeof Fit54==='undefined'||typeof Profile53==='undefined'||typeof Geometry52==='undefined'||typeof Typography52==='undefined'||typeof Layout52==='undefined'||typeof Validation52==='undefined'||typeof Calendar51==='undefined'||typeof resourcePolicy50!=='function'||typeof createFlow50!=='function'||typeof startFlow50!=='function'||typeof PDFLib==='undefined'||typeof JSZip==='undefined'||!document.getElementById('local-mupdf-zip')||!document.getElementById('ocr-kit43')){document.getElementById('boot50').hidden=false;return;}"
    (motors/'motor-pdf.js').write_text(wrapper([({},core)],guard),encoding='utf-8')
    alert='<p id="boot50" hidden role="alert" style="padding:12px;background:#fff2eb;color:#9b382d">Falta un componente del motor. Extrae toda la carpeta y abre index.html nuevamente.</p>'
    tags='\n'.join(f'<script src="./motores/{n}.js" onerror="document.getElementById(\'boot50\').hidden=false"></script>' for n in (*modules,'bibliotecas','motor-pdf'))
    html=(SRC/'template.html').read_text(encoding='utf-8').replace('{{CSS}}',(SRC/'styles.css').read_text(encoding='utf-8')).replace('{{ASSETS}}<script>\n{{JS}}</script>',alert+'\n'+tags)
    assert '{{JS}}' not in html and '{{ASSETS}}' not in html
    (dest/'index.html').write_text(html,encoding='utf-8')

if __name__=='__main__':
    import sys
    build_linked(sys.argv[1] if len(sys.argv)>1 else ROOT/'portable')
