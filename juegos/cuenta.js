/* Carnet de ajedrecista: registro opcional con Google y avance guardado en la nube (Supabase). Necesita nivel.js.
   Sin registro no hace nada: el avance queda solo en el navegador. */
(function () {
  "use strict";
  const BASE = "https://sasqusmvysbvqiggdmuj.supabase.co", LLAVE = "sb_publishable_ie_uGbcbwp7JE3Ss04ZDhw_G-tzKLU2";   // llave pública: el acceso lo controlan las reglas de la base
  const CLIENTE_GOOGLE = "906041264867-3u6f0lcmdgc1e8ousln94pl6bq4pqnb7.apps.googleusercontent.com";   // «ID de cliente» de Google (es público). Vacío = no se ofrece el registro.
  const SESION = "bm_cuenta", DUENO = "bm_cuenta_dueno";
  const lee = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (_) { return null; } };
  const pon = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };
  const sesion = () => lee(SESION);
  let enviado = "", ocupada = null, avisa = () => {};

  async function pide(ruta, op, token) {
    const r = await fetch(BASE + ruta, Object.assign({}, op, { headers: Object.assign({ apikey: LLAVE, "Content-Type": "application/json" }, token ? { Authorization: "Bearer " + token } : {}, (op || {}).headers) }));
    const t = await r.text();
    if (!r.ok) throw Object.assign(new Error("cuenta " + r.status), { estado: r.status });
    return t ? JSON.parse(t) : null;
  }
  function abre(d, antes) {
    const u = d.user || {}, m = u.user_metadata || {};
    const s = { acceso: d.access_token, renueva: d.refresh_token, vence: Date.now() + (d.expires_in || 3600) * 1000, id: u.id || (antes || {}).id, correo: u.email || (antes || {}).correo, nombre: m.name || m.full_name || (antes || {}).nombre || "" };
    pon(SESION, s);
    return s;
  }
  async function token() {
    let s = sesion();
    if (!s) return null;
    if (s.vence > Date.now() + 60000) return s.acceso;
    try { s = abre(await pide("/auth/v1/token?grant_type=refresh_token", { method: "POST", body: JSON.stringify({ refresh_token: s.renueva }) }), s); }
    catch (e) { if (e.estado === 400 || e.estado === 401 || e.estado === 403) pon(SESION, null); return null; }   // sin red se conserva la sesión
    return s.acceso;
  }

  // baja lo de la cuenta, lo junta con lo del aparato y sube el resultado. `extra` cambia el apodo o las novedades; `alCrear` solo vale si el carnet es nuevo
  async function sincroniza(extra, alCrear) {
    if (ocupada) { await ocupada; if (!extra && !alCrear) return estado.fila; }
    return (ocupada = (async () => {
      const t = await token(), s = sesion();
      if (!t || !s) return null;
      const fila = ((await pide("/rest/v1/juego_perfiles?select=apodo,datos,novedades&id=eq." + s.id, {}, t)) || [])[0] || null;
      const otro = lee(DUENO) && lee(DUENO) !== s.id;                       // otra persona usó este aparato: no se mezcla su avance
      const local = otro ? {} : Nivel.lee(), junto = Nivel.junta(local, fila && fila.datos);
      if (otro || JSON.stringify(junto) !== JSON.stringify(Nivel.lee())) Nivel.guarda(junto);
      pon(DUENO, s.id);
      const nueva = Object.assign({ id: s.id, apodo: (s.nombre || "").split(" ")[0].slice(0, 30), novedades: false }, alCrear, fila, extra, { datos: junto });
      if (!fila || extra || JSON.stringify(Nivel.junta(fila.datos, {})) !== JSON.stringify(junto))
        await pide("/rest/v1/juego_perfiles?on_conflict=id", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(Object.assign({}, nueva, { id: s.id })) }, t);
      enviado = JSON.stringify(Nivel.lee()); estado.fila = nueva; avisa(nueva);
      return nueva;
    })().finally(() => { ocupada = null; }));
  }
  const estado = { fila: null };

  async function entra(idToken, nonce, eleccion) {
    abre(await pide("/auth/v1/token?grant_type=id_token", { method: "POST", body: JSON.stringify({ provider: "google", id_token: idToken, nonce }) }));
    return sincroniza((eleccion || {}).extra, (eleccion || {}).alCrear);
  }
  async function sale() {
    try { await sincroniza(); const t = await token(); if (t) await pide("/auth/v1/logout?scope=local", { method: "POST" }, t); } catch (_) {}
    pon(SESION, null); estado.fila = null;
  }
  async function borra() {
    const t = await token(), s = sesion();
    if (!t || !s) throw new Error("sin sesión");
    await pide("/rest/v1/juego_perfiles?id=eq." + s.id, { method: "DELETE" }, t);
    try { await pide("/auth/v1/logout?scope=local", { method: "POST" }, t); } catch (_) {}
    pon(SESION, null); pon(DUENO, null); estado.fila = null;
  }

  // botón oficial de Google, sin salir de boomart.pe
  async function boton(donde, alEntrar, alFallar, elige) {
    await new Promise((ok, mal) => {
      if (window.google && google.accounts) return ok();
      const s = document.createElement("script"); s.src = "https://accounts.google.com/gsi/client"; s.async = true; s.onload = ok; s.onerror = mal; document.head.appendChild(s);
    });
    const nonce = Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, "0")).join("");
    const huella = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(nonce))), (b) => b.toString(16).padStart(2, "0")).join("");
    google.accounts.id.initialize({ client_id: CLIENTE_GOOGLE, nonce: huella, callback: (r) => entra(r.credential, nonce, elige && elige()).then(alEntrar, alFallar) });
    google.accounts.id.renderButton(donde, { theme: "filled_blue", size: "large", shape: "pill", text: "continue_with", locale: "es", width: Math.min(320, donde.clientWidth || 320) });
  }

  window.Cuenta = { sesion, sincroniza, sale, borra, boton, activa: !!CLIENTE_GOOGLE, alCambiar: (f) => { avisa = f; } };

  // con sesión abierta: al entrar y cada vez que cambia el avance
  const revisa = () => { if (sesion() && JSON.stringify(Nivel.lee()) !== enviado) sincroniza().catch(() => {}); };
  if (sesion()) sincroniza().catch(() => {});
  setInterval(() => { if (sesion() && enviado) revisa(); }, 6000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden" && enviado) revisa(); });
})();
