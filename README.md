# EditorPDF 5.5.1

EditorPDF permite buscar y reemplazar texto y fechas en lotes de PDF. Funciona en el navegador, incluso sin conexión. Tanto la edición como el reconocimiento de texto en español (OCR) se ejecutan en tu equipo.

## Cómo abrir el editor

Descarga y extrae el [código fuente](https://github.com/jpsr0x/PDFEDITOR/archive/refs/heads/main.zip) o clona el repositorio. Desde la carpeta que contiene `build.py`, ejecuta uno de estos comandos con Python 3.10 o posterior. Para construir el editor basta con la biblioteca estándar de Python.

| Formato | Comando | Archivo que debes abrir en el navegador |
| --- | --- | --- |
| Un solo archivo | `python3 -B build.py` | `Editor PDF 5.5.1.html` |
| Carpeta portátil | `python3 -B build_linked.py portable` | `portable/index.html` junto con su carpeta `motores/` |

En Windows puedes sustituir `python3` por `py -3`. Los dos formatos se abren directamente desde el disco.

## Cambios de la versión 5.5.1

Esta revisión parte del editor 5.5.0 y conserva la estructura modular de la 5.4.1. El [parche original](QA/cambios.patch) recoge las modificaciones del código y de las pruebas.

| Área | Qué cambió |
| --- | --- |
| Análisis del lote | El resumen de **Escanear** separa las coincidencias literales de los candidatos que el editor pudo medir. Un campo protegido o la falta de espacio pueden impedir que se aplique una regla. |
| Fechas fragmentadas | El editor comprueba la posición, la fuente y el texto de cada fragmento. Si falta una cifra en la fuente original, intenta usar una compatible y señala el cambio para revisión. |
| Fechas escritas | La ampliación aprovecha primero los espacios dentro de la fecha. Solo desplaza la hora y el detalle de la misma línea si hace falta y hay espacio. La alineación automática se limita a cabeceras cuya fecha cambió. |
| Correcciones sucesivas | **Antes y después** compara el resultado final con el PDF original. Si una corrección adicional altera otras zonas, el editor conserva la última copia verificada. |
| Integridad del PDF | La verificación compara el texto, los metadatos, los enlaces, los campos de formulario y los píxeles fuera de las zonas editadas. Un archivo sin sustituciones ni ajustes conserva sus bytes originales. |
| Archivos ZIP | Al extraer cada entrada se comprueban tanto el tamaño como la suma de comprobación CRC. Así se detectan daños incluso cuando el tamaño coincide. |

## Prueba rápida con los ejemplos

1. Carga [clearance-free.pdf](tests/fixtures/clearance-free.pdf) y [clearance-near.pdf](tests/fixtures/clearance-near.pdf) desde la carpeta `tests/fixtures/`.
2. En **Texto libre**, busca `ID`, escribe `INVENTARIO NUEVO` como reemplazo y conserva el modo **Fiel**.
3. Pulsa **Escanear**. Si prefieres revisar el lote antes de descargarlo, desmarca **Descargar el ZIP al terminar**.
4. Pulsa **Aplicar cambios** y abre **Antes y después**. El texto cabe en el primer PDF. En el segundo, el editor avisa de que falta espacio y conserva el original.

Para trabajar con fechas, elige **Fechas por mes** e indica los años, los meses y el orden del día y el mes. **Ampliar fechas escritas si hay espacio** y **Alinear fecha y hora al cambiar la fecha** vienen desactivadas. **Ajustar solo espacios** es una operación independiente que conserva las fechas.

## Privacidad y límites

- Trabaja con copias. Los ZIP de salida pueden contener nombres de archivos, PDF e imágenes de las páginas. Revisa su contenido antes de compartirlos.
- El editor conserva los PDF cifrados o con indicios de firma. La detección de firmas no acredita su validez. Revisa visualmente los avisos de OCR y tipografía.
- Para importar reglas desde Excel usa solo hojas de confianza. La versión incluida de SheetJS (0.18.5) está afectada por [CVE-2023-30533](https://github.com/advisories/GHSA-4r6h-8v6p-xvw6) y [CVE-2024-22363](https://github.com/advisories/GHSA-5pgg-2g8v-p4x9). También puedes usar una lista TXT o CSV de dos columnas.

## Verificación

La [guía técnica](LEEME.md) detalla las dependencias, la prueba opcional de Firefox y el control de los cinco PDF externos. El conjunto principal usa documentos sintéticos y se ejecuta en Linux con Python, Node.js, Chromium, Playwright, PyMuPDF, ReportLab, Pillow y Poppler.

```sh
python3 -B tests/run_541.py --cantidad 2000 --registro resultados
```

El ejecutor conserva su nombre histórico. Reconstruye ambos formatos y comprueba, entre otros casos, [46 documentos con 12 reglas](tests/test_matrix_551.py) y un lote de 2.000 PDF. Puedes comparar `resultados/resumen.json` con el [resumen original de la versión](QA/resumen.json), que también contiene el SHA-256 del HTML autónomo.

## Bibliotecas incluidas

Los recursos de [assets/](assets/) incluyen pdf-lib, JSZip, MuPDF, SheetJS, Tesseract.js y node-unrar-js. Consulta los [avisos de terceros](licenses/) antes de redistribuirlos. [MuPDF 1.28.6](https://github.com/ArtifexSoftware/mupdf/tree/1.28.6) incluye un aviso de [GNU AGPL v3 o posterior](licenses/MuPDF.txt). [Artifex](https://www.artifex.com/) también ofrece una licencia comercial.
