// PASAR PARTIDAS entre aparatos: un código (o un enlace) con las partidas de las tres clases.
// Lo que llega viene de afuera: se revisa campo por campo antes de guardarlo, porque los nombres se pintan en pantalla.
window.PASAR = (() => {
  "use strict";
  const WEB = "https://boomart.pe/juegos/ceniza/", D = window.DATOS, $ = (q) => document.querySelector(q);
  const lee = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const local = (c) => { const v = lee("ceniza1"); return lee("ceniza1-" + c) || (v && v.clase === c ? v : null); };
  const aTexto = (b) => { let s = ""; for (const x of b) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
  const aBytes = (t) => Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  async function corre(bytes, paso, tope) { const r = new Blob([bytes]).stream().pipeThrough(paso).getReader(), L = []; let n = 0; for (;;) { const { done, value } = await r.read(); if (done) break; n += value.length; if (n > tope) { r.cancel(); throw Error("grande"); } L.push(value); } const o = new Uint8Array(n); let i = 0; L.forEach((x) => { o.set(x, i); i += x.length; }); return o; }
  const mias = () => Object.keys(D.clases).map(local).filter(Boolean);
  async function empaca() { const b = new TextEncoder().encode(JSON.stringify(mias())); return window.CompressionStream ? "CENIZA1." + aTexto(await corre(b, new CompressionStream("gzip"), 2e6)) : "CENIZA0." + aTexto(b); }

  // --- Revisión de lo que llega ---
  const MAL = () => { throw Error("malo"); };
  function sano(v, hondo = 0) {
    if (v === null || typeof v === "boolean") return v;
    if (typeof v === "number") return Number.isFinite(v) && Math.abs(v) < 1e9 ? v : MAL();
    if (typeof v === "string") return v.length <= 200 && !/[<>&"`\\\u0000-\u001f]/.test(v) ? v : MAL();
    if (hondo > 5) MAL();
    if (Array.isArray(v)) return v.length <= 120 ? v.map((x) => sano(x, hondo + 1)) : MAL();
    if (typeof v !== "object") MAL();
    const k = Object.keys(v); if (k.length > 90) MAL();
    return Object.fromEntries(k.map((q) => (/^[a-zA-Z][a-zA-Z0-9]{0,23}$/.test(q) && !(q in Object.prototype) ? [q, sano(v[q], hondo + 1)] : MAL())));
  }
  const tiene = (o, k) => typeof k === "string" && Object.prototype.hasOwnProperty.call(o, k);
  const pieza = (i) => i && typeof i === "object" && tiene(D.ranuras, i.ranura) && tiene(D.bases, i.tipo) && Number.isInteger(i.nivel) && i.nivel >= 0 && D.bases[i.tipo][i.nivel] && ["comun", "magico", "raro", "unico"].includes(i.rareza) && typeof i.nombre === "string" && i.da && typeof i.da === "object" && Object.values(i.da).every((n) => typeof n === "number") ? i : MAL();
  function revisa(p) {
    p = sano(p); if (!p || !tiene(D.clases, p.clase) || !Number.isInteger(p.nivel) || p.nivel < 1 || p.nivel > 500) MAL();
    const o = window.__ceniza.nueva(p.clase);
    for (const k in o) if (k in p && (o[k] === null || (typeof o[k] === typeof p[k] && Array.isArray(o[k]) === Array.isArray(p[k]) && p[k] !== null))) o[k] = p[k];
    if (p.version !== undefined) o.version = p.version === 2 ? 2 : MAL();
    for (const k in o.mas) if (typeof o.mas[k] !== "number") MAL();
    if (![null, "liberar", "beber"].includes(o.trato) || ![null, "romper", "acostarse"].includes(o.molde) || ![0, 1, 2, 3].includes(o.hoguera)) MAL();
    for (const k in o.eq) { if (!tiene(D.ranuras, k)) MAL(); if (!o.eq[k]) delete o.eq[k]; else pieza(o.eq[k]); }
    o.mochila.forEach(pieza); if (!o.camp.every((n) => typeof n === "string")) MAL();
    return o;
  }
  async function desempaca(t) {
    t = String(t).trim(); const m = /(CENIZA[01])\.([A-Za-z0-9_-]{20,60000})/.exec(t); if (!m) MAL();
    let b = aBytes(m[2]); if (m[1] === "CENIZA1") b = await corre(b, new DecompressionStream("gzip"), 6e5);
    const L = JSON.parse(new TextDecoder().decode(b)); if (!Array.isArray(L) || !L.length || L.length > 3) MAL();
    const r = L.map(revisa); if (new Set(r.map((p) => p.clase)).size !== r.length) MAL(); return r;
  }

  // --- Pantalla ---
  async function abre(alCerrar, traido) {
    const fin = $("#fin"), hay = mias(), cod = hay.length ? await empaca() : "", enWeb = location.hostname === "boomart.pe";
    fin.innerHTML = `<div class="pasar"><h2>Pasar mi partida</h2>
      ${hay.length ? `<h3>Llevarla a otro aparato</h3><p>${hay.map((p) => `${D.clases[p.clase].nombre}, nivel ${+p.nivel}`).join(". ")}</p><div class="fila">${enWeb ? "" : `<a class="grande" id="pLleva" target="_blank" rel="noopener" href="${WEB}#partida=${cod}">Llevar a boomart.pe</a>`}<button class="boton" id="pCopia">Copiar enlace</button></div><textarea id="pCod" readonly rows="2" aria-label="Enlace con tu partida">${WEB}#partida=${cod}</textarea>` : ""}
      <h3>Traerla aquí</h3><p>Pega el enlace o el código que copiaste.</p><textarea id="pTrae" rows="2" aria-label="Pega aquí tu enlace o código"></textarea><div id="pLista"></div>
      <div class="fila"><button class="grande" id="pRevisa">Revisar</button><button class="boton" id="pSale">Volver</button></div></div>`;
    fin.hidden = false; fin.scrollTop = 0; const lista = $("#pLista");
    $("#pSale").onclick = () => { fin.hidden = true; alCerrar(); };
    if (hay.length) $("#pCopia").onclick = async () => { const c = $("#pCod"); let ok = false; try { await navigator.clipboard.writeText(c.value); ok = true; } catch (e) { c.focus(); c.select(); try { ok = document.execCommand("copy"); } catch (x) {} } $("#pCopia").textContent = ok ? "Copiado" : "Mantén pulsado el texto y copia"; };
    const mira = async () => {
      lista.textContent = ""; let L; try { L = await desempaca($("#pTrae").value); } catch (e) { lista.innerHTML = "<p class='mal'>Ese código no es válido o está incompleto. Cópialo otra vez entero.</p>"; return; }
      L.forEach((p) => { const a = local(p.clase), b = document.createElement("button"); b.className = "boton trae"; b.textContent = `Traer ${D.clases[p.clase].nombre}, nivel ${p.nivel}` + (a ? `. Reemplaza tu nivel ${a.nivel} de aquí` : ""); b.onclick = () => { try { localStorage.setItem("ceniza1-" + p.clase, JSON.stringify(p)); localStorage.setItem("ceniza1-ultima", JSON.stringify(p.clase)); b.textContent = `${D.clases[p.clase].nombre}, nivel ${p.nivel}: lista para continuar`; b.disabled = true; } catch (e) { b.textContent = "Este navegador no deja guardar partidas"; } }; lista.append(b); });
    };
    $("#pRevisa").onclick = mira; if (traido) { $("#pTrae").value = traido; await mira(); lista.scrollIntoView({ block: "center" }); }
  }
  return { abre, empaca, desempaca };
})();
