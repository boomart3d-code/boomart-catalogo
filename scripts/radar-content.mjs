import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const SITE = "https://boomart.pe";
const SOCIAL_IMAGE = "/assets/boomart-og.jpg";
const FIGURE_GALLERY = "/radar/galeria-figuras/";
const FIGURE_CHECK_DATE = "2026-11-27";
const FIGURE_LINES = { "myth-cloth-ex": "Myth Cloth EX", vintage: "Vintage · Saint Cloth Series", appendix: "Saint Cloth Myth Appendix" };
const PRICE = new Intl.NumberFormat("es-PE");
const ESTIMATE = new Intl.NumberFormat("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const EXCHANGE = { JPY: { usd: 0.00627, pen: 0.02170 }, CNY: { usd: 0.1502, pen: 0.5211 } };
const estimate = (amount, currency) => `≈ US$ ${ESTIMATE.format(amount * EXCHANGE[currency].usd)} · S/ ${ESTIMATE.format(amount * EXCHANGE[currency].pen)}`;
const SECTIONS = {
  figuras: "Figuras", manga: "Manga", anime: "Anime y cine",
  videojuegos: "Videojuegos", aniversarios: "Aniversarios", curiosidades: "Curiosidades",
};
const MONTH = new Intl.DateTimeFormat("es-PE", { month: "long", year: "numeric", timeZone: "UTC" });
const DAY = new Intl.DateTimeFormat("es-PE", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const escape = (value) => String(value).replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[char]);
const route = (post) => `/radar/${post.slug}/`;
const dateText = (day) => DAY.format(new Date(`${day}T12:00:00Z`));
const monthText = (month) => MONTH.format(new Date(`${month}-01T12:00:00Z`));
const publisher = { "@type": "Organization", name: "BoomArt", url: `${SITE}/` };
const hasHttps = (value) => typeof value === "string" && /^https:\/\//.test(value) && URL.canParse(value);
const isDate = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && new Date(value).toJSON()?.slice(0, 10) === value;
const validLink = ({ url, label }) => typeof label === "string" && label.trim() && hasHttps(url);

const imageUrl = (image) => new URL(image.src, SITE).href;
const shareUrl = (image) => new URL(image.share || image.src, SITE).href;
const responsivePhoto = (photo, sizes = "(max-width: 600px) 92vw, 600px") => photo.thumb
  ? `srcset="${escape(photo.thumb)} ${photo.thumbWidth}w, ${escape(photo.src)} ${photo.width}w" sizes="${sizes}"` : "";
const isGuide = (post) => post.kind === "guide";
const photoCount = (post) => 1 + (post.gallery?.length || 0);
const readingTime = (post) => Math.max(1, Math.ceil(post.paragraphs.join(" ").split(/\s+/).length / 200));

function validImage(image) {
  if (!image || !image.alt || !image.caption || !image.credit || !hasHttps(image.source)) return false;
  const pressAsset = typeof image.src === "string" && /^\/assets\/radar\/prensa\/[\w.-]+$/.test(image.src)
    && !image.src.includes("..") && hasHttps(image.original);
  return (pressAsset || hasHttps(image.src))
    && Number.isInteger(image.width) && Number.isInteger(image.height) && image.width > 0 && image.height > 0;
}

export async function readRadarPosts(root) {
  const posts = JSON.parse(await readFile(path.join(root, "data/radar-noticias.json"), "utf8"));
  if (!Array.isArray(posts) || !posts.length) throw new Error("El Radar necesita al menos una nota.");
  const seen = new Set();
  for (const post of posts) {
    const calendar = !post.release || (/^\d{4}-(0[1-9]|1[0-2])$/.test(post.release) && post.market);
    const sources = Array.isArray(post.sources) && post.sources.length && post.sources.every(validLink);
    const text = [post.title, post.type, post.description, post.question].every(value => typeof value === "string" && value.trim());
    const paragraphs = Array.isArray(post.paragraphs) && post.paragraphs.length && post.paragraphs.every(value => typeof value === "string" && value.trim());
    const cover = validImage(post.cover);
    const gallery = !post.gallery || (Array.isArray(post.gallery) && post.gallery.every(validImage));
    const media = !post.mediaLinks || (Array.isArray(post.mediaLinks) && post.mediaLinks.every(validLink));
    const date = isDate(post.date) && (!post.announcementDate || isDate(post.announcementDate));
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(post.slug) || seen.has(post.slug) ||
        !Object.hasOwn(SECTIONS, post.category) || !date ||
        !calendar || !sources || !text || !paragraphs || !cover || !gallery || !media) throw new Error(`Nota del Radar inválida: ${post.slug}`);
    seen.add(post.slug);
  }
  return posts.sort((a, b) => b.date.localeCompare(a.date));
}

