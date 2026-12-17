from pathlib import Path
from reportlab.pdfgen import canvas
from reportlab.lib.colors import black, Color
root=Path(__file__).parent/'fixtures'
for name,neighbor,line in [('free',270,None),('near',90,None),('barrier',270,105),('edge',None,None)]:
 p=root/f'clearance-{name}.pdf'; c=canvas.Canvas(str(p),pagesize=(420,150),invariant=1)
 c.setFont('Helvetica',12)
 c.drawString(385 if name=='edge' else 30,100,'ID')
 if neighbor:c.drawString(neighbor,100,'ANCLA')
 if line:
  c.setStrokeColor(black); c.setLineWidth(.8);c.line(line,88,line,116)
 c.drawString(30,35,'CONTROL INTACTO')
 c.showPage();c.save()
