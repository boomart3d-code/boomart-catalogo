# Radar Saint Seiya Perú: contenido y fotografía

Dirección aprobada por Adrián el 6 de diciembre de 2026: reforzar el Radar, incorporar novedades relevantes y dar prioridad a las fotografías y al atractivo visual para los fans. Mantener la identidad cálida de BoomArt.

## Experiencia publicada en esta entrega

- Portada editorial con selección visual, dos historias para descubrir, guías y calendario.
- 21 artículos: 13 anteriores y 8 añadidos el 6 de diciembre (6 novedades/hallazgos y 2 guías).
- 115 imágenes editoriales distintas alojadas en BoomArt, incluidas las fotos de las 7 fichas existentes. No son 115 fotografías nuevas: 77 imágenes remotas se trasladaron al sitio y se incorporaron otras vistas oficiales.
- Fotografías completas y proporcionales; miniaturas para móvil y vistas previas de 1200 × 630 con márgenes, sin recortar la imagen. Sin IA generativa.
- Galería ampliable en las notas con controles, teclado y devolución de foco. Enlaces entre artículos y opciones de compartir en WhatsApp y Facebook.
- Inclusión del seguimiento existente `src/track.js` en las páginas públicas del Radar; moderación excluida. No cambia el servicio, el esquema ni el panel de visitas que tiene reservado Claude. Verificar resultados reales desde el panel: cargar el script no demuestra crecimiento ni atribución correcta por sí solo.

## Selección editorial

Usar fuentes primarias japonesas y chinas. Los foros sirven para descubrir pistas; comprobar sus afirmaciones con una fuente identificable. Nombrar las fuentes en el contenido visible, conservando sus URLs en los datos para auditoría. Mantener enlaces propios, contacto y funciones de compartir.

Separar tres tipos: novedad fechada, hallazgo/archivo y guía. La fecha de publicación del Radar y la fecha del anuncio no son equivalentes. No presentar reservas vencidas como abiertas ni anuncios antiguos como hechos nuevos. Distinguir evento, preventa, despacho y disponibilidad peruana. No inferir stock en Perú.

Cada nota debe responder qué ocurrió, por qué le interesa al fan y qué puede comprobar en las fotos. Priorizar información concreta, comparaciones documentadas y nostalgia sin recuerdos inventados. Las guías complementan las noticias cuando no hay un anuncio suficientemente verificable.

## Tratamiento visual de las próximas notas

1. Revisar el Radar para evitar duplicados y buscar imágenes oficiales en la fuente original.
2. Elegir una portada reconocible al tamaño del celular. No usar una imagen genérica si existe la foto del lanzamiento.
3. Cuando existan vistas relevantes, incorporar una galería con ángulos y detalles distintos. No repetir imágenes solo para elevar el número.
4. Descargar materiales que permitan uso editorial y registrar origen, crédito, dimensiones, descripción y cualquier limitación. Respetar avisos de muestra/prototipo y las marcas de agua originales.
5. Reducir y comprimir sin deformar, cortar piezas, aumentar resolución artificialmente, quitar créditos ni recrear el producto con IA.
6. Generar miniatura y vista previa para compartir; los campos opcionales del objeto de imagen son `thumb`, `thumbWidth` y `share`. El original visible sigue en `src`.
7. Revisar las fotografías una por una, su correspondencia con el texto y su lectura móvil. Una miniatura técnica correcta no demuestra fidelidad visual.

`data/radar-fotos-procedencia.json` registra la procedencia de esta entrega; los objetos de `radar-noticias.json` guardan pie y crédito. Los objetos de `radar-figuras.json` conservan las fuentes de sus fichas. Los precios históricos de la galería siguen fechados al 27 de noviembre de 2026; no se renuevan por haber mejorado sus fotografías.

## Continuidad y evaluación

Conservar la cadencia existente: búsqueda/publicación martes y viernes a las 9:00 y evaluación lunes a las 10:00, hora de Perú. Priorizar calidad; si no hay una noticia verificable, reportarlo. No crear otra automatización duplicada.

Para cada tema importante preparar una adaptación visual para redes, con utilidad propia y enlace con UTM a la nota. Compartir en Facebook las publicaciones de Instagram. Los grupos tienen reglas particulares: no publicar promociones donde estén prohibidas o no se haya comprobado que se admiten. Registrar qué se preparó, qué se publicó y qué quedó pendiente.

Evaluar lectores del Radar, origen de visitas, lectura de otra nota, retorno, compartidos y conversaciones. Establecer una línea de base con datos reales antes de fijar metas numéricas. No equiparar impresiones sociales con lectores ni prometer tráfico por optimizar SEO o Discover.

## Generación y pruebas

Fuente: `scripts/radar-content.mjs`, `data/radar-noticias.json`, `data/radar-figuras.json`. Regenerar con `node scripts/build-ai-catalog.mjs`. No editar únicamente el HTML generado.

Comprobar estructura/SEO y feeds, imágenes locales, enlaces propios, vistas previas, filtros, galerías, comunidad en demostración local, contraste y desbordes en celular. En pruebas interceptar telemetría y no escribir en bases reales.

## Pendientes que requieren evidencia posterior

- Confirmar visitas reales del Radar y su lectura en el panel de Claude.
- Revisar los resultados de la ejecución editorial del viernes 4 de diciembre; el estado activo del horario no demuestra una ejecución exitosa.
- Ejecutar y comprobar la distribución de las nuevas notas en redes propias; preparar textos o imágenes no equivale a publicarlos.
- Incorporar más vitrinas peruanas solo con permiso de sus autores y sin reutilizar material identificable del cliente anónimo sin autorización.

## Relevo de implementación · Codex · 6 de diciembre de 2026

Trabajo aislado en la rama `codex/radar-visual-20261206`, desde `origin/main` en `3116c7565`. No se editó el checkout reservado de Claude ni sus servicios. Las dos notas con plazos vencidos muestran su estado y fecha de actualización.

Validación local: 69 combinaciones (portada, galería y 21 notas a 360, 390 y 1280 px), sin imágenes rotas, imágenes remotas dentro del contenido, errores de JavaScript ni desbordes. Contraste medido a 390 px en las 23 páginas: cero observaciones tras corregir colores heredados de navegación. Filtros, galería, teclado, Escape, foco y acceso de comunidad verificados en demostración local. SEO: 520 páginas, cero observaciones. Feeds: 439 productos, 496 filas de OpenAI, cero errores y dos avisos existentes. En Windows, las huellas de feeds se verifican con finales de línea LF, como los blobs del repositorio; un checkout CRLF produce falsos errores de huella.

La automatización editorial existente se reforzó con los criterios de fotografía, relevancia y fechas, conservando su horario y chat de destino. El resultado de publicación y el SHA definitivo se registran en el relevo de `D:/BOOMART-EQUIPO`; las pruebas locales no se presentan como evidencia de publicación o crecimiento de audiencia.