async function readRadarFigures(root) {
  const figures = JSON.parse(await readFile(path.join(root, "data/radar-figuras.json"), "utf8"));
  if (!Array.isArray(figures) || !figures.length) throw new Error("El Radar necesita al menos una ficha de figura.");
  const ids = new Set();
  const validPhoto = (photo) => photo?.alt && (hasHttps(photo.src) || /^\/assets\/radar\/prensa\/[\w.-]+$/.test(photo.src))
    && Number.isInteger(photo.width) && Number.isInteger(photo.height) && photo.width > 0 && photo.height > 0;
  const validPrice = (price) => Number.isFinite(price) && price > 0;
  const validListing = (listing) => listing?.seller && listing.status;
  for (const { id, line, name, edition, description, cover, source, japan, shop, china, photos, details } of figures) {
    if (typeof id !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || ids.has(id)
      || !Object.hasOwn(FIGURE_LINES, line) || !name || !edition || !description
      || !validPhoto(cover) || !hasHttps(source) || !Array.isArray(details) || !details.length
      || !validListing(japan) || !validPrice(japan.price)
      || (shop && (!validListing(shop) || !validPrice(shop.price) || !hasHttps(shop.url)))
      || (china && (!validListing(china) || !hasHttps(china.url) || (china.price !== undefined && !validPrice(china.price))))
      || (photos && (!Array.isArray(photos) || !photos.every(validPhoto)))) {
      throw new Error(`Ficha de figura inválida: ${id}`);
    }
    ids.add(id);
  }
  return figures;
}

export function radarHomeBlock(posts) {
  const cards = posts.slice(0, 3).map(post => `<article>
              <a class="home-radar-note" href="${route(post)}">
                <img src="${escape(post.cover.src)}" width="${post.cover.width}" height="${post.cover.height}" alt="" loading="lazy" decoding="async">
                <div><p>${escape(post.type)}</p><h3>${escape(post.title)}</h3></div>
              </a>
            </article>`).join("\n            ");

  return `
      <section class="home-radar" id="radar-saint-seiya" aria-labelledby="homeRadarTitle">
        <div class="home-radar-inner">
          <div class="home-radar-header">
            <div>
              <h2 id="homeRadarTitle">Radar Saint Seiya Perú</h2>
              <p>Noticias de Los Caballeros del Zodiaco para coleccionistas de Perú.</p>
            </div>
            <nav class="home-radar-links" aria-label="Novedades y taller">
              <a class="home-radar-all" href="/radar/">Ver todas las novedades</a>
              <a href="${FIGURE_GALLERY}">Galería de figuras</a>
              <a href="/nosotros.html">Conoce BoomArt</a>
            </nav>
          </div>
          <div class="home-radar-grid">
            ${cards}
          </div>
        </div>
      </section>
      `;
}

export function radarSitemap(posts) {
  return ["/radar/", FIGURE_GALLERY, ...posts.map(route)].map(url => ({ loc: SITE + url, priority: "0.6", changefreq: url === "/radar/" ? "daily" : "monthly" }));
}

export function radarLlms(posts) {
  return [
    "- [Radar Saint Seiya Perú](https://boomart.pe/radar/): portal editorial de BoomArt con novedades de figuras licenciadas, manga, anime, cine y videojuegos, aniversarios y curiosidades. Incluye fuentes y distingue el lanzamiento de la llegada a Perú.",
    `- [Galería de figuras de Saint Seiya](${SITE + FIGURE_GALLERY}): fichas en español con fotos oficiales, ediciones, tiendas y precios de Japón y China continental en sus monedas de origen.`,
    ...posts.slice(0, 5).map(post => `- [${post.title}](${SITE + route(post)}): ${post.description}`),
  ].join("\n");
}

