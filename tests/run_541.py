"""Ejecuta los controles de la distribución sin incorporar documentos personales."""
import argparse
from hashlib import sha256
import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
NODE=['engine_486','adaptive_540','calendar_510','coordinator_500','layout_520',
      'clearance_486','preflight_490','field_diagnostics_491','integrity']
PYTHON=['verify_outputs_486','verify_adaptive_540','verify_clearance_486','browser_clearance_486',
        'browser_preflight_490','browser_calendar_510','browser_layout_520','browser_plan_530',
        'browser_adaptive_540','test_archives','test_rule_import','test_date_list','test_dates','test_outlines',
        'test_protection','test_responsive','test_review_times','test_words','browser_dates_541',
        'test_input_output','test_matrix_551']
def main():
    arg=argparse.ArgumentParser()
    arg.add_argument('--cantidad',type=int,default=100,help='PDF para la prueba de volumen, de 1 a 2000')
    arg.add_argument('--registro',type=Path,help='Directorio para registros de la ejecución')
    arg.add_argument('--firefox',action='store_true',help='Comprueba además la edición desde disco con Firefox')
    opt=arg.parse_args()
    if not 1<=opt.cantidad<=2000:arg.error('Cantidad fuera del intervalo')
    if not __debug__:arg.error('Ejecuta las pruebas con las aserciones de Python activadas.')
    stats=[]
    outdir=opt.registro
    if outdir:outdir.mkdir(parents=True,exist_ok=True)
    python=sys.executable
    summary = dict(volumen=opt.cantidad, pruebas=stats)
    with tempfile.TemporaryDirectory() as out:
        def run(name,cmd):
            t=time.monotonic()
            p=subprocess.run(cmd,cwd=ROOT,env=dict(os.environ,OUT=out,PYTHONDONTWRITEBYTECODE='1',PYTHONUTF8='1'),
                             stdout=subprocess.PIPE,stderr=subprocess.PIPE)
            if outdir:
                (outdir/(name+'.txt')).write_bytes(p.stdout+(p.stderr if p.returncode else b''))
            if p.returncode:print(p.stderr.decode('utf-8','replace')[-1300:])
            print(name, 'OK' if p.returncode==0 else 'ERROR',flush=True)
            stats.append(dict(prueba=name,correcto=p.returncode==0,segundos=round(time.monotonic()-t,2)))
            if outdir:
                if name == 'autonomo' and not p.returncode:
                    summary['sha256_HTML'] = sha256((ROOT/'Editor PDF 5.5.1.html').read_bytes()).hexdigest()
                (outdir/'resumen.json').write_text(json.dumps(summary,indent=2)+'\n',encoding='utf-8')
        run('autonomo',[python,'build.py'])
        run('modular',[python,'build_linked.py'])
        run('sintaxis',[python,'tests/check_build.py'])
        for n in NODE:run(n,['node',f'tests/{n}.cjs'])
        for n in PYTHON:run(n,[python,f'tests/{n}.py']+([out] if n.startswith('verify_') else []))
        run('browser_500',[python,'tests/browser_500.py','100'])
        if opt.firefox:
            run('firefox',[python,'tests/test_input_output.py','--browser','firefox'])
        run('browser_large_synthetic_492',[python,'tests/browser_large_synthetic_492.py',str(opt.cantidad)])
    print(sum(i['correcto'] for i in stats),'de',len(stats),'controles correctos')
    return int(any(not i['correcto'] for i in stats))

if __name__=='__main__':sys.exit(main())
