"""Genera dos plantillas de inventario ficticias; no requiere documentos reales."""
from pathlib import Path
from reportlab.pdfgen.canvas import Canvas
from reportlab.pdfbase.pdfmetrics import stringWidth
root=Path(__file__).parent/'fixtures'
text='ABCDEFGHIJKLMNOP'
w=stringWidth(text,'Helvetica',12)
for name,x in [('tight',30+w+3),('free',300)]:
    c=Canvas(str(root/f'adaptive-{name}.pdf'),pagesize=(420,150),invariant=1)
    c.setFont('Helvetica',12);c.drawString(30,100,text);c.drawString(x,100,'ANCLA');c.drawString(30,35,'CONTROL INTACTO');c.showPage();c.save()