function siteFrame({ title, description, url, schema, content, cover, modules = [], privatePage = false }) {
  const meta = privatePage ? '<meta name="robots" content="noindex,follow">' : `<link rel="canonical" href="${SITE + url}">
    <meta property="og:type" content="${schema["@type"] === "Article" ? "article" : "website"}">
    <meta property="og:title" content="${escape(title)}">
    <meta property="og:description" content="${escape(description)}">
    <meta property="og:url" content="${SITE + url}">
    <meta name="robots" content="max-image-preview:large">
    <meta property="og:image" content="${escape(cover ? shareUrl(cover) : SITE + SOCIAL_IMAGE)}">${cover ? `\n    <meta property="og:image:alt" content="${escape(cover.alt)}">${cover.share ? '\n    <meta property="og:image:width" content="1200">\n    <meta property="og:image:height" content="630">' : ""}` : ""}
    <meta property="og:locale" content="es_PE">
    <meta name="twitter:card" content="summary_large_image">
    <link rel="alternate" type="application/rss+xml" title="Radar Saint Seiya Perú" href="/radar/feed.xml">
    <script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", ...schema }).replace(/</g, "\\u003c")}</script>`;
  const needsCommunity = modules.includes("radar-comunidad") || modules.includes("radar-moderar");
  const scripts = [
    ...(needsCommunity ? ['<script src="/vitrina/vendor/supabase-js-2.117.2.umd.js" defer></script>', '<script src="/src/supabase-config.js" defer></script>'] : []),
    ...modules.map(name => `<script type="module" src="/src/${name}.js?v=${name === "radar-moderar" ? 2 : 4}"></script>`),
    ...(!privatePage ? ['<script src="/src/track.js?v=8" defer></script>'] : []),
  ].join("\n    ");
  return `<!doctype html>
<html lang="es-PE">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${escape(title)} | BoomArt</title>
    <meta name="description" content="${escape(description)}">
    ${meta}
    <link rel="icon" type="image/svg+xml" href="/assets/boomart-mark.svg?v=8">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700;800;900&family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="/src/styles.css?v=73">
    <link rel="stylesheet" href="/src/tema-calido.css?v=8">
    <link rel="stylesheet" href="/src/radar.css?v=6">
    ${scripts}
  </head>
  <body class="radar-site">
    <a class="radar-skip" href="#contenido">Ir al contenido</a>
    <header class="site-header">
      <a class="brand" href="/" aria-label="BoomArt inicio"><img class="brand-logo" src="/assets/boomart-logo.svg" alt=""><span><strong>BoomArt</strong></span></a>
      <nav aria-label="Secciones de BoomArt">
        <a href="/radar/"${url === "/radar/" ? ' aria-current="page"' : ""}>Radar Saint Seiya</a>
        <a href="${FIGURE_GALLERY}"${url === FIGURE_GALLERY ? ' aria-current="page"' : ""}>Galería</a>
        <a href="/historias/">Historias</a>
        <a href="/categoria/saint-seiya/">Catálogo</a>
      </nav>
    </header>
    ${content}
    <footer class="radar-footer">
      <div class="radar-wrap">
        <p>Radar Saint Seiya Perú · Un proyecto editorial independiente de BoomArt</p>
        <nav aria-label="Enlaces del Radar"><a href="/nosotros.html">Conoce BoomArt</a><a href="/radar/feed.xml">Suscríbete por RSS</a><a href="/politicas.html">Privacidad</a><a href="mailto:contacto@boomart.pe">Contacta a la redacción</a><a href="https://wa.me/51925666542" target="_blank" rel="noopener noreferrer">Escríbenos por WhatsApp</a></nav>
      </div>
    </footer>
  </body>
</html>
`;
}

function editorialImage(photo, className, priority = false, zoom = false) {
  const loading = priority ? 'fetchpriority="high"' : 'loading="lazy"';
  return `<figure class="${className}">
      ${zoom ? `<button class="radar-figure-zoom" type="button" data-photo="${escape(photo.src)}" aria-label="Ampliar: ${escape(photo.alt)}">` : ""}<img src="${escape(photo.src)}" ${responsivePhoto(photo)} width="${photo.width}" height="${photo.height}" alt="${escape(photo.alt)}" ${loading} decoding="async">${zoom ? '<span class="radar-zoom-hint">Ampliar fotografía ↗</span></button>' : ""}
      <figcaption>${escape(photo.caption)} ${escape(photo.credit)}</figcaption>
    </figure>`;
}

function feature(post) {
  return `<article class="radar-feature">
    <div class="radar-feature-copy">
      <p class="radar-label">En primer plano · ${escape(post.type)}</p>
      <h2><a href="${route(post)}">${escape(post.title)}</a></h2>
      <p>${escape(post.description)}</p>
      <p class="radar-meta">${photoCount(post)} imágenes · ${readingTime(post)} min de lectura</p>
      <a class="radar-action" href="${route(post)}">Leer la nota <span aria-hidden="true">→</span></a>
    </div>
    ${editorialImage(post.cover, "radar-feature-photo", true)}
  </article>`;
}

function postCard(post) {
  return `<article class="radar-card" data-section="${post.category}">
    <a class="radar-card-image" href="${route(post)}" aria-label="Leer: ${escape(post.title)}"><img class="radar-card-photo" src="${escape(post.cover.src)}" ${responsivePhoto(post.cover, "(max-width: 600px) 90vw, (max-width: 840px) 45vw, 360px")} width="${post.cover.width}" height="${post.cover.height}" alt="${escape(post.cover.alt)}" loading="lazy" decoding="async"><span class="radar-photo-count">${photoCount(post)} ${photoCount(post) === 1 ? "imagen" : "imágenes"}</span></a>
    <div class="radar-card-copy"><p class="radar-label">${SECTIONS[post.category]} · ${escape(post.type)}</p>
    <h3><a href="${route(post)}">${escape(post.title)}</a></h3>
    <p>${escape(post.description)}</p>
    <p class="radar-meta"><time datetime="${post.date}">${dateText(post.date)}</time> · ${readingTime(post)} min</p></div>
  </article>`;
}

