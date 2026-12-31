# Bum R1 para la web

Herramientas para exportar a Bum R1 (personaje de «Diario de una impresora 3D») desde su componente original
en `D:/CLAUDE CODE/video-tools/boomart-videos/src/personaje/`.

- `gen-bum.tsx`: SVG fijos (`assets/bum/bum-*.svg`).
- `anim-bum.tsx`: animación en bucle de la portada (`assets/bum/bum-anim.json`): 8,4 s a 15 cuadros por segundo.
  Bum imprime una estrella, parpadea, saluda, señala la impresión, celebra al terminar y vuelve a empezar.
  El JSON trae tramos con un SVG base y, por cuadro, solo los atributos que cambian; `src/anio-nuevo.js` lo reproduce.

Uso (desde esta carpeta):

    node build.cjs anim-bum.tsx && node anim-bum.mjs ../../assets/bum/bum-anim.json
    node build.cjs gen-bum.tsx && node gen-bum.mjs

Reglas: respetar la biblia del personaje (no redibujarlo ni agregarle accesorios sin aprobación de Adrián).
