/*
 * Cupón de campaña (Marketing BoomArt, pedido de Adrián, 22/12/2026).
 * El cliente abre su enlace personal (…/?cupon=CUP-XXXXXXXX): se consulta en el servidor, se guarda en este
 * navegador y se avisa en una franja. El descuento real lo aplica el servidor al comprar (src/ruleta.js lo
 * reclama con el registro). Un solo uso; no vale para polos. Lo carga src/track.js solo cuando hace falta.
 */
(function () {
  "use strict";
  const KEY = "boomart_campana_v1";
  const cfg = { url: "https://sasqusmvysbvqiggdmuj.supabase.co", key: "sb_publishable_ie_uGbcbwp7JE3Ss04ZDhw_G-tzKLU2" };
  const leer = () => { try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch (err) { return null; } };
  const borrar = () => { try { localStorage.removeItem(KEY); } catch (err) {} };
  const refrescar = () => { try { if (window.BoomartCart) window.BoomartCart.refresh(); } catch (err) {} };
  let franja = null, reloj = null;

  function falta(iso) {
    const min = Math.max(0, Math.floor((Date.parse(iso) - Date.now()) / 60000));
    const h = Math.floor(min / 60);
    return h >= 48 ? `${Math.floor(h / 24)} días` : h >= 1 ? `${h} h ${min % 60} min` : `${min} min`;
  }

  function mostrar(texto, detalle, bien) {
    if (!document.body) return document.addEventListener("DOMContentLoaded", () => mostrar(texto, detalle, bien));
    if (!franja) {
      const css = document.createElement("style");
      css.textContent = ".cupon-franja{position:relative;z-index:5;display:flex;gap:4px 14px;justify-content:center;align-items:center;flex-wrap:wrap;padding:10px 52px 10px 16px;background:#e1132f;color:#fff;font:600 15px/1.35 Inter,system-ui,sans-serif;text-align:center}.cupon-franja.fin{background:#2e2b28}.cupon-franja strong{font-size:17px}.cupon-franja span{font-weight:500}.cupon-franja button{position:absolute;right:4px;top:50%;transform:translateY(-50%);width:44px;height:44px;border:0;background:none;color:inherit;font-size:22px;cursor:pointer}";
      document.head.appendChild(css);
      franja = document.createElement("aside");
      franja.className = "cupon-franja";
      franja.setAttribute("role", "status");
      franja.innerHTML = '<strong></strong><span></span><button type="button" aria-label="Cerrar aviso">×</button>';
      franja.querySelector("button").addEventListener("click", () => { clearInterval(reloj); franja.hidden = true; franja.style.display = "none"; });
      document.body.prepend(franja);
    }
    franja.classList.toggle("fin", !bien);
    franja.querySelector("strong").textContent = texto;
    franja.querySelector("span").textContent = detalle;
  }

  function activo(c) {
    const pintar = () => {
      if (Date.parse(c.vence_en) <= Date.now()) { clearInterval(reloj); borrar(); refrescar(); mostrar("Tu cupón venció", "Puedes seguir comprando normalmente.", false); return; }
      mostrar(`Tienes ${c.porcentaje} % de descuento`, `Se aplica solo al comprar · te quedan ${falta(c.vence_en)}`, true);
    };
    pintar();
    clearInterval(reloj);
    reloj = setInterval(pintar, 30000);
  }

  const params = new URLSearchParams(location.search);
  const codigo = (params.get("cupon") || "").toUpperCase();
  if (codigo) {
    params.delete("cupon");
    const q = params.toString();
    try { history.replaceState(history.state, "", location.pathname + (q ? "?" + q : "") + location.hash); } catch (err) {}
  }
  const previo = leer();
  if (previo) activo(previo);
  if (/^CUP-[A-HJ-NP-Z2-9]{8}$/.test(codigo)) {
    fetch(`${cfg.url}/rest/v1/rpc/campana_cupon_ver`, { method: "POST", headers: { apikey: cfg.key, "Content-Type": "application/json" }, body: JSON.stringify({ p_codigo: codigo }) })
      .then((r) => r.json()).then((r) => {
        if (r && r.ok && r.estado === "activo") {
          if (previo && previo.codigo !== codigo && previo.porcentaje > r.porcentaje) return; // conserva el mejor
          const c = { codigo, porcentaje: r.porcentaje, vence_en: r.vence_en };
          try { localStorage.setItem(KEY, JSON.stringify(c)); } catch (err) {}
          activo(c);
          refrescar();
          document.dispatchEvent(new CustomEvent("boomart:campana-nueva"));
        } else if (r && r.estado === "vencido") mostrar("Este cupón ya venció", "Escríbenos por WhatsApp y te ayudamos.", false);
        else if (r && r.estado === "reclamado") { if (!previo) mostrar("Este cupón ya está en uso", "Si es tuyo, aparecerá en tu total al finalizar la compra.", false); }
        else if (r && !previo) mostrar("Este cupón no está disponible", "Puedes seguir comprando normalmente.", false);
      }).catch(() => {});
  }
  document.addEventListener("boomart:campana", (e) => {
    clearInterval(reloj);
    if (e.detail && e.detail.ok) mostrar("Tu descuento ya está aplicado", "Lo verás en el total de tu compra.", true);
    else if (franja && e.detail && e.detail.error !== "ya_reclamado") mostrar("Este cupón ya no está disponible", "Puedes seguir comprando normalmente.", false);
  });
})();