function homepage(posts) {
  const referenceMonth = posts[0].date.slice(0, 7);
  const calendar = posts.filter(post => post.release && post.release >= referenceMonth).sort((a, b) => a.release.localeCompare(b.release));
  const lead = posts.find(post => post.featured) || posts[0];
  const galleryLead = posts.find(post => post.gallery?.length) || posts.find(post => post.slug !== lead.slug) || lead;
  const visual = posts.filter(post => post.visualPick || post.slug === "caballeros-dorados-perfumes-fairytail").slice(0, 2);
  const guides = posts.filter(isGuide);
  const latest = posts.filter(post => !isGuide(post));
  return siteFrame({
    title: "Radar Saint Seiya Perú", url: "/radar/", cover: lead.cover,
    description: "Noticias de Saint Seiya para coleccionistas de Perú. Nuevas figuras, manga, anime, cine, videojuegos, aniversarios y curiosidades.",
    schema: { "@type": "Blog", name: "Radar Saint Seiya Perú", url: `${SITE}/radar/`, inLanguage: "es-PE", publisher },
    modules: ["radar-indice"],
    content: `<main id="contenido" class="radar">
      <div class="radar-wrap">
        <div class="radar-masthead">
          <p class="radar-label">Los Caballeros del Zodiaco · Novedades, imágenes y coleccionismo</p>
          <h1>Radar Saint Seiya <span>Perú</span></h1>
          <p>Vuelve a sentir el Cosmos. Descubre lo nuevo, mira cada detalle y comparte lo que hace especial a tu colección.</p>
          <nav aria-label="En esta página"><a href="#ultimas-notas">Novedades</a><a href="#guias">Para coleccionistas</a><a href="#calendario">Calendario</a><a href="${FIGURE_GALLERY}">Galería de figuras</a></nav>
          <p class="radar-small">Última publicación: <time datetime="${posts[0].date}">${dateText(posts[0].date)}</time> · Fuentes japonesas y chinas, explicadas desde Perú.</p>
        </div>
        ${feature(lead)}
        <section class="radar-visual-picks" aria-label="Más historias para descubrir">${visual.map(postCard).join("\n")}</section>
        <section class="radar-discover" aria-label="Explora el Radar">
          <div><p class="radar-label">Mira antes de elegir</p><h2>Tu próxima pieza empieza por un detalle.</h2><p>Explora ediciones, armaduras y fotografías oficiales completas en nuestra galería.</p><a class="radar-action" href="${FIGURE_GALLERY}">Explorar la galería →</a></div>
          <a href="${FIGURE_GALLERY}" aria-label="Abrir la galería de figuras"><img src="${escape(galleryLead.gallery?.[0]?.src || galleryLead.cover.src)}" alt="${escape(galleryLead.gallery?.[0]?.alt || galleryLead.cover.alt)}" width="${galleryLead.gallery?.[0]?.width || galleryLead.cover.width}" height="${galleryLead.gallery?.[0]?.height || galleryLead.cover.height}" loading="lazy"></a>
        </section>
        ${guides.length ? `<section class="radar-folio" id="guias" aria-labelledby="titulo-guias"><p class="radar-label">Para guardar y volver</p><h2 id="titulo-guias">Disfruta más tu colección</h2><p>Guías para mirar, comparar y elegir con calma.</p><div class="radar-guide-grid">${guides.map(postCard).join("\n")}</div></section>` : ""}
        <section class="radar-folio" id="ultimas-notas" aria-labelledby="titulo-notas">
          <p class="radar-label">Lo que se mueve en el universo Saint Seiya</p><h2 id="titulo-notas">Novedades y hallazgos</h2>
          <p>La fecha de cada tarjeta es la de publicación en el Radar. Dentro de la nota encontrarás cuándo se anunció y qué está confirmado para Perú.</p>
          <form class="radar-filters" id="radar-filters" hidden>
            <label>Buscar una nota <input type="search" name="buscar" placeholder="Pegaso, manga, Blokees…"></label>
            <label>Tema <select name="tema"><option value="">Todos los temas</option>${Object.entries(SECTIONS).map(([key, label]) => `<option value="${key}">${label}</option>`).join("")}</select></label>
          </form>
          <div class="radar-theme-buttons" hidden><button type="button" data-radar-theme="" aria-pressed="true">Todo</button>${Object.entries(SECTIONS).map(([key, label]) => `<button type="button" data-radar-theme="${key}" aria-pressed="false">${label}</button>`).join("")}</div>
          <p class="radar-feedback" id="radar-filter-status" role="status" hidden></p>
          <div class="radar-cards" id="radar-cards">
            ${latest.map(postCard).join("\n")}
          </div>
        </section>
        <section class="radar-folio" id="calendario" aria-labelledby="titulo-calendario">
          <h2 id="titulo-calendario">Calendario de lanzamientos</h2>
          <p>Las fechas corresponden al mercado indicado. Aquí actualizamos el estado cuando verificamos una llegada a Perú.</p>
          <div class="radar-calendar">
            ${calendar.length ? calendar.map(post => `<article>
              <time datetime="${post.release}">${monthText(post.release)} · ${escape(post.market)}</time>
              <h3><a href="${route(post)}">${escape(post.title)}</a></h3>
              <p>Perú · ${escape(post.peru || "Por verificar")}</p>
            </article>`).join("\n            ") : "<p>El calendario se actualizará con el siguiente lanzamiento confirmado.</p>"}
          </div>
        </section>
        <section class="radar-folio radar-related">
          <h2>Del anuncio a la vitrina</h2>
          <p>Explora cómo un coleccionista arma sus escenas con las piezas que encarga al taller.</p>
          <a href="/historias/vitrina-de-saint-seiya/">Leer la historia de su vitrina <span aria-hidden="true">→</span></a>
        </section>
      </div>
    </main>`,
  });
}

