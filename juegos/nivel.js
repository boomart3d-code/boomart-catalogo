/* Nivel de ajedrecista y avance del jugador. El avance vive en el navegador (cromos, escuela, reto y victorias contra Ron);
   si la persona crea su carnet, cuenta.js lo junta con lo guardado en su cuenta. Sin pantalla: se prueba con node. */
(function (raiz) {
  "use strict";
  const CLAVES = { cromos: "bm_cromos_hp_v1", escuela: "bm_escuela_v1", reto: "bm_reto_v1", ron: "bm_ajedrez_v1" };
  // [nombre, puntos para llegar, ficha que lo representa]
  const NIVELES = [["Peón", 0, "peon"], ["Caballo", 80, "caballo"], ["Alfil", 200, "alfil"], ["Torre", 380, "torre"], ["Reina", 620, "reina"], ["Rey", 900, "rey"]];
  const obj = (x) => (x && typeof x === "object" && !Array.isArray(x) ? x : {});
  const num = (x) => (Number.isFinite(+x) && +x > 0 ? Math.floor(+x) : 0);
  const FECHA = /^\d{4}-\d{2}-\d{2}$/;

  // ---------- el reto del día: fechas de Lima y racha ----------
  const hoy = (ahora) => new Date((ahora || Date.now()) - 5 * 3600e3).toISOString().slice(0, 10);
  const otroDia = (fecha, n) => new Date(Date.parse(fecha + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
  // días seguidos resueltos; si hoy todavía no se jugó, la racha de ayer sigue viva
  function racha(dias, fecha) {
    let d = dias[fecha] ? fecha : otroDia(fecha, -1), n = 0;
    while (dias[d]) { n++; d = otroDia(d, -1); }
    return n;
  }
  function mejorRacha(dias) {
    let mejor = 0, n = 0, antes = "";
    for (const d of Object.keys(dias).filter((x) => dias[x]).sort()) { n = antes && otroDia(antes, 1) === d ? n + 1 : 1; antes = d; if (n > mejor) mejor = n; }
    return mejor;
  }

  // lunes y martes mate en 1; miércoles a viernes en 2; sábado en 2 sin jaque de entrada (difícil); domingo en 3
  const EPOCA = "2026-12-29", SEMANA = ["m3", "m1", "m1", "m2", "m2", "m2", "d2"];      // de domingo a sábado
  function retoDe(fecha, banco) {
    const dia = (f) => Math.floor(Date.parse(f + "T12:00:00Z") / 864e5), diaSemana = (d) => (d + 4) % 7;   // el día 0 fue jueves
    const tipo = SEMANA[diaSemana(dia(fecha))];
    let antes = 0;
    for (let d = dia(EPOCA); d < dia(fecha); d++) if (SEMANA[diaSemana(d)] === tipo) antes++;
    const [pos, clave] = banco[tipo][antes % banco[tipo].length].split(" ");
    return { fecha, numero: Math.max(1, dia(fecha) - dia(EPOCA) + 1), tipo, n: tipo === "m1" ? 1 : tipo === "m3" ? 3 : 2, fen: pos + " w - - 0 1", clave };
  }
  // cromo por constancia: bronce a los 3 días seguidos, plata a los 7 y oro cada 7 más
  const premioDe = (seguidos) => (seguidos === 3 ? 1 : seguidos === 7 ? 2 : seguidos > 7 && seguidos % 7 === 0 ? 3 : 0);

  // ---------- puntos ----------
  function resumen(p, fecha) {
    const c = obj(p.cromos), e = obj(p.escuela), r = obj(p.reto), g = obj(obj(p.ron).gana), dias = obj(r.dias);
    const clases = Object.keys(obj(e.hechas)).length, cursos = Object.keys(obj(e.cursos)).length, cromos = Object.keys(obj(c.cromos)).length;
    const estrellas = Object.values(dias).reduce((s, v) => s + Math.min(3, num(v)), 0);
    const gana = [num(g[1]), num(g[2]), num(g[3])];
    // contra Ron se cuentan hasta cierto número de victorias por nivel, para que no se suba repitiendo lo fácil
    const puntos = clases * 10 + cursos * 30 + cromos * 5 + estrellas * 5 + Math.min(10, gana[0]) * 5 + Math.min(20, gana[1]) * 15 + Math.min(30, gana[2]) * 30;
    let i = 0;
    while (i + 1 < NIVELES.length && puntos >= NIVELES[i + 1][1]) i++;
    const sig = NIVELES[i + 1] || null;
    return {
      puntos, numero: i + 1, nivel: NIVELES[i][0], ficha: NIVELES[i][2], siguiente: sig && sig[0], meta: sig ? sig[1] : puntos,
      avance: sig ? (puntos - NIVELES[i][1]) / (sig[1] - NIVELES[i][1]) : 1,
      clases, cursos, cromos, retos: Object.keys(dias).length, estrellas, racha: racha(dias, fecha || hoy()), mejorRacha: mejorRacha(dias), victorias: gana[0] + gana[1] + gana[2], diploma: !!e.diploma,
    };
  }

  // ---------- juntar el avance de dos aparatos: nunca se pierde nada ----------
  function mapa(a, b, elige) {
    const s = {};
    for (const k of Object.keys(Object.assign({}, obj(a), obj(b))).sort()) s[k] = elige(obj(a)[k], obj(b)[k]);
    return s;
  }
  function junta(a, b) {
    a = obj(a); b = obj(b);
    const ca = obj(a.cromos), cb = obj(b.cromos), ea = obj(a.escuela), eb = obj(b.escuela), ra = obj(a.reto), rb = obj(b.reto);
    const primero = (x, y) => (num(x) && num(y) ? Math.min(num(x), num(y)) : num(x) || num(y));
    const mayor = (x, y) => Math.max(num(x), num(y));
    const solo = (m, re) => Object.fromEntries(Object.entries(m).filter(([k]) => re.test(k)).slice(0, 800));
    return {
      cromos: { cromos: mapa(ca.cromos, cb.cromos, (x, y) => ({ t: mayor(obj(x).t, obj(y).t), n: mayor(obj(x).n, obj(y).n) })), jugadas: mayor(ca.jugadas, cb.jugadas), mejor: mayor(ca.mejor, cb.mejor) },
      escuela: { hechas: mapa(ea.hechas, eb.hechas, () => 1), cursos: mapa(ea.cursos, eb.cursos, () => 1), diploma: primero(ea.diploma, eb.diploma), nombre: String(ea.nombre || eb.nombre || "").slice(0, 40), estilo: String(ea.estilo || eb.estilo || "").slice(0, 4) },
      reto: { dias: solo(mapa(ra.dias, rb.dias, mayor), FECHA), premios: solo(mapa(ra.premios, rb.premios, mayor), FECHA) },
      ron: { gana: mapa(obj(a.ron).gana, obj(b.ron).gana, mayor) },
    };
  }

  // ---------- leer y guardar en el navegador ----------
  function lee() {
    const p = {};
    for (const [k, clave] of Object.entries(CLAVES)) { try { p[k] = obj(JSON.parse(raiz.localStorage.getItem(clave))); } catch (_) { p[k] = {}; } }
    return junta(p, {});
  }
  function guarda(p) { for (const [k, clave] of Object.entries(CLAVES)) { try { raiz.localStorage.setItem(clave, JSON.stringify(p[k] || {})); } catch (_) {} } }
  function gana(nivel) {
    const p = lee(); p.ron.gana[nivel] = num(p.ron.gana[nivel]) + 1; guarda(p);
  }

  const API = { CLAVES, NIVELES, EPOCA, hoy, otroDia, racha, mejorRacha, retoDe, premioDe, resumen, junta, lee, guarda, gana };
  if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.Nivel = API;
})(typeof window !== "undefined" ? window : globalThis);
