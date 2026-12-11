// Precios del servidor para el pago en línea con Culqi (11/12/2026).
//
// El navegador solo manda producto + variante + cantidad; el precio sale SIEMPRE de aquí, con el
// catálogo publicado (data/products.json y polos/data/polos.json de boomart.pe), que es la misma
// fuente que usa el carrito. La lógica copia resolveVariant() y getTotals() de src/cart.js;
// scripts/test-culqi-precios.mjs comprueba que ambos den el mismo precio en todo el catálogo.
// Si cambias una regla de precio en src/cart.js, cámbiala también aquí (la prueba lo detecta).
//
// Módulo ESM sin dependencias: lo importan las Edge Functions (Deno) y las pruebas (Node).
// Pago con Culqi: sin ruleta (decisión de Adrián, 11/12/2026); polos con su promoción por packs.

const SIZE_LABELS = { adulto: "Tamaño adulto", nino: "Tamaño niño" };
const CHILD_PRICE_FACTOR = 0.9;
const SIGN_LABELS = { aries: "Aries", tauro: "Tauro", geminis: "Géminis", cancer: "Cáncer", leo: "Leo", virgo: "Virgo", libra: "Libra", escorpio: "Escorpio", sagitario: "Sagitario", capricornio: "Capricornio", acuario: "Acuario", piscis: "Piscis" };
const TEMPLE_LABELS = { combo: "Combo (templo + Pandora Box + pedestal)", temple: "Templo solo", pandora: "Pandora Box + pedestal", pedestal: "Pedestal solo", "pandora-sola": "Pandora Box sola" };
const SKINS_ID = "skins-zelda-nintendo-switch-2";
// Precio unitario de un polo usado por la promoción por packs (igual que src/cart.js).
const POLO_PACK_UNIT = 50;

export const MAX_LINEAS = 60;
export const MAX_CANTIDAD = 99;

/** Convierte polos/data/polos.json al mismo formato que arma polos/polos.js para el carrito. */
export function catalogoPolos(data) {
  const medidas = data?.medidas || {};
  const productos = (data?.productos || []).map((p) => ({
    id: p.id, name: p.nombre, regularPrice: p.precio, category: p.tema, tallas: p.tallas,
    cortes: Object.fromEntries(Object.entries(medidas).map(([cut, sizes]) => [cut, (p.tallas || []).filter((s) => sizes[s])])),
  }));
  return { productos, promocion: data?.promocion || null };
}

/** Misma regla que resolveVariant() de src/cart.js. Devuelve null si la variante no existe. */
export function resolverVariante(product, variantKey) {
  if (!product) return null;
  if (product.tallas) {
    const [cut, size, extra] = String(variantKey || "").split(":");
    const label = { mujer: "Mujer", hombre: "Hombre" }[cut];
    const unitPrice = Number(product.regularPrice);
    if (product.tallas.includes(variantKey)) {
      return { variantKey, variantLabel: `Talla ${variantKey} · Corte pendiente`, unitPrice, needsCut: true };
    }
    if (!label || extra !== undefined || !product.cortes?.[cut]?.includes(size)) return null;
    return { variantKey, variantLabel: `${label} · Talla ${size}`, unitPrice };
  }
  if (product.modelOptions?.length) {
    const parts = String(variantKey || "").split(":");
    const legacySize = SIZE_LABELS[parts[0]] ? parts[0] : null;
    const model = legacySize || !variantKey ? product.modelOptions[0]
      : product.modelOptions.find((option) => option.id === parts[0]);
    if (!model) return null;
    if (!product.sizeOptions) {
      return { variantKey: model.id, variantLabel: model.name, unitPrice: Number(model.regularPrice) || 0, addon: Boolean(model.addon) };
    }
    const size = legacySize || (SIZE_LABELS[parts[1]] ? parts[1] : "adulto");
    const base = Number(model.regularPrice) || 0;
    return {
      variantKey: `${model.id}:${size}`,
      variantLabel: `${model.name} · ${SIZE_LABELS[size]}`,
      unitPrice: size === "nino" ? Math.round(base * CHILD_PRICE_FACTOR) : base,
      addon: Boolean(model.addon),
    };
  }
  if (product.signPicker) {
    const sp = product.signPicker;
    if (variantKey && SIGN_LABELS[variantKey]) {
      return { variantKey, variantLabel: SIGN_LABELS[variantKey], unitPrice: Number(sp.unitPrice) || 0 };
    }
    return { variantKey: "set12", variantLabel: "Set completo (12 signos)", unitPrice: Number(sp.setPrice) || 0 };
  }
  if (product.sizeOptions) {
    const key = SIZE_LABELS[variantKey] ? variantKey : "adulto";
    return {
      variantKey: key,
      variantLabel: SIZE_LABELS[key],
      unitPrice: key === "nino" ? Math.round((Number(product.regularPrice) || 0) * CHILD_PRICE_FACTOR) : Number(product.regularPrice) || 0,
    };
  }
  if (product.templePricing) {
    const key = variantKey && product.templePricing[variantKey] != null ? variantKey : null;
    if (!key) return null;
    return { variantKey: key, variantLabel: TEMPLE_LABELS[key], unitPrice: Number(product.templePricing[key]) };
  }
  return { variantKey: null, variantLabel: null, unitPrice: Number(product.regularPrice) || 0 };
}