function figureImage(photo, priority = false) {
  return `<img src="${escape(photo.src)}" ${responsivePhoto(photo)} alt="${escape(photo.alt)}" width="${photo.width}" height="${photo.height}" ${priority ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">`;
}

function figureCard(figure, index, posts) {
  const { id, line, name, edition, description, cover, source, japan, shop, china, comparison, photos, details, post } = figure;
  const note = posts.find(candidate => candidate.slug === post);
  return `<article class="radar-figure-card" id="${id}" data-section="${line}">
    <div class="radar-figure-cover">
      ${figureImage(cover, index === 0)}
    </div>
    <div class="radar-figure-copy">
      <p class="radar-label">${FIGURE_LINES[line]}</p>
      <h2>${escape(name)}</h2>
      <p class="radar-figure-edition">${escape(edition)}</p>
      <p>${escape(description)}</p>
      <dl class="radar-figure-prices">
        <div>
          <dt>Japón · yenes (JPY)</dt>
          <dd><strong>¥${PRICE.format(japan.price)}</strong><span>${estimate(japan.price, "JPY")}</span><span>${escape(japan.seller)}</span><span>${escape(japan.status)}</span></dd>
          ${shop ? `<dd><strong>¥${PRICE.format(shop.price)}</strong><span>${estimate(shop.price, "JPY")}</span><span>${escape(shop.seller)}</span><span>${escape(shop.status)}</span></dd>` : ""}
        </div>
        <div>
          <dt>China continental · yuanes (CNY)</dt>
          <dd>
            ${china?.price ? `<strong>${PRICE.format(china.price)} CNY</strong><span>${estimate(china.price, "CNY")}</span>` : '<b>Precio por confirmar</b>'}
            ${china ? `<span>${escape(china.seller)}</span><span>${escape(china.status)}</span>` : '<a href="#tiendas-china">Ver tiendas oficiales en China</a>'}
          </dd>
        </div>
      </dl>
      ${comparison ? `<p class="radar-figure-comparison">${escape(comparison)}</p>` : ""}
      <details class="radar-figure-details">
        <summary>${photos?.length ? "Detalles y más fotos" : "Detalles de la figura"}</summary>
        <ul>${details.map(detail => `<li>${escape(detail)}</li>`).join("")}</ul>
        ${photos?.length ? `<div class="radar-figure-thumbnails">
          ${photos.map(photo => `<button type="button" class="radar-figure-zoom" aria-label="Ampliar ${escape(photo.alt)}">${figureImage(photo)}</button>`).join("")}
        </div>` : ""}
      </details>
      <nav class="radar-figure-links" aria-label="Más sobre ${escape(name)} · ${escape(edition)}">
        <span>Fotografías: Tamashii Nations</span>
        ${note ? `<a href="${route(note)}">Leer nota en el Radar</a>` : ""}
      </nav>
    </div>
  </article>`;
}

