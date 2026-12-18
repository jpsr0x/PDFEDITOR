# EditorPDF 5.5.1

Busca y reemplaza texto y fechas en lotes de PDF. El editor y el reconocimiento de texto en español (OCR) se ejecutan en el navegador, incluso sin conexión. Los cambios se guardan en copias.

## Abrir el editor

Si recibiste el HTML autónomo, ábrelo en un navegador de escritorio. Para la versión portátil, extrae el ZIP completo y abre `index.html` junto a la carpeta `motores/`.

Si tienes el código fuente, ejecuta uno de estos comandos desde la raíz del proyecto con Python 3.10 o posterior. Solo necesitas la biblioteca estándar. En Windows puedes usar `py -3` en lugar de `python3`.

| Formato | Comando | Archivo que debes abrir |
| --- | --- | --- |
| Autónomo | `python3 -B build.py` | `Editor PDF 5.5.1.html` |
| Portátil | `python3 -B build_linked.py portable` | `portable/index.html` |

## Probar una sustitución

1. Carga [clearance-free.pdf](tests/fixtures/clearance-free.pdf) y [clearance-near.pdf](tests/fixtures/clearance-near.pdf).
2. En **Texto libre**, busca `ID`, escribe `INVENTARIO NUEVO` y conserva el modo **Fiel**.
3. Pulsa **Escanear** y luego **Aplicar cambios**. Para revisar el lote antes de descargarlo, desmarca **Descargar el ZIP al terminar**.
4. Abre **Antes y después**. El texto cabe en el primer documento. En el segundo, el editor avisa de que falta espacio y conserva el original.

En **Importar lista**, elige un TXT, CSV, TSV, XLS o XLSX con dos columnas. La primera contiene el texto original y la segunda el reemplazo. Una lista inválida se rechaza por completo y conserva las reglas y el resultado anteriores. Consulta los [formatos y límites](LEEME.md#importar-reglas).

## Privacidad y seguridad

- Trabaja con copias y revisa los avisos de tipografía y OCR. El ZIP puede incluir nombres de archivo, imágenes y documentos originales.
- Los PDF cifrados o con indicios de firma se conservan. El editor no comprueba la validez criptográfica de las firmas.
- Esta revisión incorpora SheetJS CE 0.20.3, verificación de las listas de Excel y límites de memoria para páginas grandes.

## Pruebas y licencia

La [guía técnica](LEEME.md) explica cómo comprobar los dos formatos, el lote de 2.000 PDF y la edición sin red. Incluye también las instrucciones de redistribución.

El código propio de esta revisión se distribuye bajo [GNU AGPL v3 o posterior](LICENSE) (`AGPL-3.0-or-later`), sin garantía. Los componentes de terceros conservan sus [licencias](licenses/).
