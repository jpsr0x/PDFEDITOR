# Guía técnica de EditorPDF 5.5.1

Esta revisión conserva el nombre de versión y los formatos de salida de la base `6aa2e45`. El [parche](QA/cambios.patch) y el [resumen de pruebas](QA/resumen.json) originales describen la versión anterior a estas correcciones. Para identificar una compilación nueva compara el SHA-256 del HTML en el registro de su propia ejecución.

## Conservar el diseño

1. Carga los originales, indica las sustituciones y deja seleccionado **Fiel**. La alineación y la ampliación de fechas se inician desactivadas.
2. Escanea el lote. El análisis distingue coincidencias literales y candidatos medidos. Los campos protegidos, las fechas fragmentadas y el espacio disponible pueden afectar al total aplicable.
3. Aplica la regla. En **Antes y después**, revisa la página completa y los cambios concretos. Al corregir una segunda vez, la comparación sigue partiendo del original.
4. Si el cambio no cabe, consulta el aviso. Para fechas escritas, **Ampliar fechas escritas si hay espacio** permite ajustar espacios y, si hace falta, desplazar la hora y el detalle de esa línea. **Alinear fecha y hora al cambiar la fecha** afecta solo a las cabeceras editadas. **Ajustar solo espacios** es una operación explícita independiente.

Los archivos sin sustituciones ni ajustes se conservan byte por byte. Un PDF editado puede cambiar de tamaño e identificador interno. El editor verifica contenido, geometría, elementos del documento y píxeles fuera de las zonas de edición. Los avisos de tipografía, ampliación, OCR y orden de lectura requieren revisión visual. Los ZIP exportados pueden incluir imágenes y datos de los documentos.

## Importar reglas

Usa dos columnas. La cabecera `Buscar` y `Reemplazar por` es opcional. En archivos de texto se admite UTF-8 con o sin BOM, con coma, punto y coma o tabulador como separador. Encierra entre comillas los valores que contengan el separador y duplica las comillas interiores. Cada registro ocupa una sola línea.

```csv
Buscar;Reemplazar por
ALFA;BETA
"Uno; dos";"Dijo ""hola"""
```

Un destino explícitamente vacío, como `ALFA;`, indica que se debe borrar la coincidencia. Una columna ausente es un error. En Excel usa valores explícitos en la primera hoja. Para eliminar texto de manera inequívoca usa una lista de texto o la interfaz. Se ignoran las filas en blanco y las demás hojas.

- Hasta 8 MiB por archivo, 4.096 caracteres por celda y 2.000 reglas en total al importar. La primera hoja admite hasta 2.001 filas contando la cabecera.
- En XLSX se comprueban el directorio, los tamaños y el CRC del ZIP. El límite es de 2.000 entradas y 32 MiB descomprimidos. El lector de Excel se ejecuta en un trabajador local que termina a los 30 segundos si no responde.
- Si el archivo es inválido, se conserva la lista previa. Corrígelo y vuelve a importarlo. Revisa los conflictos cuando haya varios destinos para un mismo texto.

## Integridad y rendimiento

El preanálisis reutiliza las coincidencias literales al medir los candidatos. La búsqueda conserva los índices de los grafemas Unicode originales, incluso cuando una vocal y su tilde están separadas. La comparación de píxeles ordena las zonas editadas una vez por página y compara el resto en bloques, incluidos los bytes de los bordes.

Antes de editar un PDF, se comprueba que cada página a escala 2 pueda representarse con un máximo de 16.777.216 píxeles y 32.767 por lado. El límite equivale a 64 MiB por imagen RGBA. Si se supera, el editor señala la página y conserva el PDF entero. El uso total de memoria puede superar el tamaño de una imagen.

## Construcción

