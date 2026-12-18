"""Comprueba salidas reales del banco de pruebas con PyMuPDF y Poppler.
Ejecutar después de OUT=/ruta node tests/engine_486.cjs.
"""
import os
from pathlib import Path
import subprocess, sys, tempfile
import pymupdf as fitz
from PIL import Image, ImageChops

fixtures=Path(__file__).resolve().parent/'fixtures'
outputs=Path(sys.argv[1])

def structure(doc):
    return (doc.get_toc(),[(tuple(p.rect),tuple(p.mediabox),tuple(p.cropbox),p.rotation,
        [(w.field_name,w.field_value,w.field_type,tuple(w.rect)) for w in p.widgets()],
        [(l.get('kind'),l.get('uri'),tuple(l['from'])) for l in p.get_links()]) for p in doc])

def render_poppler(pdf,page,where):
    subprocess.run([os.environ.get('PDFTOPPM', 'pdftoppm'),'-f',str(page+1),'-l',str(page+1),'-r','144','-png','-singlefile',str(pdf),str(where)],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE)
    with Image.open(str(where)+'.png') as im: return im.convert('RGB')

def pop_text(pdf):
    return subprocess.check_output(['pdftotext','-layout',str(pdf),'-'],text=True)

def verify_case(src,out,expected,anchors):
    a,b=fitz.open(src),fitz.open(out)
    assert structure(a)==structure(b),out.name
    for token in expected:
        assert token in '\n'.join(p.get_text(sort=True) for p in b) or token in '\n'.join(p.get_text() for p in b), (out.name,token,'MuPDF text')
        assert token in pop_text(out), (out.name,token,'Poppler text')
    with tempfile.TemporaryDirectory() as tmp:
        for i,(p,q) in enumerate(zip(a,b)):
            pimg=p.get_pixmap(dpi=144);qimg=q.get_pixmap(dpi=144)
            ai=Image.frombytes('RGB',(pimg.width,pimg.height),pimg.samples)
            bi=Image.frombytes('RGB',(qimg.width,qimg.height),qimg.samples)
            ap=render_poppler(src,i,Path(tmp)/'a');bp=render_poppler(out,i,Path(tmp)/'b')
            assert ai.size==bi.size and ap.size==bp.size
            for token in anchors:
                for r in p.search_for(token):
                    box=(max(0,int(r.x0*2)-2),max(0,int(r.y0*2)-2),int(r.x1*2)+3,int(r.y1*2)+3)
                    assert ImageChops.difference(ai.crop(box),bi.crop(box)).getbbox() is None,(out.name,token,'MuPDF render')
                    assert ImageChops.difference(ap.crop(box),bp.crop(box)).getbbox() is None,(out.name,token,'Poppler render')
            # Render completo idéntico para páginas cuyo texto no cambió.
            if p.get_text()==q.get_text():
                assert ImageChops.difference(ai,bi).getbbox() is None,(out.name,'MuPDF unchanged page')
                assert ImageChops.difference(ap,bp).getbbox() is None,(out.name,'Poppler unchanged page')
    a.close();b.close();print('OK',out.name,'estructura, texto y píxeles de anclas en ambos motores')

for name,idx,expected,anchors in [
 ('base',0,['LOTE BETA 2026','ALFABETICO','alfa','Texto girado'],['ANCLA-DERECHA','Texto girado','BORRAR-271']),
 ('segundo',1,['LOTE BETA 2026','ALFABETICO','alfa'],['ANCLA-DERECHA']),
 ('base',3,['LOTE BETA 2026','ALFABETICO','BETA'],['ANCLA-DERECHA','Texto girado','BORRAR-271']),
 ('segundo',4,['LOTE BETA 2026','ALFABETICO','BETA'],['ANCLA-DERECHA']),
 ('base',5,['25/10/2026 16:48:05','25/08/2026','Texto girado'],['ANCLA-DERECHA','Texto girado','Fecha de nacimiento']),
 ('base',8,['PASO','Texto girado'],['ANCLA-DERECHA','Texto girado']),
 ('type0-valid',9,['Proyecto Hermer CMS'],['ANCLA-FIJA']),
 ('nfd',10,['Cafe'],['ANCLA-FIJA']),
 ('nbsp',12,['UNO SOL'],['ANCLA-FIJA'])]:
    verify_case(fixtures/f'benchmark-{name}.pdf',outputs/f'{name}-{idx}.pdf',expected,anchors)
for name,idx in [('scan',2),('base',6),('type0',7),('encrypted',14),('signed',15),('base',16)]:
    assert (fixtures/f'benchmark-{name}.pdf').read_bytes()==(outputs/f'{name}-{idx}.pdf').read_bytes()
    print('OK',f'{name}-{idx}.pdf','original idéntico byte a byte')

# Hidden OCR, transparent text and multipage rollback: compare actual returned bytes.
for name in ('hidden','transparent','hidden-multipage'):
    for faithful in ('true','false'):
        original=fixtures/f'benchmark-{name}.pdf'
        out=outputs/f'{name}-{faithful}.pdf'
        assert original.read_bytes()==out.read_bytes(),out.name
        print('OK',out.name,'original idéntico byte a byte')
# Type3: compare the entire rendered page to the independently authored model.
for faithful in ('true','false'):
    expected=fixtures/'benchmark-outline-expected.pdf'
    out=outputs/f'outline-{faithful}.pdf'
    with fitz.open(expected) as a,fitz.open(out) as b, tempfile.TemporaryDirectory() as tmp:
        assert a[0].get_text()==b[0].get_text()
        assert a[0].get_pixmap(dpi=144).samples==b[0].get_pixmap(dpi=144).samples
        ap=render_poppler(expected,0,Path(tmp)/'a');bp=render_poppler(out,0,Path(tmp)/'b')
        assert ImageChops.difference(ap,bp).getbbox() is None
    print('OK',out.name,'contornos completos iguales al modelo en ambos motores')
# OCR recognized text was injected, not produced by Tesseract. The PDF edit is real.
with fitz.open(fixtures/'benchmark-ocr-image.pdf') as a,fitz.open(outputs/'ocr-simulated.pdf') as b,tempfile.TemporaryDirectory() as tmp:
    assert a[0].get_text().strip()=='' and b[0].get_text().strip()=='BETA'
    assert 'BETA' in pop_text(outputs/'ocr-simulated.pdf')
    clip=fitz.Rect(0,70,430,140)
    assert a[0].get_pixmap(dpi=144,clip=clip).samples==b[0].get_pixmap(dpi=144,clip=clip).samples
    ap=render_poppler(fixtures/'benchmark-ocr-image.pdf',0,Path(tmp)/'a');bp=render_poppler(outputs/'ocr-simulated.pdf',0,Path(tmp)/'b')
    assert ImageChops.difference(ap.crop((0,140,860,280)),bp.crop((0,140,860,280))).getbbox() is None
print('OK OCR simulado: texto nuevo y ancla intacta en ambos motores')
