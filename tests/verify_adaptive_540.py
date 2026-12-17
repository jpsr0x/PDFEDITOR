"""Segundo lector independiente. Ejecutar tras OUT=/ruta node tests/adaptive_540.cjs."""
import sys,json
from pathlib import Path
import fitz
from PIL import Image, ImageChops
root=Path(__file__).parent/'fixtures'; out=Path(sys.argv[1]);
for name,mode,lim,n,changed in [('tight','faithful',8,17,False),('tight','adaptive',8,17,True),('tight','adaptive',3,17,False),('tight','adaptive',0,17,False),('tight','flexible',8,17,True),('free','adaptive',8,17,True),('tight','adaptive',10,22,False)]:
    a=root/f'adaptive-{name}.pdf';b=out/f'adaptive-{name}-{mode}-{lim}-{n}.pdf'
    assert (a.read_bytes()!=b.read_bytes())==changed
    with fitz.open(a) as old,fitz.open(b) as new:
        assert len(old)==len(new)==1 and old[0].rect==new[0].rect
        def chars(pg):
            return [c | {'size':s['size'],'font':s['font']} for block in pg.get_text('rawdict')['blocks'] if 'lines' in block for l in block['lines'] for s in l['spans'] for c in s['chars'] if c['c'].strip()]
        aa=chars(old[0]);bb=chars(new[0]);
        # Excluir solo la palabra sustituida y comparar posiciones y fuente del resto.
        orig='ABCDEFGHIJKLMNOP';target='ABCDEFGHIJKLMNOPQ' if changed else orig
        x0=30; x1=160 if name=='tight' else 170
        def selected(c):return abs(c['origin'][1]-50)<.1 and x0-.1<=c['origin'][0]<(x1 if name=='free' else 159.6)
        # Para el caso libre, los caracteres de la palabra caben hasta x=166.
        ax=[c for c in aa if selected(c)];bx=[c for c in bb if selected(c)];
        assert ''.join(c['c'] for c in ax)==orig
        assert ''.join(c['c'] for c in bx)==target
        rem_a=[c for c in aa if not selected(c)]; rem_b=[c for c in bb if not selected(c)]
        assert len(rem_a)==len(rem_b)
        key=lambda c:(round(c['origin'][1],2),round(c['origin'][0],2),c['c'],c['font'],round(c['size'],2))
        assert sorted(map(key,rem_a))==sorted(map(key,rem_b))
        size=bx[0]['size']; assert bx[0]['font']==ax[0]['font']
        if mode=='adaptive' and changed and name=='tight':assert 11.04<=size<12
        if mode=='adaptive' and changed and name=='free':assert abs(size-12)<.01
        scale=3
        p=old[0].get_pixmap(matrix=fitz.Matrix(scale,scale),alpha=False);q=new[0].get_pixmap(matrix=fitz.Matrix(scale,scale),alpha=False)
        im1=Image.frombytes('RGB',(p.width,p.height),p.samples);im2=Image.frombytes('RGB',(q.width,q.height),q.samples)
        diff=ImageChops.difference(im1,im2);box=diff.getbbox()
        # Región permitida abarca ambos textos pero no los vecinos.
        if box:
            assert box[0]>=int(29*scale) and box[2]<=int((159.6 if name=='tight' else 170)*scale) and box[1]>=int(35*scale) and box[3]<=int(55*scale),box
        print(json.dumps({'fixture':name,'mode':mode,'limit':lim,'changed':changed,'font':bx[0]['font'],'size_pt':round(size,3),'other_glyphs_unchanged':True,'pixels_outside_target_unchanged':True}))
        if mode=='adaptive' and changed and name=='tight':
            pair=Image.new('RGB',(im1.width,im1.height*2),'white');pair.paste(im1,(0,0));pair.paste(im2,(0,im1.height));pair.save(out/'comparison.png')