function figureGallery(figures, posts) {
  const title = "Galería de figuras de Saint Seiya";
  const description = "Fotos oficiales de Myth Cloth EX, reediciones vintage y armaduras de Saint Seiya. Compara precios y tiendas de Japón y China continental.";
  return siteFrame({
    title, description, url: FIGURE_GALLERY, cover: figures[0].cover,
    schema: {
      "@type": "CollectionPage", name: title, description,
      url: SITE + FIGURE_GALLERY, inLanguage: "es-PE", publisher, dateModified: FIGURE_CHECK_DATE,
      mainEntity: {
        "@type": "ItemList",
        itemListElement: figures.map((figure, index) => ({
          "@type": "ListItem", position: index + 1,
          name: `${figure.name} · ${figure.edition}`,
          url: `${SITE}${FIGURE_GALLERY}#${figure.id}`,
          image: imageUrl(figure.cover), description: figure.description,
        })),
      },
    },
    modules: ["radar-indice", "radar-galeria"],
    content: `<main id="contenido" class="radar radar-gallery">
      <div class="radar-wrap">
        <header class="radar-masthead">
          <p class="radar-label">Radar Saint Seiya Perú</p>
          <h1>Galería de figuras <span>Saint Seiya</span></h1>
          <p>Explora las fotos y compara las ediciones, los precios y las condiciones de venta en Japón y China continental.</p>
          <nav aria-label="En esta página"><a href="#figuras">Ver figuras</a><a href="#tiendas">Ver tiendas</a></nav>
        </header>
        <section id="figuras" aria-label="Figuras y precios">
          <p class="radar-gallery-date">Precios consultados el <time datetime="${FIGURE_CHECK_DATE}">${dateText(FIGURE_CHECK_DATE)}</time>. Los importes están en yenes japoneses (JPY) o yuanes chinos (CNY). Las cifras en dólares y soles son estimaciones al tipo de cambio referencial del 27 de noviembre de 2026. El envío y los cargos de importación se consultan aparte.</p>
          <p class="radar-gallery-date">Cambio usado por unidad: 1 yen ≈ US$ 0,00627 y S/ 0,02170 · 1 yuan ≈ US$ 0,1502 y S/ 0,5211. Fuentes: XE, Wise, WaveRate y Exchange Rates.</p>
          <form class="radar-filters" id="radar-filters" data-item="figura" hidden>
            <label>Buscar una figura <input type="search" name="buscar" placeholder="Pegaso, Atena, EX METAL…"></label>
            <label>Línea <select name="tema"><option value="">Todas las líneas</option>${Object.entries(FIGURE_LINES).map(([key, label]) => `<option value="${key}">${label}</option>`).join("")}</select></label>
          </form>
          <p class="radar-feedback" id="radar-filter-status" role="status" hidden></p>
          <div class="radar-figure-grid" id="radar-cards">
            ${figures.map((figure, index) => figureCard(figure, index, posts)).join("\n")}
          </div>
        </section>
        <dialog class="radar-photo-dialog" aria-label="Fotografía ampliada"><button type="button" aria-label="Cerrar fotografía">Cerrar ×</button><img alt=""></dialog>
        <section class="radar-folio" id="tiendas" aria-labelledby="titulo-tiendas">
          <h2 id="titulo-tiendas">Dónde consultar precios y stock</h2>
          <div class="radar-figure-stores">
            <div>
              <h3>Japón</h3>
              <ul>
                <li>AmiAmi lista el precio de tienda y el estado de la preventa.</li>
                <li>Tamashii Web Shop publica exclusivas, sorteos y condiciones de compra en Japón.</li>
              </ul>
            </div>
            <div id="tiendas-china">
              <h3>China continental</h3>
              <ul>
                <li>Tamashii Nations Store Shanghai publica novedades de su tienda en Shanghái.</li>
                <li>Las tiendas oficiales anunciadas por Bandai China incluyen Tmall, JD y su minitienda.</li>
              </ul>
              <p>En una preventa, <span lang="zh-Hans">定金</span> indica el adelanto, <span lang="zh-Hans">尾款</span> el saldo y <span lang="zh-Hans">全款</span> el precio completo.</p>
            </div>
          </div>
        </section>
      </div>
    </main>`,
  });
}

function loginForm() {
  return `<div data-login class="radar-login" hidden>
    <form data-sign-in>
      <label>Correo electrónico <input name="correo" type="email" autocomplete="email" required maxlength="254"></label>
      <button class="radar-action" type="submit">Entrar con mi correo</button>
      <p class="radar-small" data-login-hint>Te enviaremos un enlace de acceso. En la conversación se verá tu alias.</p>
    </form>
  </div>`;
}

