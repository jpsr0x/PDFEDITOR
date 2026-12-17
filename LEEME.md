# EditorPDF 5.5.1

Abre el HTML autónomo en un navegador de escritorio. Funciona localmente, sin subir documentos. Esta revisión parte de la aplicación 5.5.0 suministrada. El paquete 5.4.1 aportó la estructura modular, las bibliotecas y las pruebas anteriores. La reconstrucción de 5.5.0 coincidió byte por byte con el HTML de entrada antes de aplicar los cambios.

## Conservar el diseño

1. Carga los originales, indica las sustituciones y deja seleccionado **Fiel**. La alineación y la ampliación de fechas se inician desactivadas.
2. Escanea el lote. El análisis distingue coincidencias literales y candidatos medidos. Los campos protegidos, las fechas fragmentadas y el espacio disponible pueden afectar al total aplicable.
3. Aplica la regla. En **Antes y después**, revisa la página completa y los cambios concretos. Al corregir una segunda vez, la comparación sigue partiendo del original.
4. Si el cambio no cabe, consulta el aviso. Para fechas escritas, **Ampliar fechas escritas si hay espacio** permite ajustar espacios y, si hace falta, desplazar la hora y el detalle de esa línea. **Alinear fecha y hora al cambiar la fecha** afecta solo a las cabeceras editadas. **Ajustar solo espacios** es una operación explícita independiente.

Los archivos sin sustituciones ni ajustes se conservan byte por byte. Un PDF editado puede cambiar de tamaño e identificador interno. El editor verifica contenido, geometría, elementos del documento y píxeles fuera de las zonas de edición. Los avisos de tipografía, ampliación, OCR y orden de lectura requieren revisión visual. Los ZIP exportados pueden incluir imágenes y datos de los documentos.

## Construcción y pruebas

Desde la raíz de este paquete, con Python 3.10 o superior, ejecuta uno o ambos comandos. El primero genera `Editor PDF 5.5.1.html`. El segundo genera `portable/index.html` y sus archivos locales.

```sh
python3 -B build.py
python3 -B build_linked.py portable
```

La batería se ejecuta en Linux con Node.js, Chromium, Python, Playwright, PyMuPDF, ReportLab, Pillow y Poppler. Algunas pruebas buscan Chromium en `/usr/bin/chromium`. El navegador Firefox se instala mediante Playwright si se quiere repetir ese control adicional. El verificador de los cinco ejemplos requiere NumPy. Usa Python con las aserciones activadas.

```sh
python3 -B tests/run_541.py --cantidad 2000 --registro resultados
python3 -B tests/test_input_output.py --browser firefox --captures vistas
```

El nombre del ejecutor histórico se conserva por compatibilidad. La batería reconstruye ambos formatos y usa documentos sintéticos. Incluye `test_matrix_551.py` con 46 entradas y 12 reglas. Para elegir el ejecutable de Poppler se admite la variable `PDFTOPPM`. Debe contar con fuentes compatibles con Helvetica, Times y Courier. La comparación usa la zona visible del PDF con `-cropbox`.

## Repetir la comparación de los cinco ejemplos

Esta prueba específica usa cinco PDF de nueve páginas en total. El paquete no incluye esos documentos. Trabaja con copias y mantén los mismos nombres y rutas relativas en las carpetas de entrada y salida. Usa la regla mensual de agosto a diciembre de 2026, el orden día/mes/año y el modo Fiel. Extrae de cada ZIP únicamente los PDF de salida. Repite con la ampliación de fechas activada para la última orden.

```sh
python3 -B tests/check_month_551.py originales salida_fiel
python3 -B tests/check_month_551.py originales salida_ampliada --ampliar
```

El verificador calcula el resultado esperado a partir de la entrada, comprueba los días de la semana, mantiene las fechas de generación y compara con dos motores a 216 ppp. Solo imprime recuentos. El antiguo `check_month_541.py` corresponde a otro lote de doce páginas.
