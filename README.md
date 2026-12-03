# ContaScan 4.0 — Escáner inteligente con Gemini

Esta versión conserva el prototipo ContaScan 3.3 y amplía su módulo de escaneo con análisis multimodal de documentos mediante Gemini.

## Funcionalidades incorporadas
- Cámara del dispositivo (incluye cámara trasera en móviles) y selección desde galería.
- Carga de imágenes JPG/PNG/WEBP y PDF.
- Vista previa previa al análisis, recorte y rotación.
- Análisis real con Gemini desde un backend Node.js.
- Extracción estructurada de datos, partidas y transcripción completa.
- Campos editables, copia de transcripción, exportación Word y Excel.
- Avisos de calidad de imagen y campos no identificados sin inferencias.
- Conserva dashboard, bandeja, proyectos, colaboradores, reportes, tema oscuro y demás vistas preexistentes.
- La imagen original se guarda en IndexedDB del navegador al guardar el comprobante; los metadatos se conservan localmente.

## Requisitos
- Node.js 20 o superior.
- Una API Key de Gemini creada en Google AI Studio.
- Conexión a internet para descargar librerías del navegador y llamar a Gemini.

## Instalación
1. Descomprime el ZIP.
2. Abre una terminal dentro de la carpeta `ContaScan_Gemini_IA`.
3. Ejecuta `npm install`.
4. Copia `.env.example` como `.env`.
5. Abre `.env` y reemplaza el valor de `GEMINI_API_KEY` por tu clave real.
6. Ejecuta `npm start`.
7. Abre `http://localhost:3000`.

En Windows puedes copiar `.env.example` como `.env` desde el Explorador y editarlo con Bloc de notas.

## Uso en celular
Para probar cámara en el mismo equipo, localhost suele ser tratado como contexto seguro. Para acceder desde otro celular, publica la aplicación en un hosting HTTPS (por ejemplo, un servicio Node compatible) y configura `GEMINI_API_KEY` como variable secreta del servidor. No compartas la clave ni la coloques en `public/index.html`.

## Seguridad y límites
- La API Key solo se lee desde `process.env` en el backend.
- El servidor limita el tamaño de archivo a 15 MB y aplica rate limiting.
- El navegador no puede verificar por sí mismo la validez tributaria de SUNAT. Los resultados de IA deben revisarse por una persona.
- Los datos del prototipo y las imágenes se guardan en el navegador del equipo. No existe todavía una base de datos multiusuario ni sincronización entre dispositivos.
- La exportación Word es un documento HTML compatible con Microsoft Word; Excel se genera como `.xlsx`.
- La cámara requiere permiso del usuario y contexto seguro HTTPS o localhost.
- El sistema transmite el documento al proveedor Gemini para analizarlo; evita usar datos sensibles reales sin revisar las condiciones de privacidad y tratamiento de datos aplicables.

## Prueba técnica realizada al paquete
Se verificó la presencia de los archivos principales y la sintaxis JavaScript del servidor. La llamada real a Gemini y la captura física de cámara requieren una API Key válida, permisos del dispositivo y ejecución del servidor; no es posible certificar esas acciones desde este entorno sin tus credenciales y dispositivo.
