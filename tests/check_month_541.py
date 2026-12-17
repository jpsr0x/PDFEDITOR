"""Verifica copias externas del lote de agosto de 2026 mediante texto, imágenes y píxeles.
Usar solo con el lote de aceptación. Admite subdirectorios y el sufijo de prueba.
No guarda nombres ni contenido en el registro. Requiere pdftotext, NumPy y PyMuPDF.
"""
from collections import Counter
from pathlib import Path
import argparse, re, subprocess, unicodedata
import fitz
import numpy as np

pattern = re.compile(r'(?<!\d)(?:\d{2}([/-])08\1(?:2026)|2026-08-\d{2}|Martes, 04 de Agosto de 2026)(?!\d)')
escrita='Viernes, 04 de Diciembre de 2026'

def destino(m):
    s=m.group()
    if s.startswith('Martes'):return escrita
    return s.replace('-08-','-12-') if s.startswith('2026') else s[:3]+'12'+s[5:]

def extraer(archivo,n):
    raw=subprocess.check_output(['pdftotext','-f',str(n),'-l',str(n),'-layout',str(archivo),'-'])
    return ' '.join(unicodedata.normalize('NFC',raw.decode('utf-8')).split())

def pixeles(pg):
    x=pg.get_pixmap(matrix=fitz.Matrix(3,3),alpha=False)
    return np.frombuffer(x.samples,dtype=np.uint8).reshape(x.height,x.width,x.n)

def enlaces(pg):
    return [(l['kind'],l['from'],l.get('uri'),l.get('page')) for l in pg.get_links()]

def validar(src,dst):
    counts=Counter()
    with fitz.open(src) as a,fitz.open(dst) as b:
        assert a.page_count==b.page_count and not b.is_repaired
        assert a.metadata==b.metadata and a.get_toc()==b.get_toc()
        counts['paginas']=a.page_count
        for i,(p,q) in enumerate(zip(a,b),1):
            assert (p.rect,p.cropbox,p.mediabox,p.rotation)==(q.rect,q.cropbox,q.mediabox,q.rotation)
            assert enlaces(p)==enlaces(q)
            assert [x['digest'] for x in p.get_image_info(hashes=True)]==[x['digest'] for x in q.get_image_info(hashes=True)]
            old,new=extraer(src,i),extraer(dst,i)
            assert pattern.sub(destino,old)==new and not pattern.search(new)
            diff=np.any(pixeles(p)!=pixeles(q),axis=2)
            for m in pattern.finditer(old):
                text=destino(m)
                hits=q.search_for(text)
                assert len(hits)==1, 'Se esperaba una sola aparición por página y formato'
                box=hits[0]
                if text==escrita:
                    # Toda la línea vinculada se desplaza, sin mover su etiqueta.
                    words=[w for w in q.get_text('words') if abs(w[1]-box.y0)<0.3 and w[0]>=box.x0-0.05]
                    assert words
                    if i==1:words=[w for w in words if w[0]<q.rect.width/2]
                    box.x1=max(w[2] for w in words)
                else:
                    sep=0.333 if '-' in text else 0.278
                    em=box.width/(8*0.556+2*sep)
                    box.x0+=em*((4 if text.startswith('2026') else 2)*0.556+sep)
                    box.x1=box.x0+em*2*0.556
                r=(box*fitz.Matrix(3,3)).irect
                area=diff[max(0,r.y0-1):r.y1+1,max(0,r.x0-1):r.x1+1]
                assert area.any(), 'Falta un cambio visible'
                area[:]=False
                counts['fechas']+=1
            assert not diff.any(), 'Hay cambios visuales externos'
    return counts

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('originales',type=Path)
    ap.add_argument('copias',type=Path)
    args=ap.parse_args()
    total=Counter()
    for f in args.originales.rglob('*.pdf'):
        candidatos=[q for q in args.copias.rglob('*.pdf') if q.stem.removesuffix(' - PRUEBA')==f.stem]
        if not candidatos:continue
        assert len(candidatos)==1 and candidatos[0].resolve()!=f.resolve()
        stats=validar(f,candidatos[0]);total.update(stats);total['archivos']+=1
        print(total['archivos'],dict(stats))
    assert total==Counter(archivos=5,paginas=12,fechas=31),total
    print('OK',dict(total))

if __name__=='__main__': main()
