// Revisa una jugada del ajedrez online con las mismas reglas del juego (reglas.js es copia exacta de juegos/ajedrez/reglas.js).
// Recibe `rpc(nombre, datos)` para hablar con la base; así se prueba fuera de Supabase.
const JUGADA = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
const casilla = (t) => (+t[1] - 1) * 8 + t.charCodeAt(0) - 97;

function haz(g, j) {
  const mv = g.legales(casilla(j)).find((m) => m.hasta === casilla(j.slice(2)) && (m.corona || "").toLowerCase() === (j[4] || ""));
  if (mv) g.mover(mv);
  return !!mv;
}
// ¿a este lado le queda con qué dar mate?
function puede(g, lado) {
  const f = g.tablero.filter((p) => p && p.toUpperCase() !== "K" && (p === p.toUpperCase()) === (lado === "w")).map((p) => p.toUpperCase());
  return f.some((p) => "PRQ".includes(p)) || f.length > 1;
}

export async function mover(d, rpc, Ajedrez) {
  const { codigo, llave, partida, n, jugada } = d || {};
  if (typeof codigo !== "string" || !/^[A-Z2-9]{8}$/.test(codigo) || typeof llave !== "string" || !/^[0-9a-f]{64}$/.test(llave) ||
    !Number.isInteger(partida) || !Number.isInteger(n) || typeof jugada !== "string" || !JUGADA.test(jugada)) return { ok: false, error: "datos" };
  const s = await rpc("ajedrez_srv_leer", { p_codigo: codigo, p_llave: llave });
  if (!s.ok) return s;
  const hechas = s.jugadas ? s.jugadas.split(" ") : [];
  // si ya no es el momento (llegó dos veces, se acabó el tiempo…), la base devuelve cómo está todo sin anotar nada
  let datos = { p_fin: "", p_ganador: "", p_puede_w: true, p_puede_b: true };
  if (s.estado === "jugando" && s.partida === partida && hechas.length === n) {
    const g = Ajedrez.nuevo();
    for (const j of hechas) if (!haz(g, j)) return { ok: false, error: "partida" };
    if (g.turno !== s.lado) return { ok: false, error: "turno" };
    if (!haz(g, jugada)) return { ok: false, error: "ilegal" };
    const e = g.estado();
    datos = { p_fin: e.fin || "", p_ganador: e.ganador || "", p_puede_w: puede(g, "w"), p_puede_b: puede(g, "b") };
  }
  return rpc("ajedrez_srv_anotar", { p_codigo: codigo, p_llave: llave, p_partida: s.partida === partida ? partida : -1, p_n: hechas.length === n ? n : -1, p_jugada: jugada, ...datos });
}
