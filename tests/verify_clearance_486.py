import os
from pathlib import Path
import sys, tempfile, subprocess
import fitz
from reportlab.pdfgen import canvas
root=Path(__file__).parent/'fixtures'; out=Path(sys.argv[1]);
with tempfile.TemporaryDirectory() as t:
 p=Path(t)/'model.pdf';c=canvas.Canvas(str(p),pagesize=(420,150),invariant=1)
 c.setFont('Helvetica',12);c.drawString(30,100,'INVENTARIO NUEVO');c.drawString(270,100,'ANCLA');c.drawString(30,35,'CONTROL INTACTO');c.showPage();c.save()
 actual=out/'clearance-free.pdf'
 with fitz.open(p) as a,fitz.open(actual) as b:
  assert a[0].get_text(sort=True)==b[0].get_text(sort=True)
  assert a[0].get_pixmap(dpi=144).samples==b[0].get_pixmap(dpi=144).samples
 for file,name in [(p,'model'),(actual,'actual')]:
  subprocess.run([os.environ.get('PDFTOPPM', 'pdftoppm'),'-r','144','-png','-singlefile',str(file),str(Path(t)/name)],check=True)
 from PIL import Image,ImageChops
 with Image.open(Path(t)/'model.png') as a,Image.open(Path(t)/'actual.png') as b:
  assert ImageChops.difference(a.convert('RGB'),b.convert('RGB')).getbbox() is None
 print('OK espacio libre: texto y página completa idénticos al modelo en MuPDF y Poppler.')
for name in ['near','barrier','edge']:
 assert (root/f'clearance-{name}.pdf').read_bytes()==(out/f'clearance-{name}.pdf').read_bytes()
 print('OK',name,'original idéntico byte a byte.')
