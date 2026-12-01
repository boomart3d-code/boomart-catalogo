# Categorías de la tienda

Decisión de Adrián, 1 de diciembre de 2026.

## Regla para productos nuevos

1. Cada producto va a la **franquicia o temática** más cercana: Saint Seiya, Dragon Ball, Harry Potter, Videojuegos, etc.
2. Si es una figura sin franquicia (un art toy, por ejemplo), su categoría principal es **Figuras Coleccionables**.
3. Cuando se juntan **4 o más productos** de un tema que no tiene categoría, se crea una categoría nueva.
4. No se usa una categoría de «misceláneos» o «varios»: nadie la busca y debilita el catálogo.

## Vitrinas transversales

Dos categorías reúnen también productos de otras categorías mediante `extraCategories` en `data/products.json`.
Cada producto conserva su categoría principal.

- **Figuras Coleccionables**: todas las figuras (Dragon Ball, One Piece, Tortugas Ninja, Superhéroes, chibis de
  Harry Potter y Fawkes, figuras navideñas, CR7, ZKULL, Kratos y Mario Billy). Al agregar una figura nueva, sumar
  `"Figuras Coleccionables"` a sus `extraCategories`.
- **Videojuegos**: palomeras de Super Mario, Pato Lucas Kratos y Mario Billy como categoría principal; Zelda,
  soportes de mando, Santa Mario, Sonic y Gengar navideños como categoría extra. Al agregar algo de videojuegos,
  sumar `"Videojuegos"` a sus `extraCategories` (o usarla como principal si no tiene franquicia propia).

En la tienda, estas dos vitrinas agrupan sus productos por franquicia (primero los propios). Ver `VITRINAS` en
`src/app.js`.

## Dónde se define una categoría

Al crear una categoría nueva hay que tocar:

- `data/products.json` (`category` / `extraCategories`).
- `scripts/build-ai-catalog.mjs`: `CAT_CONTEXT`, `CATEGORY_META` (H1, título e introducción para Google) y
  `CAT_TILE_ORDER` (baldosa en las fichas).
- `src/boomart-v2.js`: tema de la portada y la vista de categoría (título, texto, imagen, `tone`, `ids`, música).
- `src/app.js`: `CATEGORY_ORDER`.
- `src/shopping-assistant.js`: lista de categorías del asistente.
- `index.html`: enlace en el pie (las landings de Halloween y Saint Seiya se copian de la portada).
- `data/ads-grupos.json`: regla de `temaPrincipal` y, si corresponde, el grupo de anuncios.