Los [comandos de compilación](README.md#abrir-el-editor) usan Python 3.10 o superior. [src/scripts.json](src/scripts.json) define el orden compartido por los dos formatos y las pruebas de integración Node. Los scripts clásicos comparten ámbito para abrir desde disco sin servidor. Los nombres de archivo indican la función de cada módulo. Algunos símbolos internos mantienen su sufijo histórico por compatibilidad con los diagnósticos.

Cada entrada de `modules` asocia un archivo portátil con su fuente y su símbolo de inicio. Los scripts de `core` se cargan después de las bibliotecas. Si falta un componente, vuelve a extraer la carpeta completa. Para actualizar SheetJS, verifica el [archivo del proveedor](https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js) frente a `package/dist/xlsx.full.min.js` del [paquete oficial](https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz). Conserva el identificador `sheetjs`, comprueba la licencia y actualiza la huella del JavaScript en [tests/check_build.py](tests/check_build.py). Esta actualización corrige la exposición de la versión 0.18.5 a [CVE-2023-30533](https://github.com/advisories/GHSA-4r6h-8v6p-xvw6) y [CVE-2024-22363](https://github.com/advisories/GHSA-5pgg-2g8v-p4x9).

## Ejecutar las pruebas

En Linux instala Python 3.10 o posterior con `venv`, Node.js 20 o posterior, Poppler (`pdftoppm` y `pdftotext`) y fuentes métricamente compatibles con Helvetica, Times y Courier, como las de URW Base 35. Ejecuta desde la raíz del proyecto con las aserciones de Python activadas.

```sh
sh tests/setup.sh --firefox
.venv/bin/python -B tests/run_541.py --cantidad 2000 --registro resultados --firefox
```

La preparación instala [las dependencias de pruebas](requirements.txt) en `.venv` y necesita red. Utiliza Chromium del sistema, o descarga el de Playwright si no lo encuentra. Puedes indicar un ejecutable con `CHROMIUM_PATH` o elegir el renderizador de Poppler mediante `PDFTOPPM`. Si la política de Chromium bloquea el acceso a archivos locales, las pruebas portátiles afectadas usan los mismos scripts mediante URL Blob sin red. Firefox abre el HTML desde disco. Omite `--firefox` en ambos comandos para usar solo Chromium.

El ejecutor conserva el nombre histórico `run_541.py`. Reconstruye los dos formatos, valida la sintaxis, comprueba 46 entradas con 12 reglas y procesa el lote sintético indicado. Guarda los resultados y la huella del HTML en `resultados/resumen.json`. Los casos 4.8.4 y 4.8.5 de [tests/legacy/](tests/legacy/) esperan que ciertas sustituciones válidas se bloqueen. Solo sirven como referencia histórica. La batería utiliza `engine_486.cjs` con las expectativas vigentes.

Para medir por separado la búsqueda y la comparación visual, indica un HTML original de confianza. El programa alterna las versiones, verifica los resultados y presenta la mediana de siete muestras tras el calentamiento. Los tiempos dependen del equipo y de su carga.

```sh
.venv/bin/python -B tests/benchmark.py --base "ruta/al/Editor PDF 5.5.1.html"
```

## Repetir la comparación de los cinco ejemplos

Esta prueba específica usa cinco PDF de nueve páginas en total. El paquete no incluye esos documentos. Trabaja con copias y mantén los mismos nombres y rutas relativas en las carpetas de entrada y salida. Usa la regla mensual de agosto a diciembre de 2026, el orden día/mes/año y el modo Fiel. Extrae de cada ZIP únicamente los PDF de salida. Repite con la ampliación de fechas activada para la última orden.

```sh
python3 -B tests/check_month_551.py originales salida_fiel
python3 -B tests/check_month_551.py originales salida_ampliada --ampliar
```

El verificador calcula el resultado esperado a partir de la entrada, comprueba los días de la semana, mantiene las fechas de generación y compara con dos motores a 216 ppp. Solo imprime recuentos. El antiguo `check_month_541.py` corresponde a otro lote de doce páginas.

## Redistribución

El código propio de esta revisión está bajo GNU AGPL v3 o posterior. El [texto de la licencia](LICENSE) también se incluye en ambos formatos. Las bibliotecas pdf-lib, JSZip, SheetJS, Tesseract.js, node-unrar-js y [MuPDF 1.28.6](https://github.com/ArtifexSoftware/mupdf/tree/1.28.6) mantienen sus [avisos](licenses/).

Al compartir una compilación, facilita también el código fuente correspondiente de esa versión, los scripts de construcción, las licencias y el código correspondiente de los componentes que lo requieran, incluido MuPDF bajo AGPL. Verifica que las fuentes coincidan con los binarios distribuidos. Si ofreces una versión modificada por red, proporciona a sus usuarios acceso al código correspondiente conforme a la sección 13 de la AGPL. Artifex ofrece también [licencias comerciales](https://artifex.com/).

Separa el ZIP de fuentes de la carpeta portátil. Excluye accesos directos, entornos virtuales, archivos de caché, resultados locales y documentos privados. Conserva únicamente los PDF sintéticos de `tests/fixtures/` en las fuentes.
