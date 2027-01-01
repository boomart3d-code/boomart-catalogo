// Entrada de Ceniza en boomart.pe: descarga el juego solo cuando la persona entra, mide y cierra la demo.
(() => {
  "use strict";
  const W = window.CENIZA, $ = (q) => document.querySelector(q);
  const bt = (n, d) => { try { window.BoomartTrack && window.BoomartTrack.event(n, d); } catch (e) { /* sin medición */ } };
  const ga = (n, d) => { try { window.gtag("event", n, d); } catch (e) { /* sin medición */ } };
  const ENLACE = "https://boomart.pe/juegos/ceniza/?src=reto";
  const nombre = (p) => window.DATOS.clases[p.clase].nombre;
  const abre = (u) => { const v = window.open(u, "_blank", "noopener"); return v; };

  W.inicio = (p) => { ga("ceniza_inicio", { clase: p.clase, nivel: p.nivel }); bt("juego_inicio", { o: "ceniza", d: { modo: p.clase } }); };
  W.fin = (p) => { ga("ceniza_fin", { clase: p.clase, nivel: p.nivel }); bt("juego_fin", { o: "ceniza", d: { r: "demo", modo: p.clase } }); };
  W.comparte = async (p) => {
    const texto = `Terminé la demo de Ceniza con ${nombre(p)}, nivel ${p.nivel}. ¿Hasta dónde llegas tú?`;
    bt("compartir", { o: "ceniza" });
    if (navigator.share) { try { await navigator.share({ title: "Ceniza", text: texto, url: ENLACE }); return; } catch (e) { if (e && e.name === "AbortError") return; } }
    abre("https://wa.me/?text=" + encodeURIComponent(texto + " " + ENLACE));
  };
  W.opina = (p) => abre("https://wa.me/51925666542?text=" + encodeURIComponent(`Hola, BoomArt. Jugué la demo de Ceniza con ${nombre(p)}, nivel ${p.nivel}. Lo que me pareció: `));

  // --- Descarga con avance real ---
  const total = W.archivos.reduce((s, a) => s + a[1], 0), hechos = new Map(); let bajado = 0;
  const pinta = (t) => { const k = Math.min(1, bajado / total), b = $("#avance div"); $("#avance i").style.transform = `scaleX(${k})`; b.setAttribute("aria-valuenow", Math.round(k * 100)); $("#avance p").textContent = t || `Cavando… ${Math.floor(k * 100)} %`; };
  async function baja([ruta, peso, v]) {
    if (hechos.has(ruta)) return;
    for (let intento = 0; ; intento++) {
      let n = 0;
      try {
        const r = await fetch(`${ruta}?v=${v}`); if (!r.ok) throw Error(r.status);
        const L = [];
        if (r.body && r.body.getReader) { const R = r.body.getReader(); for (;;) { const { done, value } = await R.read(); if (done) break; L.push(value); n += value.length; bajado += value.length; pinta(); } }
        else { const b = await r.arrayBuffer(); L.push(b); n = b.byteLength; bajado += n; pinta(); }
        if (n !== peso) throw Error("incompleto");
        hechos.set(ruta, URL.createObjectURL(new Blob(L, { type: "text/javascript" }))); return;
      } catch (e) { bajado -= n; if (intento >= 2) throw e; await new Promise((s) => setTimeout(s, 700 * (intento + 1))); }
    }
  }
  const corre = (url) => new Promise((si, no) => { const s = document.createElement("script"); s.src = url; s.onload = si; s.onerror = no; document.body.append(s); });
  let yendo = false;
  async function entrar() {
    if (yendo) return; yendo = true; $("#entrar").hidden = true; $("#avance").hidden = false; pinta();
    import("https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js").catch(() => {});
    try {
      const cola = [...W.archivos].sort((a, b) => b[1] - a[1]);
      await Promise.all(Array.from({ length: 4 }, async () => { while (cola.length) await baja(cola.shift()); }));
    } catch (e) { yendo = false; $("#avance").hidden = true; const b = $("#entrar"); b.hidden = false; b.textContent = "Se cortó la descarga: reintentar"; return; }
    pinta("Abriendo la tumba…"); await new Promise((s) => setTimeout(s, 60));
    $("#estiloJuego").media = "all"; $("#juego").hidden = false; $("#portada").remove(); scrollTo(0, 0);
    for (const [ruta] of W.archivos) { await corre(hechos.get(ruta)); URL.revokeObjectURL(hechos.get(ruta)); }
  }
  $("#entrar").addEventListener("click", entrar);
})();
