// CUERPOS: personajes esculpidos (modelo-*.js) con la misma puerta de entrada que las figuras dibujadas por código.
// Un personaje sin modelo sigue usando su figura de siempre, así se pueden ir sumando de a uno.
window.CUERPOS = async function (T, F, I) {
  const { min, max, exp, random, sin, PI } = Math, V = (x, y, z) => new T.Vector3(x, y, z), M = window.MODELOS || {}, listos = {}, texturas = [];
  const imagen = (src, color) => new Promise((ok, mal) => { const i = new Image(); i.onload = () => { const t = new T.Texture(i); t.flipY = false; if (color) t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; t.wrapS = t.wrapT = T.RepeatWrapping; t.needsUpdate = true; texturas.push(t); ok(t); }; i.onerror = mal; i.src = src; });
  const ESC_LUZ = { arboles: 1.7, tumbas: 1.35, abadia: 1.25, aldea: 1.6, osario: 1.3, taller: 1.5 };
  const EXTRA = ["capa", "capb", "arma"];

  async function abre(n) {
    const m = M[n], bin = atob(m.datos), b = new Uint8Array(bin.length); for (let i = 0; i < b.length; i++) b[i] = bin.charCodeAt(i);
    const lee = (k, C) => new C(b.buffer, m.meta[k][0], m.meta[k][1]), g = new T.BufferGeometry(), pos = new Float32Array(lee("pos", Int16Array)).map((x) => x / 8192);
    g.setAttribute("position", new T.BufferAttribute(pos, 3)); g.setAttribute("normal", new T.BufferAttribute(lee("nor", Int8Array), 3, true)); g.setAttribute("uv", new T.BufferAttribute(lee("uv", Uint16Array), 2, true)); g.setAttribute("skinIndex", new T.BufferAttribute(lee("hue", Uint8Array), 4)); g.setAttribute("skinWeight", new T.BufferAttribute(lee("pes", Uint8Array), 4, true)); g.setIndex(new T.BufferAttribute(lee("idx", Uint16Array), 1));
    const [color, relieve, brillo] = await Promise.all([imagen(m.tex.color, true), imagen(m.tex.relieve), imagen(m.tex.brillo)]);
    const loc = m.reposo.map((a) => new T.Matrix4().fromArray(a)), glob = []; loc.forEach((x, i) => glob.push(m.padres[i] < 0 ? x.clone() : glob[m.padres[i]].clone().multiply(x)));
    const ix = Object.fromEntries(m.huesos.map((h, i) => [h, i])), en = (h) => V(0, 0, 0).setFromMatrixPosition(glob[ix[h]]);
    const mano0 = n === "cazador" || n === "cautiva" ? "LeftHand" : "RightHand"; // el arco va en la izquierda
    // huesos añadidos: capa en dos tramos y mano del arma
    const cu = en("Neck"), padres = [...m.padres, ix.Spine2, m.huesos.length, ix[mano0]], nuevos = [new T.Matrix4().makeTranslation(cu.x, cu.y - 0.02, cu.z - 0.12), new T.Matrix4().makeTranslation(cu.x, cu.y - 0.49, cu.z - 0.2)];
    let mano = new T.Matrix4(); if (m.mango) { const y = V(...m.mango.eje), z = V(...m.mango.filo), x = y.clone().cross(z); mano = new T.Matrix4().makeBasis(x, y, z).setPosition(...m.mango.en); }
    nuevos.push(glob[ix[mano0]].clone().multiply(mano)); nuevos.forEach((x, k) => { const p = padres[m.huesos.length + k]; loc.push(glob[p].clone().invert().multiply(x)); glob.push(x); });
    EXTRA.forEach((e, k) => (ix[e] = m.huesos.length + k));
    const trs = loc.map((x) => { const p = V(0, 0, 0), q = new T.Quaternion(), s = V(1, 1, 1); x.decompose(p, q, s); return { p, q }; });
    return (listos[n] = { n, m, g, color, relieve, brillo, glob, inv: glob.map((x) => x.clone().invert()), trs, padres, ix, en, cad: lee("cad", Float32Array), rot: lee("rot", Int16Array), nh: m.huesos.length, piernas: ["LeftUpLeg", "LeftLeg", "LeftFoot", "LeftToeBase", "RightUpLeg", "RightLeg", "RightFoot", "RightToeBase"].map((h) => ix[h]) });
  }

  function piel(o, compartido, tono, aura, luz = 0) {
    const m = new T.MeshStandardMaterial({ map: o.color, normalMap: o.relieve, roughnessMap: o.brillo, metalnessMap: o.brillo, roughness: 1, metalness: 0.75 }), u = compartido || { golpe: { value: 0 }, tinte: { value: new T.Color(0, 0, 0) }, ver: F.VER }, propios = { tono: { value: tono || new T.Vector4(1, 1, 1, 0) }, aura: { value: aura || V(0, 0, 0) }, propia: { value: luz } };
    m.onBeforeCompile = (s) => { Object.assign(s.uniforms, u, propios); s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform float golpe; uniform vec3 tinte, aura; uniform vec4 tono; uniform float propia;").replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, dot(diffuseColor.rgb, vec3(.35,.5,.15))*tono.rgb, tono.a);").replace("#include <emissivemap_fragment>", `totalEmissiveRadiance += golpe*vec3(.17,.03,.015);
      float filo = pow(1.-abs(dot(normalize(vNormal), normalize(vViewPosition))), 3.2); totalEmissiveRadiance += filo*(vec3(.1,.14,.21) + tinte*.8 + aura) + diffuseColor.rgb*propia;`); };
    m.customProgramCacheKey = () => "cuerpo"; m.userData.u = u; return m;
  }

  function monta(n, escala = 1) {
    const o = listos[n], hs = o.trs.map((r) => { const b = new T.Bone(); b.position.copy(r.p); b.quaternion.copy(r.q); b.quaternion._onChange(() => {}); return b; }); // nadie lee b.rotation: así no se recalcula en cada giro
    hs.forEach((b, i) => o.padres[i] >= 0 && hs[o.padres[i]].add(b));
    const mat = piel(o), esq = new T.Skeleton(hs, o.inv), dePiezas = EQ && ROPA[n], malla = dePiezas ? new T.Group() : new T.SkinnedMesh(o.g, mat); malla.add(hs[0]); if (!dePiezas) { malla.bind(esq, new T.Matrix4()); malla.castShadow = true; malla.frustumCulled = false; } malla.scale.setScalar(escala);
    return { puesto: {}, malla, h: hs, u: mat.userData.u, escala, f: random() * 6, cuerpo: o, esq, fase: random(), antes: -1, mt: 0 };
  }

  await Promise.all(Object.keys(M).map(abre));

  // ---------- Equipo esculpido: cada pieza se quita y se pone por separado ----------
  const ROPA = { // qué juego de ropa corresponde a cada nivel de botín, por clase
    verdugo: { propio: "propio", color: [0.74, 0.68, 0.64], arma: "hacha", capa: 1, medalla: 0.52, sets: [["cuero", [1.15, 1.08, 1]], ["hierro", [0.62, 0.52, 0.45]], ["hierro", [1.12, 1.16, 1.25]], ["placas", [1.35, 1.3, 1.3]]] },
    hechicera: { propio: "h_propio", color: [0.9, 0.86, 0.84], arma: "baculo", capa: 0.8, medalla: 0.42, sets: [["h_cuero", [1.15, 1.08, 1]], ["h_hierro", [0.7, 0.6, 0.54]], ["h_ritual", [0.95, 0.98, 1.05]], ["h_ritual", [1.5, 1.2, 0.82]]] },
    cazador: { propio: "c_propio", color: [0.95, 0.9, 0.86], arma: "arco", capa: 0.9, medalla: 0.48, sets: [["c_cuero", [1.05, 1.12, 0.92]], ["c_hierro", [0.68, 0.62, 0.52]], ["c_guerra", [1, 1, 1]], ["c_guerra", [1.45, 1.12, 0.85]]] } };
  const EQ = window.EQUIPO, telas = {}, geos = {}, CUERPO = ["yelmo", "armadura", "guantes", "pantalon", "botas"]; const de = {};
  for (const E of [EQ, window.EQUIPO_HECHICERA, window.EQUIPO_CAZADOR, window.ARMAS_ENEMIGOS]) if (E) { const b = atob(E.datos), crudo = new Uint8Array(b.length); for (let i = 0; i < crudo.length; i++) crudo[i] = b.charCodeAt(i); E.datos = null; for (const s in E.fig) de[s] = { m: E.fig[s], crudo }; await Promise.all(Object.entries(E.tex).map(async ([n, x]) => { const [color, relieve, brillo] = await Promise.all([imagen(x.color, true), imagen(x.relieve), imagen(x.brillo)]); telas[n] = { color, relieve, brillo }; })); }
  telas.h_cuero = telas.cuero; telas.h_hierro = telas.hierro; telas.c_cuero = telas.cuero; telas.c_hierro = telas.hierro;
  function geo(set, k) { const id = set + "|" + k; if (geos[id]) return geos[id]; const { crudo } = de[set], m = de[set].m[k], lee = (q, C) => new C(crudo.buffer, m[q][0], m[q][1]), g = new T.BufferGeometry();
    g.setAttribute("position", new T.BufferAttribute(new Float32Array(lee("pos", Int16Array)).map((x) => x / 8192), 3)); g.setAttribute("normal", new T.BufferAttribute(lee("nor", Int8Array), 3, true)); g.setAttribute("uv", new T.BufferAttribute(lee("uv", Uint16Array), 2, true)); g.setIndex(new T.BufferAttribute(lee("idx", Uint16Array), 1)); if (m.hue) { g.setAttribute("skinIndex", new T.BufferAttribute(lee("hue", Uint8Array), 4)); g.setAttribute("skinWeight", new T.BufferAttribute(lee("pes", Uint8Array), 4, true)); } return (geos[id] = g); }
  // La misma pieza, sola y centrada: para el suelo y para las casillas del equipo
  function suelta(set, k) { const id = set + "|" + k + "|s"; if (geos[id]) return geos[id]; const g = geo(set, k).clone(); g.deleteAttribute("skinIndex"); g.deleteAttribute("skinWeight"); const p = g.attributes.position; if (k === "guantes" || k === "botas") { let m = 9; for (let i = 0; i < p.count; i++) m = min(m, Math.abs(p.getX(i))); for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) - Math.sign(p.getX(i)) * (m - 0.03)); } if (k === "capa") g.rotateY(0); centra(g); return (geos[id] = g); }
  const centra = (g) => { g.computeBoundingBox(); const c = g.boundingBox.getCenter(V(0, 0, 0)), t = g.boundingBox.getSize(V(0, 0, 0)); g.translate(-c.x, -c.y, -c.z); const l = max(t.x, t.y, t.z); g.scale(1 / l, 1 / l, 1 / l); g.computeBoundingBox(); g.computeBoundingSphere(); return g; };
  const ARMAS = { arco: [["arcos", "b0", 0.94], ["arcos", "b1", 0.98], ["arcos", "b2", 1.02], ["arcos", "b3", 1.06]], baculo: [["baculos", "b0", 0.94], ["baculos", "b1", 0.97], ["baculos", "b2", 1], ["baculos", "b3", 1.03]], hacha: [["armas1", "hachaA", 0.92], ["armas1", "hachaA", 1.12], ["armas1", "hachaB", 0.92], ["armas1", "hachaB", 1.06]], maza: [["armas1", "maza", 0.86], ["armas1", "maza", 1.04], ["armas2", "martillo", 0.9], ["armas2", "martillo", 1.04]], espada: [["armas1", "espada", 0.84], ["armas1", "espada", 1.02], ["armas2", "negra", 0.88], ["armas2", "negra", 1.02]], escudo: [["armas2", "rodela", 0.84], ["armas2", "rodela", 0.98], ["armas2", "cometa", 0.86], ["armas2", "cometa", 1]] };
  const AURA = { magico: [0.03, 0.08, 0.27], raro: [0.25, 0.15, 0.03], unico: [0.34, 0.06, 0.015] };
  const TONO = { capa: { comun: [1.5, 1.35, 1.2, 0.85], magico: [0.7, 1.05, 2.3, 0.9], raro: [2.5, 1.7, 0.6, 0.85] }, amuleto: { comun: [1, 0.86, 0.72, 0.8], magico: [0.75, 0.95, 1.5, 0.8] } };
  function aspecto(i, clase) { const r = i.ranura || i.tipo, SETS = (ROPA[clase] || ROPA.verdugo).sets, n = min(3, i.nivel || 0); let q = null; if (CUERPO.includes(r)) q = [SETS[n][0], r, 1, SETS[n][1]]; else if (ARMAS[i.tipo]) q = [...ARMAS[i.tipo][n], n === 0 ? [0.95, 0.88, 0.82] : [1.25, 1.22, 1.2]]; else if (r === "capa") q = ["prendas", "capa", 1, [1, 1, 1]]; else if (r === "amuleto") q = ["prendas", "medalla", 1, [1.2, 1.2, 1.2]]; if (!q) return null;
    const c = q[3].slice(); if (i.rareza === "unico") { c[0] *= 1.25; c[1] *= 0.72; c[2] *= 0.62; } else if (i.rareza === "raro") { c[0] *= 1.12; c[2] *= 0.82; } else if (i.rareza === "magico") { c[0] *= 0.86; c[2] *= 1.16; } return { set: q[0], k: q[1], talla: q[2], color: c, tono: TONO[r]?.[i.rareza], aura: AURA[i.rareza], id: [q[0], q[1], n, i.rareza].join("|") }; }
  const tinta = (a, u, luz) => { const m = piel(telas[a.set], u, a.tono && new T.Vector4(...a.tono), a.aura && V(...a.aura), luz); m.color.setRGB(...a.color); if (a.k === "capa") { m.metalness = 0; m.side = T.DoubleSide; } return m; };
  // El anillo no sale de una lámina: se dibuja aquí con el mismo encuadre
  const tablero = {}; let matAnillo;
  function solo(i, clase) { const a = EQ && aspecto(i, clase), id = a ? a.id : [i.tipo, i.nivel, i.rareza].join("|"); if (tablero[id]) return tablero[id]; if (a) return (tablero[id] = { g: suelta(a.set, a.k), m: tinta(a, null, 0.32) });
    const J = F.H; let p; if (i.tipo === "anillo") { const metal = ["#a9683c", "#8f9299", "#d8cdb4", "#c99a35"][min(3, i.nivel)], gema = { comun: "#5a1512", magico: "#3f7dff", raro: "#ffb52e", unico: "#ff3a1c" }[i.rareza]; p = [{ geo: new T.TorusGeometry(0.3, 0.075, 10, 34), h: 0, color: metal, metal: 1, vj: 0.05 }, { geo: new T.CylinderGeometry(0.17, 0.12, 0.13, 8), h: 0, color: metal, metal: 1, en: [0, 0.36, 0] }, { geo: new T.OctahedronGeometry(0.13, 1), h: 0, color: gema, metal: 0.6, luz: 0.35, en: [0, 0.45, 0] }]; } else p = F.heroe(clase, { arma: i }, true).filter((q) => q.h === J.arma);
    return (tablero[id] = { g: centra(I.unir(p, false)), m: (matAnillo = matAnillo || I.material(true)) }); }
  F.pieza = (i, clase, talla = 1) => { const s = solo(i, clase), m = new T.Mesh(s.g, s.m); m.scale.setScalar(talla); return m; };

  let frente = {}, zurdo;
  function prepara(o, R = ROPA[o.n]) { // dónde va la medalla y la capa con cada peto, y cómo empuña la mano izquierda
    telas[R.propio] = { color: o.color, relieve: o.relieve, brillo: o.brillo }; for (const s of [R.propio, ...R.sets.map((q) => q[0])]) { const p = geo(s, "armadura").attributes.position; let a = 0, b = 0; for (let i = 0; i < p.count; i++) { const x = Math.abs(p.getX(i)), y = p.getY(i); if (x < 0.07 && y > 1.3 && y < 1.42) a = max(a, p.getZ(i)); if (x < 0.22 && y > 1.1 && y < 1.5) b = min(b, p.getZ(i)); } frente[s] = [a, b]; } if (o.n !== "verdugo") return;
    const G = o.glob[o.ix.arma], y = V(0, 0, 0).setFromMatrixColumn(G, 1), z = V(0, 0, 0).setFromMatrixColumn(G, 2), p = V(0, 0, 0).setFromMatrixPosition(G); y.x *= -1; z.x *= -1; p.x *= -1; const inv = (h, m) => o.glob[o.ix[h]].clone().invert().multiply(m);
    // el escudo se acomoda mirando la guardia: derecho y hacia el enemigo
    const f = monta("verdugo"); posa(f, 0, { vel: 0, ataque: -1, muerto: 0 }); f.malla.updateMatrixWorld(true); const W = f.h[o.ix.LeftForeArm].matrixWorld, E = V(0, 0, 0).setFromMatrixPosition(W), H = V(0, 0, 0).setFromMatrixPosition(f.h[o.ix.LeftHand].matrixWorld), d = H.clone().sub(E).normalize(), n = V(0.75, 0.1, 0.75); n.addScaledVector(d, -0.8 * n.dot(d)).normalize(); const up = V(0, 1, 0); up.addScaledVector(n, -up.dot(n)).normalize();
    zurdo = { arma: inv("LeftHand", new T.Matrix4().makeBasis(y.clone().cross(z), y, z).setPosition(p)), escudo: W.clone().invert().multiply(new T.Matrix4().makeBasis(up.clone().cross(n), up, n).setPosition(E.clone().lerp(H, 0.6).addScaledVector(n, 0.12))) }; }
  function telaCapa(o, fondo) { const ancho = ROPA[o.n].capa, id = "capa|" + ancho + fondo; if (geos[id]) return geos[id]; const g = geo("prendas", "capa").clone(), P = g.attributes.position, N = g.attributes.normal, n = P.count, si = new Uint8Array(n * 4), sw = new Float32Array(n * 4), cu = o.en("Neck"), alto = cu.y + 0.05; for (let i = 0; i < n; i++) { const x = P.getX(i), y = P.getY(i) + 0.65, z = P.getZ(i), h = max(0, (y - 1.02) / 0.28); const abre = (0.8 + 0.12 * (1 - y / 1.3)) * ancho; P.setXYZ(i, -x * abre, alto - 1.3 + y, fondo - 0.035 - z * 0.75 + x * x * 0.9 * h + (y > 1.1 ? (y - 1.1) * 0.35 : 0) - (1 - y / 1.3) * 0.05); N.setXYZ(i, -N.getX(i), N.getY(i), -N.getZ(i)); const k = max(0, min(1, (0.95 - y) / 0.3)); si[i * 4] = o.ix.capa; si[i * 4 + 1] = o.ix.capb; sw[i * 4] = 1 - k; sw[i * 4 + 1] = k; } g.setAttribute("skinIndex", new T.BufferAttribute(si, 4)); g.setAttribute("skinWeight", new T.BufferAttribute(sw, 4)); return (geos[id] = g); }
  function calza(f, lugar, a, hace) { const v = f.puesto[lugar]; if (v && v.id === a?.id) return; if (v) { v.m.removeFromParent(); v.m.material.dispose(); delete f.puesto[lugar]; } if (!a) return; const m = hace(tinta(a, f.u)); m.castShadow = true; f.puesto[lugar] = { id: a.id, m }; }
  const geoFlecha = I.unir([{ geo: new T.CylinderGeometry(0.008, 0.008, 0.8, 5).rotateX(PI / 2), h: 0, color: "#b99a6a", en: [0, 0, -0.18] }, { geo: new T.ConeGeometry(0.02, 0.07, 4).rotateX(PI / 2), h: 0, color: "#c9ced6", metal: 1, en: [0, 0, 0.25] }, { geo: new T.BoxGeometry(0.05, 0.002, 0.1), h: 0, color: "#7a2018", en: [0, 0, -0.52] }, { geo: new T.BoxGeometry(0.002, 0.05, 0.1), h: 0, color: "#c9bd9f", en: [0, 0, -0.52] }], false), matFlecha = I.material(false); const h1 = V(0, 0, 0), h2 = V(0, 0, 0), geoSoga = I.unir([...[0, 1, 2, 3].map((i) => ({ geo: new T.TorusGeometry(0.075, 0.014, 6, 18).rotateX(PI / 2).scale(1.45, 1, 0.85), h: 0, color: i % 2 ? "#8a7350" : "#6f5b3d", en: [0, i * 0.024 - 0.036, 0] })), { geo: new T.CylinderGeometry(0.014, 0.014, 0.42, 6), h: 0, color: "#7d6847", en: [0, 0.24, -0.04] }], false); F.flecha = { g: geoFlecha, m: matFlecha };
  function viste(f, eq) {
    const o = f.cuerpo, R = ROPA[o.n], h = f.h, de = (i) => i && aspecto(i, o.n), cose = (g) => (mat) => { const m = new T.SkinnedMesh(g, mat); m.bind(f.esq, new T.Matrix4()); m.frustumCulled = false; f.malla.add(m); return m; }, cuelga = (g, hueso, M, k) => (mat) => { const m = new T.Mesh(g, mat); m.matrix.copy(M).scale(V(k, k, k)); m.matrixAutoUpdate = false; h[o.ix[hueso]].add(m); return m; };
    CUERPO.forEach((k) => { const a = de(eq[k]) || { set: R.propio, k, color: R.color, id: "propio" }; calza(f, k, a, cose(geo(a.set, k))); }); const [al, atras] = frente[eq.armadura ? de(eq.armadura).set : R.propio];
    let a = de(eq.arma || { tipo: R.arma, nivel: 0, rareza: "comun" }); calza(f, "arma", a, cuelga(geo(a.set, a.k), "arma", new T.Matrix4(), a.talla)); if (o.n === "cazador" && !f.flecha) { f.flecha = new T.Mesh(geoFlecha, matFlecha); f.flecha.visible = false; h[o.ix.arma].add(f.flecha); } a = de(eq.zurda); calza(f, "zurda", a, a && cuelga(geo(a.set, a.k), eq.zurda.tipo === "escudo" ? "LeftForeArm" : "LeftHand", eq.zurda.tipo === "escudo" ? zurdo.escudo : zurdo.arma, a.talla));
    a = de(eq.capa); if (a) a.id += atras; calza(f, "capa", a, a && cose(telaCapa(o, atras))); a = de(eq.amuleto); if (a) a.id += al; calza(f, "amuleto", a, a && cuelga(geo("prendas", "medalla"), "Spine2", o.glob[o.ix.Spine2].clone().invert().multiply(new T.Matrix4().makeTranslation(-0.02, 1.35, al + 0.022)), R.medalla));
  }

  // ---------- Movimiento ----------
  const A = [], B = [], cadA = V(0, 0, 0), cadB = V(0, 0, 0); for (let i = 0; i < 30; i++) { A.push(new T.Quaternion()); B.push(new T.Quaternion()); }
  const q1 = new T.Quaternion(), q2 = new T.Quaternion(), q3 = new T.Quaternion(), eu = new T.Euler();
  function saca(o, nombre, t, Q, C, vuelve) { const c = o.m.clips[nombre]; let u = (t / c.d) * (c.n - 1); if (vuelve === 1) u = ((u % (c.n - 1)) + c.n - 1) % (c.n - 1); else if (vuelve === 2) { const l = 2 * (c.n - 1); u = ((u % l) + l) % l; if (u > c.n - 1) u = l - u; } else u = max(0, min(c.n - 1, u));
    const a = min(c.n - 2, u | 0), k = u - a, i0 = (c.i + a) * o.nh * 4, i1 = i0 + o.nh * 4, R = o.rot; for (let h = 0; h < o.nh; h++) { const x = i0 + h * 4, y = i1 + h * 4, s = 1 / 32767; Q[h].set((R[x] + (R[y] - R[x]) * k) * s, (R[x + 1] + (R[y + 1] - R[x + 1]) * k) * s, (R[x + 2] + (R[y + 2] - R[x + 2]) * k) * s, (R[x + 3] + (R[y + 3] - R[x + 3]) * k) * s).normalize(); }
    const c0 = (c.i + a) * 3, D = o.cad; C.set(D[c0] + (D[c0 + 3] - D[c0]) * k, D[c0 + 1] + (D[c0 + 4] - D[c0 + 1]) * k, D[c0 + 2] + (D[c0 + 5] - D[c0 + 2]) * k); }
  const mezcla = (n, k, solo) => { if (solo) solo.forEach((h) => A[h].slerp(B[h], k)); else { for (let h = 0; h < n; h++) A[h].slerp(B[h], k); cadA.lerp(cadB, k); } };

  function posa(f, t, e) {
    const o = f.cuerpo, c = o.m.clips, n = o.nh, v = e.vel, a = e.ataque; let dt = t - f.mt, dur = 13; f.mt = t; const corta = dt < 0 || dt > 0.4; if (corta) dt = 0.016;
    f.fase += dt * (c.reposo ? 0 : 0.34) + (dt * v * (e.paso || 9)) / (PI * 2) * (c.reposo ? 1 : 0.42); f.malla.rotation.x = f.malla.rotation.z = 0;
    if (e.muerto > 0) { if (!f.cae) f.cae = c.muerteB && random() < 0.5 ? "muerteB" : "muerteA"; saca(o, f.cae, e.muerto * 1.25, A, cadA); dur = 16; }
    else if (e.rueda >= 0 && c.rueda) { saca(o, "rueda", e.rueda * c.rueda.d, A, cadA); dur = 60; }
    else { f.cae = null;
      if (o.n === "cautiva") { if (f.puesto.arma) f.puesto.arma.m.visible = !e.cautiva; if (e.cautiva && !f.soga) { f.soga = new T.Mesh(geoSoga, matFlecha); f.malla.add(f.soga); } if (f.soga) { f.soga.visible = !!e.cautiva; if (e.cautiva) { f.malla.updateMatrixWorld(true); h1.setFromMatrixPosition(f.h[o.ix.LeftHand].matrixWorld); h2.setFromMatrixPosition(f.h[o.ix.RightHand].matrixWorld); f.soga.position.copy(f.malla.worldToLocal(h1.add(h2).multiplyScalar(0.5))).y -= 0.03; } } }
      if (e.cautiva && c.atada) saca(o, "atada", t * 0.7, A, cadA, 2);
      else if (e.porte) saca(o, "porte", t * 0.5, A, cadA, 2);
      else if (c.reposo) { saca(o, "reposo", t * 0.35, A, cadA, 2); if (v > 0.02) { saca(o, "anda", f.fase * c.anda.d, B, cadB, 1); mezcla(n, min(1, v)); } }
      else saca(o, "anda", (f.fase * c.anda.d) / 2.4, A, cadA, 1);
      if (a >= 0) { if (f.antes < 0 || a < f.antes) f.turno = !f.turno; const g = e.gesto && c[e.gesto] ? e.gesto : e.gesto === "conjuro" && c.alza ? "alza" : e.gesto === "giro" ? "golpeB" : f.turno ? "golpeA" : "golpeB", k = c[g], u = e.gesto === "giro" ? 0.3 + a * 0.35 : a < 0.45 ? (a / 0.45) * k.g : k.g + ((a - 0.45) / 0.55) * (1 - k.g); saca(o, g, u * k.d, B, cadB); const w = min(1, a / 0.1, (1 - a) / 0.16), corre = min(1, v) * 0.8; if (corre > 0.05) o.piernas.forEach((h) => B[h].slerp(A[h], corre)); cadB.lerp(cadA, corre); mezcla(n, w); dur = 34; if (e.gesto === "giro") { q1.setFromEuler(eu.set(0, -a * PI * 2, 0)); f.giro = true; } }
    }
    if (o.n === "cazador") { const w = a >= 0 && e.gesto === "conjuro" ? min(1, a / 0.2, (1 - a) / 0.3) : 0; if (w) for (const k of ["Spine", "Spine1", "Spine2"]) A[o.ix[k]].multiply(q2.setFromEuler(eu.set(-0.3 * w, 0, 0))); if (f.flecha) f.flecha.visible = a > 0.04 && a < 0.45 && !(e.rueda >= 0); }
    f.antes = a; const s = corta ? 1 : 1 - exp(-dt * dur), h = f.h; for (let i = 0; i < n; i++) h[i].quaternion.slerp(A[i], i === 0 && f.giro ? 1 : s); h[0].position.lerp(cadA, s);
    if (f.giro) { if (a >= 0) { h[0].quaternion.premultiply(q1); } else f.giro = false; }
    if (o.n === "hechicera" || o.n === "acolito") { // el báculo se sostiene derecho en la mano y se inclina hacia el enemigo al lanzar
      let x = 0.1 + v * 0.35, z = 0.1 - v * 0.05; if (e.muerto > 0) x = min(1.5, 0.1 + e.muerto * 2.4); else if (a >= 0 && e.gesto !== "giro") { const alza = e.gesto === "conjuro", ida = a < 0.45 ? a / 0.45 : max(0, 1 - (a - 0.6) / 0.4); x = alza ? 0.1 - 0.25 * min(1, ida) : a < 0.3 ? 0.1 - a * 1.3 : 0.1 + 0.85 * min(1, ida * 1.1); }
      f.inc = f.inc === undefined ? x : f.inc + (x - f.inc) * (corta ? 1 : 1 - exp(-dt * 16)); q2.identity(); for (let b = o.ix.RightHand; b >= 0; b = o.padres[b]) q2.premultiply(h[b].quaternion); h[o.ix.arma].quaternion.copy(q2.invert()).multiply(q3.setFromEuler(eu.set(f.inc, 0, z))); }
    if (o.n === "sepulturero" || o.n === "bruto") { // la muñeca acompaña el golpe: la hoja termina contra el suelo
      const g = a >= 0 && !(e.muerto > 0) && e.gesto !== "conjuro" ? max(0, min(1, (a - 0.3) / 0.14)) * max(0, min(1, (0.95 - a) / 0.3)) : 0; h[o.ix.arma].quaternion.copy(o.trs[o.ix.arma].q).multiply(q2.setFromEuler(eu.set(g * (o.n === "bruto" ? 0.9 : 1.35), 0, 0))); }
    if (f.puesto.capa) { h[n].rotation.set(0.06 + v * 0.45 + sin(t * 2.3) * 0.03, 0, 0); h[n + 1].rotation.set(0.05 + v * 0.35 + sin(t * 2.3 - 0.8) * 0.06, 0, 0); }
  }

  // ---------- Escenario esculpido: cada objeto reemplaza al dibujado por código que lleva su nombre ----------
  const ES = window.ESCENARIO, { siembra, suelta: sueltaVieja } = F, hojas = {}, objs = {};
  if (ES) { const b = atob(ES.datos), crudo = new Uint8Array(b.length); for (let i = 0; i < crudo.length; i++) crudo[i] = b.charCodeAt(i); ES.datos = null;
    await Promise.all(Object.entries(ES.tex).map(async ([n, x]) => { const [map, normalMap, br] = await Promise.all([imagen(x.color, true), imagen(x.relieve), imagen(x.brillo)]), m = new T.MeshStandardMaterial({ map, normalMap, roughnessMap: br, metalnessMap: br, roughness: 1, metalness: 0.6 }); m.color.setScalar(ESC_LUZ[n] || 1.25);
      m.onBeforeCompile = (s) => { s.uniforms.ver = F.VER; s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform vec4 ver;").replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>
        if (vViewPosition.z < ver.w) { float dd = distance(gl_FragCoord.xy, ver.xy) / ver.z; if (dd < 1. && mod(gl_FragCoord.x + gl_FragCoord.y * 2., 5.) > dd * dd * 5.) discard; }`).replace("#include <emissivemap_fragment>", "float filo = pow(1.-abs(dot(normalize(vNormal), normalize(vViewPosition))), 2.6); totalEmissiveRadiance += filo*vec3(.045,.065,.1);"); }; m.customProgramCacheKey = () => "escenario"; hojas[n] = m; }));
    for (const n in ES.fig) { const f = ES.fig[n], lee = (q, C) => new C(crudo.buffer, f[q][0], f[q][1]), g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(new Float32Array(lee("pos", Int16Array)).map((x) => (x / 8192) * f.k), 3)); g.setAttribute("normal", new T.BufferAttribute(lee("nor", Int8Array), 3, true)); g.setAttribute("uv", new T.BufferAttribute(lee("uv", Uint16Array), 2, true)); g.setIndex(new T.BufferAttribute(lee("idx", Uint16Array), 1)); objs[n] = { g, m: hojas[f.hoja] }; } }
  if (objs.ataud) { const g = objs.ataud.g.clone().rotateX(-PI / 2); g.computeBoundingBox(); g.translate(0, -g.boundingBox.min.y, -(g.boundingBox.max.z + g.boundingBox.min.z) / 2); objs.tendido = { g, m: objs.ataud.m }; }
  F.siembra = (n, lista, s) => { const o = objs[n]; if (!o) return siembra(n, lista, s); const m = new T.InstancedMesh(o.g, o.m, lista.length), M = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), c = new T.Color(); lista.forEach(([x, z, r = 0, k = 1, inc = 0], i) => { m.setMatrixAt(i, M.compose(V(x, 0, z), q.setFromEuler(e.set(inc, r, inc * 0.7)), V(k, k, k))); const l = 0.82 + ((i * 37) % 10) * 0.036; m.setColorAt(i, c.setRGB(l, l * 0.985, l * 0.96)); }); m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); return m; };
  F.suelta = (n, s) => { const o = objs[n]; if (!o) return sueltaVieja(n, s); const m = new T.Mesh(o.g, o.m); m.castShadow = m.receiveShadow = true; return m; }; F.objs = objs;

  const { monstruo, posa: posaVieja, montar, heroe } = F;
  F.texturas = texturas; F.posa = (f, t, e) => (f.cuerpo ? posa(f, t, e) : posaVieja(f, t, e));
  const PIEL = { fallido: ["cadaver", [1.75, 1.5, 1.32]] }; Object.assign(F.ESC, { fallido: 0.98, costurera: 1.62 }); // variantes de un mismo cuerpo
  // Lo que lleva cada enemigo en la mano: juego, pieza, talla y color
  const LLEVA = { esqueleto: ["enemigos", "espada", 1, [1.15, 1.1, 1.05]], bruto: ["enemigos", "cuchilla", 0.95, [1.1, 1.05, 1.05]], acolito: ["enemigos", "cayado", 1, [1.25, 1.2, 1.15]], sepulturero: ["enemigos", "pala", 0.95, [1.15, 1.1, 1.05]], cautiva: ["arcos", "b0", 0.92, [1, 0.92, 0.85]] };
  const LUZ = { esqueleto: 1.7, desollado: 1.45, acolito: 2.1, bruto: 1.15, sepulturero: 1.6, cautiva: 1.3 };
  function arma(f, n) { const q = LLEVA[n]; if (!q || !de[q[0]]) return; const pon = (set, k, lugar, hueso, M, talla, color) => { const mat = piel(telas[set], f.u); mat.color.setRGB(...color); const m = new T.Mesh(geo(set, k), mat); m.matrix.copy(M).scale(V(talla, talla, talla)); m.matrixAutoUpdate = false; m.castShadow = true; f.h[f.cuerpo.ix[hueso]].add(m); f.puesto[lugar] = { id: k, m }; }; pon(q[0], q[1], "arma", "arma", new T.Matrix4(), q[2], q[3]); if (n === "esqueleto" && zurdo && random() < 0.5) pon("armas2", "rodela", "zurda", "LeftForeArm", zurdo.escudo, 0.72, [0.7, 0.6, 0.52]); }
  F.monstruo = (t, k = 1) => { const [n, p] = PIEL[t] || [t, [1, 1, 1]]; if (!listos[n]) return monstruo(t, k); const f = monta(n, F.ESC[t] * k); f.tipo = t; const c = n === "costurera" ? 1.25 : (LUZ[n] || 1) * (n === "sepulturero" || n === "cautiva" ? 1 : 0.8 + random() * 0.35); arma(f, n); f.malla.material.color.setRGB(c * p[0], c * p[1] * (0.94 + random() * 0.1), c * p[2] * (0.86 + random() * 0.14)); return f; };
  F.personaje = (clase, eq, k) => { if (!listos[clase]) return montar(heroe(clase, eq), k); const f = monta(clase, k); viste(f, eq); return f; }; if (EQ) Object.keys(ROPA).forEach((n) => listos[n] && prepara(listos[n]));
  F.cambia = (f, clase, eq) => { if (f.cuerpo) return viste(f, eq); f.malla.geometry.dispose(); f.malla.geometry = heroe(clase, eq); };
  F.suelta1 = (f) => { if (f.cuerpo) { Object.values(f.puesto).forEach((q) => q.m.material.dispose()); } else f.malla.geometry.dispose(); };
  return F;
};