function community(post) {
  return `<section class="radar-comunidad" id="comunidad" aria-labelledby="titulo-comunidad" data-radar-topic="${post.slug}">
    <h2 id="titulo-comunidad">Comunidad</h2>
    <p class="radar-discussion-question">${escape(post.question)}</p>
    <noscript><p>Activa JavaScript para valorar la nota o participar en la conversación.</p></noscript>
    <p data-preview class="radar-preview" hidden>Vista de prueba. Las participaciones se guardan solo en este navegador.</p>
    <p data-session class="radar-session" hidden>Sesión abierta <button type="button" class="radar-text-button" data-sign-out>Cerrar sesión</button></p>
    <p data-status class="radar-feedback" role="status">Cargando conversación…</p>
    ${loginForm()}
    <div data-community-content hidden>
      <div class="radar-reactions" data-like-group hidden>
        <button class="radar-action radar-action-secondary" type="button" aria-pressed="false">Me gusta</button>
        <span class="radar-small" data-like-count role="status"></span>
      </div>
      <form data-vote class="radar-rating">
        <fieldset><legend>Valora la nota</legend>
        <div class="radar-stars">${[1, 2, 3, 4, 5].map(n => `<label><input type="radio" name="rating" value="${n}" aria-label="${n} de 5 estrellas"><span aria-hidden="true">★</span></label>`).join("")}</div></fieldset>
        <button class="radar-action radar-action-secondary" type="submit">Guardar voto</button>
        <p class="radar-small" data-rating-result>Aún sin valoraciones.</p>
      </form>
      <section aria-label="Comentarios en la nota">
        <h3>Conversación</h3>
        <div data-entries></div>
        <form data-contribution hidden class="radar-comment-form">
          <p data-reply-label hidden></p>
          <button class="radar-text-button" type="button" data-cancel-reply hidden>Cancelar respuesta</button>
          <label>Alias público <input name="alias" required minlength="2" maxlength="30" autocomplete="nickname"></label>
          <label>Tu aporte <textarea name="mensaje" required minlength="5" maxlength="1200" rows="4" placeholder="Comparte un dato, una pregunta o la historia de tu foto."></textarea></label>
          <label>Foto de tu colección (opcional) <input name="foto" type="file" accept="image/jpeg,image/png,image/webp"></label>
          <label data-photo-consent class="radar-check" hidden><input name="permiso" type="checkbox"> Tengo permiso para publicar esta fotografía.</label>
          <button class="radar-action" type="submit">Enviar a revisión</button>
          <p class="radar-small">Tu alias, comentario y foto se hacen públicos después de la aprobación. Puedes pedir su retiro a contacto@boomart.pe.</p>
        </form>
      </section>
    </div>
  </section>`;
}

function article(post, posts) {
  const image = editorialImage(post.cover, "radar-article-cover", true, true);
  const gallery = post.gallery?.length ? `<section class="radar-folio radar-article-gallery" id="fotografias" aria-labelledby="titulo-fotos"><p class="radar-label">Mira de cerca</p><h2 id="titulo-fotos">La historia en imágenes</h2><p>Abre una fotografía para verla completa y recorrer la galería.</p><div class="radar-photo-grid">${post.gallery.map(photo => editorialImage(photo, "radar-gallery-photo", false, true)).join("\n")}</div></section>` : "";
  const related = posts.filter(candidate => candidate.slug !== post.slug).sort((a, b) => Number(b.category === post.category) - Number(a.category === post.category)).slice(0, 3);
  const media = post.mediaLinks?.length ? `<section class="radar-sources" aria-label="Material visual oficial">
    <h2>Material visual oficial</h2>
    <ul>${post.mediaLinks.map(source => `<li>${escape(source.label)}</li>`).join("")}</ul>
  </section>` : "";
  const facts = post.release || post.peru ? `<dl class="radar-facts">
      ${post.release ? `<div><dt>Lanzamiento anunciado</dt><dd>${monthText(post.release)} · ${escape(post.market)}</dd></div>` : ""}
      ${post.peru ? `<div><dt>En Perú</dt><dd>${escape(post.peru)}</dd></div>` : ""}
    </dl>` : "";
  return siteFrame({
    title: post.title, description: post.description, url: route(post), cover: post.cover, modules: ["radar-comunidad", "radar-fotos"],
    schema: {
      "@type": "Article", headline: post.title, description: post.description,
      image: [post.cover, ...(post.gallery || [])].map(imageUrl),
      datePublished: post.date, inLanguage: "es-PE", author: publisher, publisher,
      ...(post.updatedDate ? { dateModified: post.updatedDate } : {}),
      mainEntityOfPage: { "@type": "WebPage", "@id": SITE + route(post) }, about: "Saint Seiya",
      citation: post.sources.map(source => source.label),
    },
    content: `<main class="radar" id="contenido">
      <div class="radar-wrap radar-reading">
        <a class="radar-back" href="/radar/">← Volver al Radar</a>
        <article>
          <header class="radar-article-header">
            <p class="radar-label">${SECTIONS[post.category]} · ${escape(post.type)}</p>
            <h1>${escape(post.title)}</h1>
            <p class="radar-lead">${escape(post.description)}</p>
            <nav class="radar-article-jumps" aria-label="Explorar la nota"><span>${readingTime(post)} min de lectura</span>${post.gallery?.length ? `<a href="#fotografias">Ver las ${photoCount(post)} imágenes ↓</a>` : ""}<a href="#comunidad">Conversar con otros fans ↓</a></nav>
            <p class="radar-byline">Redacción BoomArt · <time datetime="${post.date}">${dateText(post.date)}</time>${post.announcementDate ? ` · Fuente fechada el <time datetime="${post.announcementDate}">${dateText(post.announcementDate)}</time>` : ""}</p>
          </header>
          ${facts}
          ${post.notice ? `<aside class="radar-update"><strong>Estado actualizado:</strong> ${escape(post.notice)}</aside>` : ""}
          ${image}
          <div class="radar-prose">${post.paragraphs.map(paragraph => `<p>${escape(paragraph)}</p>`).join("\n          ")}</div>
          ${gallery}
          ${media}
          <section class="radar-sources" aria-labelledby="titulo-fuentes">
            <h2 id="titulo-fuentes">Fuentes</h2>
            <ul>${post.sources.map(source => `<li>${escape(source.label)}</li>`).join("")}</ul>
          </section>
          <nav class="radar-share" aria-label="Compartir la nota">
            <strong>Compartir</strong>
            <a href="https://wa.me/?text=${encodeURIComponent(post.title + " " + SITE + route(post) + "?utm_source=whatsapp&utm_medium=share&utm_campaign=radar")}" target="_blank" rel="noopener noreferrer">WhatsApp</a>
            <a href="https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(SITE + route(post) + "?utm_source=facebook&utm_medium=share&utm_campaign=radar")}" target="_blank" rel="noopener noreferrer">Facebook</a>
            <button class="radar-text-button" type="button" data-copy-link data-url="${SITE + route(post)}" hidden>Copiar enlace</button><span data-copy-status role="status"></span>
          </nav>
        </article>
        ${community(post)}
        <section class="radar-folio" aria-labelledby="titulo-relacionadas"><p class="radar-label">Sigue explorando</p><h2 id="titulo-relacionadas">Más Cosmos para tu vitrina</h2><div class="radar-cards">${related.map(postCard).join("\n")}</div></section>
        ${photoDialog()}
      </div>
    </main>`,
  });
}

