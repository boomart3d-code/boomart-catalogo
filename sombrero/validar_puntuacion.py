# -*- coding: utf-8 -*-
"""Valida la puntuación del test «El Sombrero de Bum» (sombrero/preguntas.json) con personas simuladas.
Misma regla que sombrero/sombrero.js: +2 a la casa de la opción, +1 a su casa vecina («s»), +peso a la casa pedida al oído;
gana la mayor suma; empate → la casa pedida si está empatada; luego la que más veces se eligió como principal; luego sorteo.
Comprueba: (1) equilibrio (cada casa con el mismo puntaje posible), (2) gente que responde al azar → ~25 % por casa,
(3) personas con una casa clara (con ruido) → el test acierta, (4) personas mezcla de dos casas → sale una de las dos.
Uso: python -I sombrero/validar_puntuacion.py"""
import json
import random
from collections import Counter
from pathlib import Path

Q = json.loads((Path(__file__).parent / "preguntas.json").read_text(encoding="utf-8"))
CASAS = "GHRS"
PREG = Q["preguntas"]
PEDIDO = Q["pedido"]


def puntuar(elecciones, pedido, rnd):
    pts = Counter({c: 0 for c in CASAS})
    prim = Counter()
    for q, i in zip(PREG, elecciones):
        o = q["opciones"][i]
        pts[o["c"]] += 2
        prim[o["c"]] += 1
        if o.get("s"):
            pts[o["s"]] += 1
    if pedido:
        pts[pedido] += PEDIDO["peso"]
    top = max(pts.values())
    emp = [c for c in CASAS if pts[c] == top]
    if len(emp) > 1 and pedido in emp:
        return pedido, pts
    if len(emp) > 1:
        m = max(prim[c] for c in emp)
        emp = [c for c in emp if prim[c] == m]
    return (emp[0] if len(emp) == 1 else rnd.choice(emp)), pts


def idx(q, casa):
    return next(i for i, o in enumerate(q["opciones"]) if o["c"] == casa)


def persona(casas_peso, p_coherente, pide, rnd):
    """casas_peso: {casa: peso} de su personalidad; con prob p_coherente responde según ella, si no al azar."""
    el = []
    for q in PREG:
        if rnd.random() < p_coherente:
            c = rnd.choices(list(casas_peso), weights=list(casas_peso.values()))[0]
            el.append(idx(q, c))
        else:
            el.append(rnd.randrange(len(q["opciones"])))
    return el, pide


rnd = random.Random(22)
# 1) equilibrio
prin = Counter(o["c"] for q in PREG for o in q["opciones"])
sec = Counter(o["s"] for q in PREG for o in q["opciones"] if o.get("s"))
print("principal por casa:", dict(prin), "| vecina (+1) por casa:", dict(sec))
for q in PREG:
    assert sorted(o["c"] for o in q["opciones"]) == list(CASAS), q["id"]

# 2) al azar (sin pedido y con pedido al azar)
for etiqueta, con_pedido in [("al azar, sin pedido", False), ("al azar, pedido al azar", True)]:
    res = Counter(puntuar([rnd.randrange(4) for _ in PREG], rnd.choice(list(CASAS) + [None]) if con_pedido else None, rnd)[0] for _ in range(40000))
    print(f"{etiqueta}: " + ", ".join(f"{c} {100 * res[c] / 40000:.1f} %" for c in CASAS))

# 3) casa clara con ruido
for p in (0.8, 0.65, 0.5):
    for pide_prob in (0.0, 0.8):
        aciertos = Counter()
        for c in CASAS:
            for _ in range(5000):
                el, _ = persona({c: 1}, p, None, rnd)
                pide = c if rnd.random() < pide_prob else None
                if puntuar(el, pide, rnd)[0] == c:
                    aciertos[c] += 1
        print(f"casa clara, coherencia {int(p * 100)} %, pide su casa {int(pide_prob * 100)} %: " + ", ".join(f"{c} {aciertos[c] / 50:.1f} %" for c in CASAS))

# 4) mezcla de dos casas (60/40): ¿sale una de las dos? y ¿cuál gana?
for a, b in [("G", "S"), ("R", "S"), ("H", "G"), ("R", "H"), ("G", "R"), ("H", "S")]:
    r = Counter()
    for _ in range(6000):
        el, _ = persona({a: 0.6, b: 0.4}, 0.8, None, rnd)
        r[puntuar(el, None, rnd)[0]] += 1
    print(f"mezcla {a}60/{b}40: {a} {r[a] / 60:.1f} %, {b} {r[b] / 60:.1f} %, otras {(6000 - r[a] - r[b]) / 60:.1f} %")
# 5) mezcla 50/50 que pide la segunda casa: ¿el pedido inclina?
for a, b in [("G", "R"), ("S", "R"), ("H", "G")]:
    r = Counter()
    for _ in range(6000):
        el, _ = persona({a: 0.5, b: 0.5}, 0.85, None, rnd)
        r[puntuar(el, b, rnd)[0]] += 1
    print(f"mezcla {a}50/{b}50 que pide {b}: {b} {r[b] / 60:.1f} %, {a} {r[a] / 60:.1f} %")


# 5) modos de 4, 7 y 11 preguntas (28-dic): certeza que se muestra al elegir y peso del pedido en cada modo
print("\n--- modos (elige cuántas preguntas) ---")
P_ID = {q["id"]: q for q in PREG}
for nombre_modo, m in Q["modos"].items():
    qs = [P_ID[i] for i in m["preguntas"]]
    sec_m = Counter(o["s"] for q in qs for o in q["opciones"] if o.get("s"))
    aciertos = []
    for casa in CASAS:
        ok = 0
        for _ in range(3000):
            el = [idx(q, casa) if rnd.random() < .65 else rnd.randrange(4) for q in qs]
            pts, prim = Counter({c: 0 for c in CASAS}), Counter()
            for q, i in zip(qs, el):
                o = q["opciones"][i]; pts[o["c"]] += 2; prim[o["c"]] += 1
                if o.get("s"): pts[o["s"]] += 1
            emp = [c for c in CASAS if pts[c] == max(pts.values())]          # mismo desempate que la página
            if len(emp) > 1:
                mx = max(prim[c] for c in emp); emp = [c for c in emp if prim[c] == mx]
            ok += (emp[0] if len(emp) == 1 else rnd.choice(emp)) == casa
        aciertos.append(100 * ok / 3000)
    print(f"{nombre_modo:9s} {len(qs):2d} preguntas · vecina por casa {dict(sec_m)} · acierto (casa clara 65 %) aprox. {sum(aciertos) / 4:.0f} % "
          f"(se muestra {m['certeza']} %) · peso del pedido {m['peso']}")

