/* Ajedrez online con un amigo: la sala por enlace, el reloj de cada uno, el chat y los emojis.
   El tablero lo pone ajedrez.js; quien manda es el servidor: guarda las jugadas, el reloj y el resultado (supabase/migrations/202612310001_ajedrez_online.sql).
   En estas partidas no hay pista ni deshacer. */
(function () {
  "use strict";
  const BASE = "https://sasqusmvysbvqiggdmuj.supabase.co", LLAVE = "sb_publishable_ie_uGbcbwp7JE3Ss04ZDhw_G-tzKLU2";   // llave pública: el acceso lo controlan las reglas de la base
  const CLAVE_SALA = "bm_ajedrez_sala", CLAVE_NOMBRE = "bm_ajedrez_nombre", CLAVE_APARATO = "bm_ajedrez_aparato", CLAVE_MIN = "bm_ajedrez_minutos", CLAVE_PUNTOS = "bm_ajedrez_marcador";
  const $ = (id) => document.getElementById(id);
  const lee = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (_) { return null; } };
  const pon = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
  const azar = (bytes) => Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, "0")).join("");
  const otro = (l) => (l === "w" ? "b" : "w");
  const ATAJOS = [3, 5, 10, 15, 30, 60], FRASES = ["¡Buena jugada!", "¡Uy, no vi eso!", "Piénsalo bien…", "¡Qué partidón!"];
  const ERROR = {
    llenas: ["Las salas están llenas", "Hoy ya se jugaron todas las partidas online. Mañana hay más; mientras tanto, Ron te espera."],
    cerrado: ["Vuelve en un rato", "Las partidas online están en pausa. Mientras tanto, Ron te espera."],
    tope: ["Ya jugaste bastante por hoy", "Puedes crear 5 partidas online al día. Mañana puedes crear más; Ron siempre está disponible."],
    no_existe: ["Esta sala ya no está", "El enlace venció o la sala se canceló. Crea una nueva y mándale el enlace a tu amigo."],
    ocupada: ["Esta sala ya está completa", "Ya hay dos personas jugando aquí. Crea tu propia sala para jugar con un amigo."],
    red: ["No hay conexión", "Revisa tu internet y vuelve a intentarlo."],
  };

  window.Online = { inicia(M) {
    let sala = null, e = null, base = 0, ultimo = 0, sinLeer = 0, hoja = "", mudo = false, historia = [];
    let ws = null, latido = 0, vivo = false, turnoRed = 0, ocupada = null, pendiente = false, terminada = 0, envio = null, minutos = lee(CLAVE_MIN) || 10, avisado = 0, tarde = 0, despues = 0, llegando = false, sinRed = 0, ron = null, listos = false;
    const nombre = () => lee(CLAVE_NOMBRE) || "";
    const yo = () => (e ? e.yo : 1), miLado = () => (e && e.blancas === e.yo ? "w" : "b");
    const datosDe = (n) => { const j = e.jugadores[n - 1]; return { casa: j.casa, nombre: j.nombre || M.CASAS[j.casa].n, enlinea: j.enlinea }; };
    const rival = () => datosDe(3 - yo());

    // ---------- red ----------
    async function pide(ruta, d) {
      const c = new AbortController(), t = setTimeout(() => c.abort(), 12000);
      try {
        const r = await fetch(BASE + ruta, { method: "POST", headers: { apikey: LLAVE, "Content-Type": "application/json" }, body: JSON.stringify(d), signal: c.signal });
        if (!r.ok && r.status !== 403) throw new Error("red " + r.status);
        return await r.json();
      } finally { clearTimeout(t); }
    }
    const rpc = (n, d) => pide("/rest/v1/rpc/ajedrez_" + n, d);
    const mia = (d) => Object.assign({ p_codigo: sala.codigo, p_llave: sala.llave }, d);
    const accion = async (a) => { try { const r = await rpc("accion", mia({ p_accion: a })); if (r.ok) await recibe(r); return r; } catch (_) { M.avisa("Sin conexión"); return { ok: false, error: "red" }; } };

    // el aviso en vivo solo dice «hay algo nuevo»; los datos se piden siempre con la llave. Si se corta, se pregunta cada pocos segundos
    function escucha() {
      corta();
      const tema = "realtime:ajedrez:" + sala.codigo; let s;
      try { s = ws = new WebSocket(BASE.replace("https", "wss") + "/realtime/v1/websocket?apikey=" + LLAVE + "&vsn=1.0.0"); } catch (_) { return; }
      let ref = 0;
      const di = (t, ev, p) => { if (s.readyState === 1) s.send(JSON.stringify({ topic: t, event: ev, payload: p || {}, ref: String(++ref) })); };
      s.onopen = () => { di(tema, "phx_join", { config: { broadcast: { ack: false, self: false }, presence: { key: "" }, private: false } }); latido = setInterval(() => di("phoenix", "heartbeat"), 25000); };
      s.onmessage = (m) => {
        let d; try { d = JSON.parse(m.data); } catch (_) { return; }
        if (d.event === "phx_reply" && d.topic === tema) { vivo = d.payload && d.payload.status === "ok"; if (vivo) sincroniza(); }
        else if (d.event === "broadcast") sincroniza();
        else if (d.event === "phx_error" || d.event === "phx_close") vivo = false;
      };
      s.onclose = s.onerror = () => { if (ws !== s) return; vivo = false; clearInterval(latido); ws = null; const c = sala && sala.codigo; setTimeout(() => { if (sala && sala.codigo === c && !ws) escucha(); }, 6000); };
    }
    function corta() { clearInterval(latido); vivo = false; if (ws) { const s = ws; ws = null; try { s.onclose = s.onerror = s.onmessage = null; s.close(); } catch (_) {} } }
    function repite() {
      clearTimeout(turnoRed);
      if (!sala) return;
      const quieta = e && (e.estado === "fin" || e.estado === "cancelada"), ms = document.hidden ? 20000 : vivo ? 20000 : quieta ? 5000 : 3000;
      turnoRed = setTimeout(() => sincroniza(), ms);
    }
    function sincroniza() {
      if (!sala) return Promise.resolve();
      if (ocupada) { pendiente = true; return ocupada; }
      clearTimeout(turnoRed);
      const c = sala.codigo;
      return (ocupada = (async () => {
        try {
          const r = await rpc("ver", mia({ p_v: e ? e.v : null, p_mensaje: ultimo }));
          if (!sala || sala.codigo !== c) return;
          senal(true);
          if (r.ok && r.yo) await recibe(r); else if (!r.ok) { cierra(); M.portada(); problema(r.error); }
        } catch (_) { senal(false); }
      })().finally(() => { ocupada = null; if (pendiente) { pendiente = false; sincroniza(); } else repite(); }));
    }
    function senal(bien) { sinRed = bien ? 0 : sinRed + 1; const x = $("onSenal"); if (x) x.classList.toggle("aj-oculto", sinRed < 2); }

    // ---------- lo que llega del servidor ----------
    let cola = Promise.resolve();
    const recibe = (r) => (cola = cola.then(() => aplica(r)).catch(() => {}));
    async function aplica(r) {
      if (!sala || r.codigo !== sala.codigo) return;
      if (e && r.v < e.v) return;
      const antes = e, nueva = !antes || antes.partida !== r.partida, empieza = r.estado !== "espera" && r.estado !== "cancelada" && (nueva || antes.estado === "espera" || !M.enPartida());
      if (r.jugadas === undefined) r.jugadas = antes ? antes.jugadas : "";
      e = r; base = performance.now(); if (nueva || (antes && antes.turno !== r.turno)) avisado = 0;
      mensajes(r.mensajes, !antes);
      if (r.estado === "espera") { if (!antes) invitacion(); return; }
      if (r.estado === "cancelada") { if (!antes || antes.estado !== "cancelada") cancelada(); return; }
      if (empieza) { arranca(antes); if (r.estado === "fin") { fin(); return; } }
      await jugadas(); barras();
      if (r.estado === "fin") fin(); else tablas(antes);
    }
    const lista = (t) => (t ? t.split(" ") : []).map((j) => { const [d, h] = M.casillas(j), l = j[4] || ""; return [d, h, l]; });
    // la coronación va en minúscula en la base; en el tablero, según el bando
    const previas = () => lista(e.jugadas).map(([d, h, c], i) => [d, h, c && (i % 2 ? c : c.toUpperCase())]);
    const igual = (a, b) => a[0] === b[0] && a[1] === b[1] && (a[2] || "") === (b[2] || "");
    async function jugadas() {
      const t = previas(), m = M.jugadas();
      const mal = m.some((x, i) => t[i] && !igual(x, t[i])) || (m.length > t.length && !envio && !M.ocupado());      // si mi ficha aún va en el aire, todavía no se mandó: no es un error
      if (mal) { M.entra(casaDe("w"), casaDe("b"), t); return; }
      for (let i = 0; i < 40 && M.ocupado() && m.length < t.length; i++) await M.espera(60);      // que termine la ficha que va en el aire
      const faltan = t.length - M.jugadas().length;
      if (faltan > 2) { M.entra(casaDe("w"), casaDe("b"), t); return; }
      for (let k = M.jugadas().length; k < t.length; k++) {
        if (!(await M.rival(t[k]))) { M.entra(casaDe("w"), casaDe("b"), t); break; }
        if (k === t.length - 1 && e.estado === "jugando") ron.jugada(false);
      }
      if (faltan > 0 && e.estado === "jugando" && e.turno === miLado()) toca();
      M.chip();
    }
    const casaDe = (l) => datosDe(l === "w" ? e.blancas : 3 - e.blancas).casa;
    function toca() {
      if (hoja && !($("onTexto") && ($("onTexto").value || document.activeElement === $("onTexto") || $("onHoja").classList.contains("escribe")))) abreHoja("");
      M.suena("pop", 0.6); try { navigator.vibrate && navigator.vibrate(60); } catch (_) {}
      titulo();
    }
    const TITULO = document.title;
    function titulo() { document.title = e && e.estado === "jugando" && e.turno === miLado() && document.hidden ? "♟ ¡Te toca! · BoomArt" : TITULO; }

    function arranca(antes) {
      M.cierraDialogo(); terminada = 0; envio = null;
      M.entra(casaDe("w"), casaDe("b"), previas());
      M.suena("magia", 0.5);
      if (!e.n && e.estado === "jugando") ron.empieza(!!antes && antes.partida !== e.partida && antes.estado === "fin");
      if (!listos) { listos = true; setTimeout(() => EmojisAj.lista.forEach((x) => M.carga(M.efecto(x[0])).catch(() => {})), 3500); }      // los sonidos de los emojis, sin apurar el inicio
      M.avisa(e.n ? "Seguimos" : miLado() === "w" ? "¡Empiezas tú!" : "¡A jugar!");
      if (!e.n && e.estado === "jugando") { M.ga("ajedrez_inicio", { modo: "online", minutos: e.minutos }); M.bt("juego_inicio", { o: "ajedrez", d: { modo: "online" } }); }
    }
    // mi jugada ya se ve en el tablero; se manda y, si la señal falla, se insiste
    async function jugada(n, mv) {
      ron.jugada(true);
      const L = (x) => "abcdefgh"[x % 8] + ((x >> 3) + 1), d = { codigo: sala.codigo, llave: sala.llave, partida: e.partida, n: n - 1, jugada: L(mv.desde) + L(mv.hasta) + (mv.corona || "").toLowerCase() };
      // el reloj propio se detiene al mover, sin esperar la respuesta
      const q = quedan(miLado()); e.reloj[miLado()] = q; e.corre = e.n >= 1 ? otro(miLado()) : ""; e.turno = otro(miLado()); e.tablas_de = e.tablas_de === 3 - yo() ? 0 : e.tablas_de; base = performance.now(); barras();
      const este = (envio = d);
      for (let i = 0; sala && envio === este; i++) {
        try {
          const r = await pide("/functions/v1/ajedrez-mover", d);
          if (envio !== este) return;
          envio = null; senal(true);
          if (r.ok) await recibe(r); else { e.v = -1; await sincroniza(); }
          return;
        } catch (_) { senal(false); await M.espera(Math.min(5000, 700 * (i + 1))); }
      }
    }

    // ---------- barras: quién juega y cuánto tiempo le queda ----------
    const quedan = (l) => Math.max(0, e.reloj[l] - (e.corre === l && e.estado === "jugando" ? performance.now() - base : 0));
    const hora = (ms) => { const s = Math.ceil(ms / 1000); return ms < 10000 && ms > 0 ? (ms / 1000).toFixed(1).replace(".", ",") : Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
    function monta() {
      if ($("onRival")) return;
      const barra = (id, cap, x) => '<div class="aj-on" id="' + id + '"><span class="aj-on-esc"></span><div><b></b><div class="aj-on-cap" id="' + cap + '"></div><small></small></div>' + x + "<time></time></div>";
      $("stage").insertAdjacentHTML("beforeend", '<div id="onTodo" class="aj-oculto">' + barra("onRival", "onCapRival", "") + barra("onYo", "onCapYo", "") + '<p class="aj-on-senal aj-oculto" id="onSenal">Buscando señal…</p><div class="aj-on-vuelo" id="onVuelo" aria-hidden="true"></div>' +
        '<button type="button" class="aj-on-globo aj-oculto" id="onGlobo"></button><div class="aj-hoja aj-oculto" id="onHoja" role="dialog" aria-label="Chat y emojis"></div></div>');
      ron = NarradorAj.inicia({ M, padre: $("onTodo") });
      $("acciones").insertAdjacentHTML("beforeend", '<button type="button" class="aj-boton2 aj-on-b" id="onChat">💬 Chat<i class="aj-oculto" id="onNum"></i></button><button type="button" class="aj-boton2 aj-on-b" id="onEmoji">Emojis</button><button type="button" class="aj-boton2 aj-on-b" id="onMas">⚑ Opciones</button>');
      $("onEmoji").insertAdjacentHTML("afterbegin", '<img src="' + EmojisAj.img("carcajada") + '" alt="">');
      $("onChat").addEventListener("click", () => abreHoja(hoja === "chat" ? "" : "chat"));
      $("onEmoji").addEventListener("click", () => abreHoja(hoja === "emoji" ? "" : "emoji"));
      $("onGlobo").addEventListener("click", () => abreHoja("chat"));
      $("onMas").addEventListener("click", opciones);
      setInterval(tic, 200);
      document.addEventListener("visibilitychange", () => { titulo(); if (sala && !document.hidden) sincroniza(); });
      window.addEventListener("online", () => { if (sala) sincroniza(); });
    }
    function barras() {
      if (!e || !e.jugadores[1].casa) return;
      [["onRival", 3 - yo(), otro(miLado())], ["onYo", yo(), miLado()]].forEach(([id, n, l]) => {
        const b = $(id), d = datosDe(n), le = e.estado === "jugando" && e.turno === l;
        b.classList.toggle("ya", le); b.querySelector(".aj-on-esc").innerHTML = M.escudo(d.casa); b.querySelector("b").textContent = d.nombre;
        const pts = puntos(), gan = id === "onYo" ? pts.yo : pts.el; if (pts.total) b.querySelector("b").insertAdjacentHTML("beforeend", ' <i class="aj-on-pts" title="Partidas ganadas en esta sala">' + gan + "</i>");
        b.querySelector("small").textContent = id === "onYo" ? (le ? "Te toca" : "Tú") : !d.enlinea ? "Sin señal" : le ? "Está pensando…" : "En línea";
        b.classList.toggle("lejos", id === "onRival" && !d.enlinea);
      });
      tic(); titulo();
    }
    function tic() {
      if (!e || !M.enPartida()) return;
      const mio = miLado();
      [["onRival", otro(mio)], ["onYo", mio]].forEach(([id, l]) => {
        const q = quedan(l), t = $(id).querySelector("time"), corre = e.corre === l && e.estado === "jugando";
        t.textContent = hora(q); t.classList.toggle("poco", corre && q < 60000); t.classList.toggle("nada", q <= 0);
        if (corre && l === mio && q < 10000 && q > 0) { const s = Math.ceil(q / 1000); if (s !== avisado) { avisado = s; M.piedra(0.25, 0, 0.07); } }
        if (corre && q <= 0 && performance.now() - tarde > 1500) { tarde = performance.now(); sincroniza(); }      // el tiempo agotado lo confirma el servidor
      });
      if (e.estado === "jugando" && $("velo").classList.contains("aj-oculto")) ron.tiempo({ partida: e.partida, n: e.n, corre: !!e.corre, soy: e.turno === mio, mio: quedan(mio), rival: quedan(otro(mio)), total: e.minutos * 60000, enlinea: rival().enlinea });
      if (e.estado === "jugando" && e.primera !== null && e.primera !== undefined) {
        const s = Math.max(0, Math.round(e.primera - (performance.now() - base) / 1000)), le = e.turno === mio;
        const x = $(le ? "onYo" : "onRival").querySelector("small"); x.textContent = (le ? "Haz tu primera jugada · " : "Su primera jugada · ") + hora(s * 1000 + 1).replace(/^(\d+),.*/, "0:0$1");
        if (s <= 0 && performance.now() - tarde > 1500) { tarde = performance.now(); sincroniza(); }
      }
    }
    function sitio(p) {
      campoChat();
      const a = $("onRival"), b = $("onYo"), h = $("onHoja");
      [a, b, h, $("onVuelo"), $("onGlobo")].forEach((x) => { x.style.cssText = ""; });
      [a, b].forEach((x) => x.classList.toggle("fina", p.ancha && p.x0 < 237));
      if (p.echado) {                                      // celular echado: rival y Ron a la izquierda; tú y los botones a la derecha
        const [mi, md] = p.orilla, y = p.barra + 6, anI = p.x0 - mi - 10, der = p.x0 + p.anchoT + 10, anD = p.W - der - md, ac = $("acciones");
        a.style.cssText = "left:" + mi + "px;top:" + y + "px;width:" + anI + "px"; b.style.cssText = "left:" + der + "px;top:" + y + "px;width:" + anD + "px";
        ac.style.cssText = "left:" + der + "px;width:" + anD + "px";
        [a, b].forEach((x) => x.classList.toggle("fina", Math.min(anI, anD) < 245));
        ron.sitio({ ancha: true, echado: true, izq: mi, ancho: anI, techo: y + a.offsetHeight, piso: p.H - 2 });
        h.style.cssText = "left:auto;right:" + md + "px;width:" + Math.max(320, anD) + "px";
      } else
      if (p.ancha) {
        const an = Math.min(300, p.x0 - 22), der = p.x0 + p.anchoT + 14, y = p.y0 + p.altoT * (p.x0 < 237 ? 0.02 : 0.1), fina = an < 215;      // tableta echada: columna angosta, el reloj va debajo del nombre
        ron.sitio({ ancha: true, izq: p.x0 - an - 14, ancho: an, techo: y + (fina ? 98 : 62), piso: p.H - 22 - p.altoT * 0.42 });
        a.style.cssText = "left:" + (p.x0 - an - 14) + "px;top:" + y + "px;width:" + an + "px"; b.style.cssText = "left:" + der + "px;top:" + y + "px;width:" + an + "px";
        const w = Math.min(380, p.W - der - 8 + 60); h.style.cssText = "left:auto;right:12px;width:" + Math.max(320, w) + "px;bottom:12px;border-radius:22px";
      } else { ron.sitio({ barra: p.barra, techo: p.y0 - 55 }); a.style.cssText = "left:8px;right:8px;top:" + (p.y0 - 55) + "px"; b.style.cssText = "left:8px;right:8px;top:" + (p.y0 + p.altoT + 6) + "px"; }
      $("onVuelo").style.cssText = "left:" + p.x0 + "px;top:" + p.y0 + "px;width:" + p.anchoT + "px;height:" + p.altoT + "px";
      $("onGlobo").style.cssText = p.ancha ? "left:" + (p.x0 - 20) + "px;top:" + (p.y0 + 8) + "px" : "left:14px;top:" + (p.y0 + 2) + "px";
    }

    // ---------- chat y emojis ----------
    let ultEmoji = 0;
    function mensajes(l, primera) {
      l.filter((m) => m.id > ultimo).forEach((m) => {
        ultimo = m.id;
        const propio = m.de === yo();
        if (propio && historia.some((x) => x.id === m.id)) return;               // ya lo confirmó el envío
        if (propio) { const i = historia.findIndex((x) => x.id === 0 && x.tipo === m.tipo && x.texto === m.texto); if (i >= 0) { historia[i].id = m.id; return; } }
        historia.push(m);
        if (primera || propio || mudo) return;
        if (m.tipo === "emoji") { vuela(m.texto, false); return; }
        if (hoja !== "chat") { sinLeer++; const g = $("onGlobo"); g.textContent = m.texto; g.classList.remove("aj-oculto"); clearTimeout(despues); despues = setTimeout(() => g.classList.add("aj-oculto"), 4500); }
        M.suena("tap", 0.6);
      });
      if (l.length) pintaChat();
    }
    function vuela(clave, propio) {
      const x = EmojisAj.lista.find((q) => q[0] === clave), v = $("onVuelo"); if (!x) return;
      const d = document.createElement("div"); d.className = "aj-on-emoji" + (propio ? " yo" : ""); d.innerHTML = '<img src="' + EmojisAj.img(clave) + '" alt=""><b>' + x[1] + "</b>";
      v.appendChild(d); setTimeout(() => d.remove(), 2300);
      M.suena("", 0.7, M.efecto(clave));
    }
    async function manda(tipo, texto) {
      texto = texto.replace(/\s+/g, " ").trim().slice(0, 120);
      if (!texto || !sala) return false;
      const m = { id: 0, de: yo(), tipo, texto }; historia.push(m); pintaChat();
      if (tipo === "emoji") vuela(texto, true);
      for (let i = 0; i < 3 && sala; i++) {
        try {
          const r = await rpc("decir", mia({ p_tipo: tipo, p_texto: texto }));
          if (r.ok) { if (!m.id) { m.id = r.id; m.texto = r.texto; } const rep = historia.filter((x) => x.id === r.id); if (rep.length > 1) historia.splice(historia.lastIndexOf(rep[1]), 1); pintaChat(); return true; }
          if (r.error !== "despacio") break;
          await M.espera(900);
        } catch (_) { await M.espera(1200); }
      }
      m.mal = true; pintaChat(); return false;
    }
    function pintaChat() {
      const n = $("onNum"); if (!n) return;
      if (hoja === "chat") sinLeer = 0;
      n.textContent = sinLeer > 9 ? "9+" : sinLeer; n.classList.toggle("aj-oculto", !sinLeer);
      const l = $("onLista"); if (!l) return;
      l.innerHTML = historia.length ? historia.slice(-80).map((m) => '<p class="' + (m.de === yo() ? "yo" : "") + (m.tipo === "emoji" ? " em" : "") + '">' + (m.tipo === "emoji" ? '<img src="' + EmojisAj.img(m.texto) + '" alt="' + esc((EmojisAj.lista.find((x) => x[0] === m.texto) || [])[1] || "") + '">' : esc(m.texto)) + (m.mal ? "<small>No se envió</small>" : "") + "</p>").join("") : '<p class="nada">Escríbele algo a ' + esc(rival().nombre) + ".</p>";
      l.scrollTop = l.scrollHeight;
    }
    // Con la pantalla girada por el botón, el teclado del teléfono saldría de lado (una web no puede girarlo):
    // se escribe con uno propio, que gira junto con el juego. Si no está girada, se usa el del teléfono.
    let teclas = null;
    const LETRAS = ["qwertyuiop", "asdfghjklñ", "⇧zxcvbnm´⌫", "#, .↵⌄"], SIGNOS = ["1234567890", "@+-*/()%&\"", "¿?¡!:;'_⌫", "a, .↵⌄"], ACENTO = { a: "á", e: "é", i: "í", o: "ó", u: "ú" };
    const NOMBRES = { "⇧": "Mayúsculas", "⌫": "Borrar", "´": "Tilde", "#": "Números y signos", a: "Letras", " ": "Espacio", "↵": "Enviar", "⌄": "Cerrar teclado" };
    const BORRA = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5h11a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H9l-6-7zM12 9.5l5 5M17 9.5l-5 5"/></svg>';
    function campoChat() {
      const c = $("onTexto"), h = $("onHoja"); if (!c) return;
      const propio = M.girado(); if (c.readOnly === propio) return;
      c.readOnly = propio; c.inputMode = propio ? "none" : "text";
      if (!propio) { h.classList.remove("escribe"); if (teclas) teclas.caja.remove(); teclas = null; return; }
      const caja = document.createElement("div"); caja.className = "aj-teclas"; h.appendChild(caja);
      let signos = false, mayus = !c.value, tilde = false, borra = 0;
      const especial = (k, f) => f === 3 || "⇧⌫´".includes(k);
      const pinta = () => {
        if (!c.value && !signos) mayus = true;
        caja.innerHTML = (signos ? SIGNOS : LETRAS).map((fila, f) => "<div>" + Array.from(fila).map((k) => {
          const e2 = especial(k, f) && NOMBRES[k], ve = f === 3 && k === "#" ? "123" : f === 3 && k === "a" ? "ABC" : k === " " ? "espacio" : k === "↵" ? "Enviar" : k === "⌄" ? "▾" : !signos && mayus && !e2 ? k.toUpperCase() : k;
          return '<button type="button" data-k="' + esc(k) + '" data-f="' + f + '"' + (e2 ? ' aria-label="' + e2 + '"' : "") + ' class="' + (k === " " ? "barra" : k === "↵" ? "envia" : e2 ? "otra" : "") + ((k === "⇧" && mayus) || (k === "´" && tilde) ? " puesta" : "") + '">' + (k === "⌫" ? BORRA : esc(ve)) + "</button>";
        }).join("") + "</div>").join("");
      };
      const corre = () => { c.scrollLeft = c.scrollWidth; };
      const quita = () => { c.value = Array.from(c.value).slice(0, -1).join(""); corre(); };
      const suelta = () => { clearTimeout(borra); clearInterval(borra); };
      caja.addEventListener("pointerdown", (ev) => {
        const b = ev.target.closest("button"); if (!b) return; ev.preventDefault();
        const k = b.dataset.k, f = +b.dataset.f;
        if (f === 3 && k === "⌄") { h.classList.remove("escribe"); return; }
        if (f === 3 && k === "↵") { $("onForma").requestSubmit(); return; }
        if (f === 3 && (k === "#" || k === "a")) { signos = k === "#"; pinta(); return; }
        if (k === "⇧") { mayus = !mayus; pinta(); return; }
        if (k === "´" ) { tilde = !tilde; pinta(); return; }
        if (k === "⌫") { quita(); suelta(); borra = setTimeout(() => { borra = setInterval(() => { if (!c.isConnected) suelta(); else quita(); }, 70); }, 420); return; }
        if (c.value.length >= 120) return;
        let x = tilde ? ACENTO[k] || k : k; if (mayus && !signos) x = x.toUpperCase();
        c.value += x; corre(); b.classList.add("toca"); setTimeout(() => b.classList.remove("toca"), 110);
        if (mayus || tilde) { mayus = tilde = false; pinta(); }
      });
      ["pointerup", "pointercancel", "pointerleave"].forEach((t) => caja.addEventListener(t, suelta));
      c.addEventListener("click", () => { if (teclas) { h.classList.add("escribe"); $("onLista").scrollTop = 1e6; corre(); } });
      teclas = { caja, pinta }; pinta();
    }
    let grupo = "Cachita";
    function abreHoja(cual) {
      const h = $("onHoja"); hoja = cual; h.classList.toggle("aj-oculto", !cual);
      if (!cual) { if (document.activeElement && h.contains(document.activeElement)) document.activeElement.blur(); h.textContent = ""; h.classList.remove("escribe"); return; }
      M.iniciaAudio();
      const cab = (t, x) => '<div class="aj-hoja-cab"><b>' + t + "</b>" + (x || "") + '<button type="button" class="aj-redondo" id="onCierra" aria-label="Cerrar">✕</button></div>';
      if (cual === "chat") {
        h.innerHTML = cab("Chat con " + esc(rival().nombre), '<button type="button" class="aj-hoja-b" id="onMudo" aria-pressed="' + mudo + '">' + (mudo ? "Volver a escuchar" : "Silenciar") + "</button>") + '<div class="aj-lineas" id="onLista"></div><div class="aj-frases">' + FRASES.map((f) => '<button type="button">' + f + "</button>").join("") +
          '</div><form class="aj-escribe" id="onForma"><input id="onTexto" maxlength="120" autocomplete="off" enterkeyhint="send" placeholder="Escribe un mensaje…" aria-label="Mensaje"><button type="submit" aria-label="Enviar">➤</button></form>';
        $("onMudo").addEventListener("click", () => { mudo = !mudo; abreHoja("chat"); M.avisa(mudo ? "Silenciado" : "Chat activo"); });
        h.querySelectorAll(".aj-frases button").forEach((b) => b.addEventListener("click", () => manda("texto", b.textContent)));
        $("onForma").addEventListener("submit", (ev) => { ev.preventDefault(); const t = $("onTexto").value; if (t.trim()) { $("onTexto").value = ""; manda("texto", t); } if (teclas) teclas.pinta(); });
        campoChat();
        $("onGlobo").classList.add("aj-oculto"); pintaChat();
      } else {
        h.innerHTML = cab("Emojis") + '<div class="aj-grupos">' + ["Celebrar", "Emoción", "Cachita"].map((g) => '<button type="button" aria-pressed="' + (g === grupo) + '">' + g + "</button>").join("") + '</div><div class="aj-emojis">' +
          EmojisAj.lista.filter((x) => x[2] === grupo).map((x) => '<button type="button" data-e="' + x[0] + '"><img src="' + EmojisAj.img(x[0]) + '" alt="">' + x[1] + "</button>").join("") + "</div>";
        h.querySelectorAll(".aj-grupos button").forEach((b) => b.addEventListener("click", () => { grupo = b.textContent; abreHoja("emoji"); }));
        h.querySelectorAll("[data-e]").forEach((b) => b.addEventListener("click", () => { if (performance.now() - ultEmoji < 2000) return; ultEmoji = performance.now(); abreHoja(""); manda("emoji", b.dataset.e); }));
      }
      $("onCierra").addEventListener("click", () => abreHoja(""));
    }

    // ---------- opciones, tablas, final y revancha ----------
    function opciones() {
      if (!e || e.estado !== "jugando") return;
      M.dialogo('<h2>Opciones</h2><p>En las partidas online no hay pistas ni se deshacen jugadas: los dos juegan igual.</p><button type="button" class="j-boton" data-a="nada">Seguir jugando</button>' +
        '<button type="button" class="aj-opcion" data-a="tablas">½ Ofrecer tablas (empate)</button><button type="button" class="aj-opcion" data-a="rinde">⚑ Rendirme</button>', {
        tablas: async () => { const r = await accion("tablas"); M.avisa(r.ok ? "Tablas ofrecidas" : r.error === "pronto" ? "Aún es pronto" : "No se pudo"); }, rinde });
    }
    function rinde() {
      M.dialogo("<h2>¿Te rindes?</h2><p>" + (e.n < 2 ? "La partida recién empieza: se cancela y nadie pierde." : "Gana " + esc(rival().nombre) + ".") + '</p><button type="button" class="j-boton" data-a="si">Sí, me rindo</button><button type="button" class="aj-enlace" data-a="no">Seguir jugando</button>', { si: () => accion("rendirse") });
    }
    function tablas(antes) {
      if (e.tablas_de === 3 - yo() && !(antes && antes.tablas_de === e.tablas_de && antes.partida === e.partida)) {
        M.suena("brillo", 0.5); ron.di("tablas_ofrece");
        M.dialogo("<h2>¿Tablas?</h2><p>" + esc(rival().nombre) + ' te ofrece terminar en empate.</p><button type="button" class="j-boton" data-a="si">Aceptar el empate</button><button type="button" class="aj-enlace" data-a="no">No, sigamos jugando</button>', { si: () => accion("tablas"), no: () => accion("sin_tablas") });
      } else if (antes && antes.tablas_de === yo() && !e.tablas_de && antes.partida === e.partida) M.avisa("Sigue la partida");
    }
    function fin() {
      barras();
      if (terminada === e.partida) { if ($("onRevancha")) revancha(); return; }
      terminada = e.partida; abreHoja(""); anota(); barras();
      ron.fin(e.fin, e.ganador ? e.ganador === miLado() : null);
      M.ga("ajedrez_fin", { motivo: e.fin, jugadas: e.n, modo: "online", ganador: e.ganador }); M.bt("juego_fin", { o: "ajedrez", d: { r: e.fin, modo: "online" } });
      M.termina({ fin: e.fin, ganador: e.ganador || null });
    }
    // ---------- marcador de la sala: cada aparato anota el resultado de cada partida una sola vez ----------
    function puntos() {
      const g = lee(CLAVE_PUNTOS), v = g && sala && g.codigo === sala.codigo ? Object.values(g.p) : [], n = (x) => v.filter((y) => y === x).length;
      return { yo: n("yo"), el: n("el"), tablas: n("tablas"), total: v.length };
    }
    function anota() {
      const g = lee(CLAVE_PUNTOS), p = g && g.codigo === sala.codigo ? g.p : {};
      p[e.partida] = e.ganador ? (e.ganador === miLado() ? "yo" : "el") : "tablas"; pon(CLAVE_PUNTOS, { codigo: sala.codigo, p });
    }
    // resumen para WhatsApp, con el enlace para que otro cree su sala
    function resumen() {
      const p = puntos(), r = rival().nombre, n = Math.max(1, Math.ceil(e.n / 2)), en = " en " + n + (n === 1 ? " jugada" : " jugadas"), van = p.total > 1 ? " Vamos " + p.yo + " a " + p.el + "." : "";
      const t = !e.ganador ? "♟️ Empaté con " + r + " en el ajedrez mágico con Ron, después de " + n + (n === 1 ? " jugada." : " jugadas.")
        : e.ganador === miLado() ? "🏆 ¡Le gané a " + r + " en el ajedrez mágico con Ron! " + { mate: "Jaque mate" + en + ".", tiempo: "Se le acabó el tiempo.", rendicion: "Se rindió" + en + "." }[e.fin]
        : "♟️ " + r + " me ganó en el ajedrez mágico con Ron" + (e.fin === "mate" ? ": jaque mate" + en + "." : ".");
      return t + van + " ¿Quién se anima a retarme? Crea tu sala gratis: https://boomart.pe/juegos/ajedrez/?modo=online";
    }
    function final() {
      const gane = e.ganador && e.ganador === miLado(), r = rival(), quien = e.ganador ? datosDe(e.ganador === "w" ? e.blancas : 3 - e.blancas) : null, casa = quien && M.CASAS[quien.casa].n;
      const como = { mate: gane ? "Jaque mate en " + Math.ceil(e.n / 2) + " jugadas." : "Te dieron jaque mate.", rendicion: gane ? r.nombre + " se rindió." : "Entregaste la partida.", tiempo: gane ? "A " + r.nombre + " se le acabó el tiempo." : "Se te acabó el tiempo.",
        tiempo_tablas: "Se acabó el tiempo, pero al otro no le quedaban fichas para dar mate.", acuerdo: "Los dos aceptaron el empate.", ahogado: "Rey ahogado: no queda ninguna jugada.", material: "No queda material para dar mate.", cincuenta: "Cincuenta jugadas sin capturas ni peones.", repeticion: "La misma posición se repitió tres veces." }[e.fin] || "";
      const p = puntos();
      M.suena(gane ? "fanfarria" : "pop", gane ? 0.35 : 0.6);
      M.dialogo((quien ? M.escudo(quien.casa, "aj-escudo") : "") + "<h2>" + (e.ganador ? (gane ? "¡Ganaste!" : "Gana " + esc(quien.nombre)) : "Tablas") + "</h2><p>" + esc(como) + (casa && casa !== quien.nombre ? " Punto para " + casa + "." : "") + '</p><p class="aj-on-marca"><span>' + esc(datosDe(yo()).nombre) + "</span><b>" + p.yo + " – " + p.el + "</b><span>" + esc(r.nombre) + "</span>" + (p.tablas ? "<small>" + p.tablas + (p.tablas === 1 ? " empate" : " empates") + "</small>" : "") + '</p><p id="onEstado" class="aj-on-estado"></p><button type="button" class="j-boton" id="onRevancha">Revancha</button>' +
        '<a class="aj-opcion" id="onComparte" href="https://wa.me/?text=' + encodeURIComponent(resumen()) + '" target="_blank" rel="noopener">Contarlo por WhatsApp</a><button type="button" class="aj-enlace" data-a="sale">Volver al inicio</button><a class="aj-producto" href="../../producto/ajedrez-de-hogwarts-4-casas/?src=ajedrez">♟ ¿Quieres un ajedrez de verdad? Lo fabricamos en BoomArt →</a>', { sale: () => { rpc("accion", mia({ p_accion: "irse" })).catch(() => {}); cierra(); M.portada(); } });
      $("onComparte").addEventListener("click", () => M.ga("ajedrez_comparte", { motivo: e.fin }));
      $("onRevancha").addEventListener("click", async () => { M.iniciaAudio(); $("onRevancha").disabled = true; const r2 = await accion("revancha"); if (!r2.ok) { $("onRevancha").disabled = false; $("onEstado").textContent = r2.error === "llenas" ? "Las salas están llenas por hoy. Mañana será la revancha." : "No se pudo. Inténtalo otra vez."; } });
      revancha();
    }
    function revancha() {
      const b = $("onRevancha"), t = $("onEstado"); if (!b || e.estado !== "fin") return;
      b.disabled = e.revancha_de === yo() || e.revancha_de === -1;
      b.textContent = e.revancha_de === 3 - yo() ? "¡Aceptar la revancha!" : e.revancha_de === yo() ? "Esperando respuesta…" : "Revancha";
      t.textContent = e.revancha_de === 3 - yo() ? rival().nombre + " quiere la revancha." : e.revancha_de === yo() ? "Le avisamos a " + rival().nombre + ". Se cambian los colores." : e.revancha_de === -1 ? "Ya no hay revancha en esta sala." : "";
    }
    function cancelada() {
      const motivo = e.fin; cierra(); M.portada();
      if (motivo === "cancelada") return;
      M.dialogo("<h2>Sala cancelada</h2><p>" + (motivo === "sin_rival" ? "Pasó una hora y nadie entró." : "La partida no llegó a empezar. Nadie pierde.") + '</p><button type="button" class="j-boton" data-a="otra">Crear otra sala</button><button type="button" class="aj-enlace" data-a="no">Volver al inicio</button>', { otra: () => { M.eligeModo("online"); } });
    }
    function sale() {
      if (!e || e.estado !== "jugando") { if (e && e.estado === "fin") rpc("accion", mia({ p_accion: "irse" })).catch(() => {}); cierra(); M.portada(); return; }
      M.dialogo("<h2>¿Sales de la partida?</h2><p>El reloj sigue corriendo. Puedes volver desde el inicio o con el mismo enlace.</p>" + '<button type="button" class="j-boton" data-a="no">Seguir jugando</button><button type="button" class="aj-opcion" data-a="deja">Salir y volver luego</button><button type="button" class="aj-opcion" data-a="rinde">⚑ Rendirme</button>',
        { deja: () => { deja(); M.portada(); }, rinde });
    }

    // ---------- crear, invitar y entrar ----------
    const enlace = () => "https://boomart.pe/juegos/ajedrez/?sala=" + sala.codigo;
    const ruta = (c) => { try { const u = new URL(location.href); if (c) u.searchParams.set("sala", c); else u.searchParams.delete("sala"); u.searchParams.delete("modo"); history.replaceState(null, "", u.pathname + u.search); } catch (_) {} };
    function deja() { corta(); clearTimeout(turnoRed); sala = null; e = null; envio = null; ultimo = 0; historia = []; sinLeer = 0; sinRed = 0; terminada = 0; if (hoja) abreHoja(""); pintaChat(); ruta(""); document.title = TITULO; }
    function cierra() { pon(CLAVE_SALA, null); deja(); }
    function toma(c, l) { deja(); sala = { codigo: c, llave: l }; pon(CLAVE_SALA, { codigo: c, llave: l, t: Date.now() }); ruta(c); }
    function problema(cual) {
      const [t, x] = ERROR[cual] || ["No se pudo", "Inténtalo otra vez en un momento."];
      M.dialogo("<h2>" + t + "</h2><p>" + x + '</p><button type="button" class="j-boton" data-a="' + (/no_existe|ocupada/.test(cual) ? 'crea">Crear mi sala' : /red/.test(cual) ? 'nada">Entendido' : 'ron">Jugar contra Ron') + '</button><button type="button" class="aj-enlace" data-a="nada">Volver al inicio</button>', { ron: () => M.eligeModo("ron"), crea: () => M.eligeModo("online") });
    }
    const campoNombre = '<label class="aj-rotulo" for="onNombre">Tu nombre (opcional)</label><input class="aj-campo" id="onNombre" maxlength="12" autocomplete="off" placeholder="Hasta 12 letras">';
    function guardaNombre() { const x = $("onNombre"); if (x) pon(CLAVE_NOMBRE, x.value.trim().slice(0, 12)); return nombre(); }
    // en la portada: nombre y tiempo de la sala
    function portada(si, menu) {
      let f = $("filaOnline");
      if (!f) {
        $("empezar").insertAdjacentHTML("beforebegin", '<div class="aj-jugador aj-oculto" id="filaOnline">' + campoNombre + '<b class="aj-rotulo">Tiempo para cada jugador</b><div class="aj-tiempo"><button type="button" id="onMenos" aria-label="Menos tiempo">−</button><output id="onMin"></output><button type="button" id="onMasT" aria-label="Más tiempo">+</button></div><div class="aj-atajos">' + ATAJOS.map((m) => '<button type="button" data-m="' + m + '">' + m + "</button>").join("") + "</div></div>");
        f = $("filaOnline"); $("onNombre").value = nombre();
        $("onMenos").addEventListener("click", () => tiempo(minutos - 1)); $("onMasT").addEventListener("click", () => tiempo(minutos + 1));
        f.querySelectorAll("[data-m]").forEach((b) => b.addEventListener("click", () => tiempo(+b.dataset.m)));
        $("onNombre").addEventListener("change", guardaNombre); tiempo(minutos);
        $("continuar").insertAdjacentHTML("beforebegin", '<button type="button" class="aj-enlace aj-oculto" id="onVuelve">Volver a mi partida online</button>');
        $("onVuelve").addEventListener("click", () => { const g = lee(CLAVE_SALA); if (g) entra(g.codigo, g.llave); });
      }
      f.classList.toggle("aj-oculto", !si);
      $("empezar").textContent = si ? "Crear sala e invitar" : "¡Empezar la partida!";
      const g = lee(CLAVE_SALA), hay = g && Date.now() - g.t < 6 * 3600000;
      $("onVuelve").classList.toggle("aj-oculto", !hay || !menu);
    }
    function tiempo(m) { minutos = Math.max(1, Math.min(60, m)); pon(CLAVE_MIN, minutos); $("onMin").textContent = minutos + " min"; document.querySelectorAll("#filaOnline [data-m]").forEach((b) => b.setAttribute("aria-pressed", +b.dataset.m === minutos)); }
    function aparato() { let a = lee(CLAVE_APARATO); if (!/^[0-9a-f]{32}$/.test(a || "")) { a = azar(16); pon(CLAVE_APARATO, a); } return a; }
    async function crea() {
      const b = $("empezar"), g = lee(CLAVE_SALA); if (b.disabled) return;
      b.disabled = true; b.textContent = "Creando la sala…"; M.iniciaAudio();
      const llave = azar(32);
      try {
        const r = await rpc("crear", { p_casa: M.casa(), p_minutos: minutos, p_nombre: guardaNombre(), p_llave: llave, p_aparato: aparato() });
        if (r.ok) { toma(r.codigo, llave); escucha(); await recibe(r); repite(); M.ga("ajedrez_sala", { minutos }); } else problema(r.error);
      } catch (_) { problema("red"); }
      b.disabled = false; b.textContent = "Crear sala e invitar";
    }
    function invitacion() {
      const t = "⚔️ ¡Te reto a una partida de ajedrez mágico! " + e.minutos + " minutos para cada uno. Entra aquí: " + enlace();
      M.dialogo('<h2>¡Sala lista!</h2><p>Mándale el enlace a tu amigo. Cuando entre, la partida empieza sola: no cierres esta página.</p><a class="j-boton aj-wsp" href="https://wa.me/?text=' + encodeURIComponent(t) + '" target="_blank" rel="noopener">Invitar por WhatsApp</a><button type="button" class="aj-opcion" id="onCopia">Copiar el enlace</button>' +
        '<p class="aj-on-espera"><i></i>Esperando a tu amigo…</p><p class="aj-nota">' + e.minutos + ' min para cada uno. Tu amigo mueve primero. La partida y el chat se borran a los 7 días.</p><button type="button" class="aj-enlace" data-a="no">Cancelar la sala</button>', { no: () => { rpc("accion", mia({ p_accion: "cancelar" })).catch(() => {}); cierra(); M.portada(); } });
      $("onCopia").addEventListener("click", async () => { try { await navigator.clipboard.writeText(enlace()); $("onCopia").textContent = "¡Enlace copiado!"; } catch (_) { $("onCopia").textContent = enlace(); } });
    }
    async function entra(c, llave) {
      if (llegando) return; llegando = true;
      try {
        const r = await rpc("ver", { p_codigo: c, p_llave: llave || "" });
        if (!r.ok) { const g = lee(CLAVE_SALA); if (g && g.codigo === c) pon(CLAVE_SALA, null); ruta(""); M.portada(); problema(r.error); }
        else if (r.yo) { if (r.estado === "cancelada") { pon(CLAVE_SALA, null); ruta(""); M.portada(); problema("no_existe"); } else { toma(c, llave); escucha(); await recibe(r); repite(); } }
        else reto(r);
      } catch (_) { problema("red"); }
      llegando = false;
    }
    // el amigo ve quién lo reta y con cuánto tiempo, escoge otra casa y entra
    function reto(r) {
      let casa = Object.keys(M.CASAS).find((k) => k !== r.casa && k === M.casa()) || (r.casa === "slytherin" ? "gryffindor" : "slytherin");
      const quien = r.nombre || "Alguien de " + M.CASAS[r.casa].n;
      const pinta = () => {
        const antes = $("onNombre2") ? $("onNombre2").value : nombre();
        M.dialogo(M.escudo(r.casa, "aj-escudo") + "<h2>" + esc(quien) + " te reta</h2><p>Partida de ajedrez con <b>" + r.minutos + (r.minutos === 1 ? " minuto" : " minutos") + "</b> para cada uno. Juegas con las claras y mueves primero.</p>" + campoNombre.replace(/onNombre/g, "onNombre2") + '<b class="aj-rotulo">Tu casa</b><div class="aj-casas">' +
          Object.keys(M.CASAS).map((k) => '<button type="button" class="aj-casa" data-c="' + k + '" aria-pressed="' + (k === casa) + '"' + (k === r.casa ? " disabled" : "") + ">" + M.escudo(k) + M.CASAS[k].n + "</button>").join("") + '</div><button type="button" class="j-boton" id="onAcepta">¡Acepto el reto!</button><p class="aj-nota" id="onAviso">La partida y el chat se borran a los 7 días.</p><button type="button" class="aj-enlace" data-a="no">Ahora no</button>', { no: () => { ruta(""); } });
        $("onNombre2").value = antes;
        document.querySelectorAll("#dialogo [data-c]").forEach((b) => b.addEventListener("click", () => { casa = b.dataset.c; pinta(); }));
        $("onAcepta").addEventListener("click", async () => {
          const b = $("onAcepta"), n = $("onNombre2").value.trim().slice(0, 12), llave = azar(32); b.disabled = true; pon(CLAVE_NOMBRE, n); M.iniciaAudio();
          try {
            const x = await rpc("unir", { p_codigo: r.codigo, p_casa: casa, p_nombre: n, p_llave: llave });
            if (x.ok) { M.casaMia(casa); toma(r.codigo, llave); escucha(); await recibe(x); repite(); } else problema(x.error);
          } catch (_) { b.disabled = false; $("onAviso").textContent = "No hay conexión. Inténtalo otra vez."; }
        });
      };
      pinta();
    }

    monta();
    return {
      crea, portada, sitio, sale, jugada, final, lado: miLado,
      visible: (si) => { $("onTodo").classList.toggle("aj-oculto", !si); document.querySelectorAll(".aj-on-b").forEach((b) => b.classList.toggle("aj-oculto", !si)); if (!si) ron.calla(); },
      voz: () => { ron.pintaVoz(); if (!M.voz()) ron.callaVoz(); },
      puedo: () => !!e && e.estado === "jugando" && e.turno === miLado() && !envio,
      turno: () => (!e ? "" : e.estado !== "jugando" ? "Fin" : e.turno === miLado() ? "Te toca" : "Juega " + esc(rival().nombre)),
      escribe: () => !!$("onTexto") && document.activeElement === $("onTexto"),
      abre(codigo) {
        const g = lee(CLAVE_SALA);
        if (codigo) { codigo = codigo.toUpperCase(); if (!/^[A-Z2-9]{8}$/.test(codigo)) { ruta(""); problema("no_existe"); return; } entra(codigo, g && g.codigo === codigo ? g.llave : ""); }
      },
    };
  } };
})();