const centimos = (soles) => Math.round(Number(soles || 0) * 100);

/**
 * Calcula el pedido con precios del servidor.
 * @param {{productos: any[], promocion?: {cantidad:number, precio:number}|null}} catalogo
 * @param {"principal"|"polos"} tienda
 * @param {{id:string, variante?:string|null, cantidad:number}[]} lineas  lo que manda el navegador
 * @returns {{ok:true, items:any[], subtotal_centimos:number, descuento_centimos:number, total_centimos:number, descuento_tipo:string}
 *          | {ok:false, error:string, detalle?:string}}
 */
export function calcularPedido(catalogo, tienda, lineas) {
  if (tienda !== "principal" && tienda !== "polos") return { ok: false, error: "tienda" };
  if (!Array.isArray(lineas) || lineas.length < 1 || lineas.length > MAX_LINEAS) return { ok: false, error: "items" };
  const porId = new Map((catalogo?.productos || []).map((p) => [p.id, p]));
  const juntas = new Map();
  for (const linea of lineas) {
    const id = typeof linea?.id === "string" ? linea.id : "";
    const variante = linea?.variante == null || linea.variante === "" ? null : String(linea.variante);
    const cantidad = Number(linea?.cantidad);
    if (!id || id.length > 120 || (variante && variante.length > 120)) return { ok: false, error: "items" };
    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > MAX_CANTIDAD) return { ok: false, error: "cantidad", detalle: id };
    const product = porId.get(id);
    if (!product) return { ok: false, error: "producto", detalle: id };
    const v = resolverVariante(product, variante);
    if (!v) return { ok: false, error: "variante", detalle: `${id}:${variante}` };
    if (!(v.unitPrice > 0)) return { ok: false, error: "precio", detalle: id };
    const clave = `${id}::${v.variantKey || "-"}`;
    const previa = juntas.get(clave);
    if (previa) previa.cantidad += cantidad;
    else juntas.set(clave, { product, v, cantidad });
  }
  // Las skins adicionales de S/20 son parte de un pack: sin una base no se venden sueltas.
  const lista = [...juntas.values()];
  const conBaseSkins = lista.some((l) => l.product.id === SKINS_ID && !l.v.addon);
  if (lista.some((l) => l.product.id === SKINS_ID && l.v.addon) && !conBaseSkins) {
    return { ok: false, error: "variante", detalle: SKINS_ID };
  }

  let subtotal = 0;
  let unidades = 0;
  const items = lista.map(({ product, v, cantidad }) => {
    const unit = centimos(v.unitPrice);
    subtotal += unit * cantidad;
    unidades += cantidad;
    return {
      id: product.id,
      nombre: product.name,
      variante: v.variantLabel || "",
      variante_clave: v.variantKey || "",
      cantidad,
      precio: unit / 100,
      subtotal: (unit * cantidad) / 100,
    };
  });
  let descuento = 0;
  let descuento_tipo = "";
  const promo = catalogo?.promocion;
  if (tienda === "polos" && promo && Number(promo.cantidad) > 0) {
    descuento = Math.floor(unidades / promo.cantidad) * Math.max(0, centimos(POLO_PACK_UNIT * promo.cantidad - promo.precio));
    if (descuento > 0) descuento_tipo = "pack_polos";
  }
  const total = subtotal - descuento;
  if (total < 100 || total > 10_000_000) return { ok: false, error: "monto" };
  return { ok: true, items, subtotal_centimos: subtotal, descuento_centimos: descuento, total_centimos: total, descuento_tipo };
}