function photoDialog() {
  return `<dialog class="radar-photo-dialog radar-editorial-dialog" aria-label="Galería de fotografías"><div class="radar-photo-toolbar"><span data-photo-position aria-live="polite"></span><button type="button" data-photo-close aria-label="Cerrar fotografía">Cerrar ×</button></div><img alt=""><p data-photo-caption></p><div class="radar-photo-controls"><button type="button" data-photo-prev aria-label="Fotografía anterior">← Anterior</button><button type="button" data-photo-next aria-label="Fotografía siguiente">Siguiente →</button></div></dialog>`;
}

function moderationPage() {
  return siteFrame({
    title: "Moderación del Radar", description: "Bandeja de moderación de Radar Saint Seiya Perú.",
    url: "/radar/moderacion/", privatePage: true, modules: ["radar-moderar"],
    content: `<main class="radar" id="contenido" data-radar-moderation>
      <div class="radar-wrap radar-reading">
        <a class="radar-back" href="/radar/">← Volver al Radar</a>
        <h1>Moderación del Radar</h1>
        <p data-preview class="radar-preview" hidden>Vista de prueba. Solo aparecen participaciones de este navegador.</p>
        <p data-session class="radar-session" hidden><button class="radar-text-button" type="button" data-sign-out>Cerrar sesión</button></p>
        <p data-status class="radar-feedback" role="status">Comprobando acceso…</p>
        ${loginForm()}
        <section data-queue hidden aria-label="Bandeja de moderación"></section>
      </div>
    </main>`,
  });
}

function rss(posts) {
  const items = posts.map(post => {
    const url = SITE + route(post);
    const date = new Date(`${post.date}T12:00:00-05:00`).toUTCString();
    return `    <item><title>${escape(post.title)}</title><link>${url}</link><guid>${url}</guid><description>${escape(post.description)}</description><pubDate>${date}</pubDate><category>${escape(SECTIONS[post.category])}</category></item>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Radar Saint Seiya Perú</title>
    <link>${SITE}/radar/</link>
    <description>Novedades de Saint Seiya para coleccionistas de Perú.</description>
    <language>es-pe</language>
    <atom:link href="${SITE}/radar/feed.xml" rel="self" type="application/rss+xml"/>
${items.join("\n")}
  </channel>
</rss>
`;
}

export async function renderRadar(root, posts) {
  const figures = await readRadarFigures(root);
  const pages = new Map([
    ["radar/index.html", homepage(posts)],
    [`${FIGURE_GALLERY.slice(1)}index.html`, figureGallery(figures, posts)],
    ["radar/moderacion/index.html", moderationPage()],
    ["radar/feed.xml", rss(posts)],
    ...posts.map(post => [`radar/${post.slug}/index.html`, article(post, posts)]),
  ]);
  await Promise.all([...pages].map(async ([relative, body]) => {
    const file = path.join(root, relative);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, body.replace(/^[ \t]+$/gm, ""), "utf8");
  }));
}
