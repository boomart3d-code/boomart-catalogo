"""Viste a Bum R1 para Año Nuevo 2027 (accesorios pedidos por Adrián, 31-dic-2026).

No redibuja al personaje: inserta gorrito y lentes 2027 dentro del grupo
del cuerpo (así se mueven con él) y guarda copias en assets/anio-nuevo/bum/.
Sin collar de flores: Adrián lo probó y de lejos parecía una cadena de oro. Uso:
    python scripts/bum/vestir-anio-nuevo.py
"""
import json, math, pathlib

RAIZ = pathlib.Path(__file__).resolve().parents[2]
ORIGEN, DESTINO = RAIZ / "assets/bum", RAIZ / "assets/anio-nuevo/bum"
N = "#1b1b1b"
MARCA = '<circle cx="-222" cy="-425" r="13"'  # hombro: los brazos quedan delante


def gorro():
    puntos = "".join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="#FFF6E0"/>' for x, y, r in [(-38, -26, 9), (6, -42, 9), (44, -22, 9), (-14, -88, 8), (24, -98, 8), (2, -140, 6)])
    flecos = "".join(f'<path d="M0 -196 Q{dx * .5:.0f} {-196 + dy - 16} {dx} {-196 + dy}" fill="none" stroke="{c}" stroke-width="8" stroke-linecap="round"/>'
                     for dx, dy, c in [(-44, -4, "#FFD21F"), (-26, -34, "#E1132F"), (2, -46, "#FFD21F"), (30, -32, "#5B8DEF"), (46, -2, "#FFD21F")])
    return (f'<g transform="translate(78,-688) rotate(12)">{flecos}'
            f'<path d="M-76 0 L0 -192 L76 0 Q0 24 -76 0 Z" fill="#2B57B8" stroke="{N}" stroke-width="10" stroke-linejoin="round"/>'
            f'<path d="M-47 -73 L-29 -118 L56 -50 L70 -15 Z" fill="#FFD21F" opacity=".95"/>{puntos}'
            f'<path d="M-76 0 L0 -192 L76 0" fill="none" stroke="{N}" stroke-width="10" stroke-linejoin="round"/>'
            f'<path d="M-80 -2 Q0 26 80 -2" fill="none" stroke="{N}" stroke-width="30" stroke-linecap="round"/>'
            f'<path d="M-80 -2 Q0 26 80 -2" fill="none" stroke="#E1132F" stroke-width="17" stroke-linecap="round"/>'
            f'<circle cx="0" cy="-194" r="20" fill="#FFD21F" stroke="{N}" stroke-width="8"/></g>')


def lentes():
    dos = "M-17 -22 Q-15 -36 0 -36 Q18 -36 18 -20 Q18 -8 -18 34 L20 34"
    cero = "M0 -36 Q21 -36 21 0 Q21 35 0 35 Q-21 35 -21 0 Q-21 -36 0 -36 Z"
    siete = "M-20 -35 L20 -35 L-6 35"
    trazos = [("M-160 -575 L-226 -590", 0, 0), ("M160 -575 L226 -590", 0, 0), ("M-18 -590 Q0 -606 18 -590", 0, 0)]
    formas = "".join(f'<path d="{d}"/>' for d, *_ in trazos)
    formas += "".join(f'<ellipse cx="{x}" cy="-572" rx="72" ry="78"/>' for x in (-88, 88))
    num = "".join(f'<path transform="translate({x},{y}) rotate({g}) scale(1.12)" d="{d}"/>'
                  for d, x, y, g in [(dos, -126, -683, -8), (cero, -62, -692, -3), (dos, 56, -692, 3), (siete, 120, -683, 8)])
    base = 'fill="none" stroke-linecap="round" stroke-linejoin="round"'
    brillos = "".join(f'<circle cx="{88 * s + math.cos(a) * 72:.0f}" cy="{-572 + math.sin(a) * 78:.0f}" r="3.4" fill="#fff"/>' for s in (-1, 1) for a in (2.6, 3.4, 5.4, .5, 1.6))
    return (f'<g {base} stroke="{N}" stroke-width="27">{formas}</g><g {base} stroke="#FFC61A" stroke-width="14">{formas}</g>{brillos}'
            f'<g {base} stroke="{N}" stroke-width="29">{num}</g><g {base} stroke="#FFE14A" stroke-width="15">{num}</g>')


def vestir(svg):
    assert svg.count(MARCA) == 1, svg.count(MARCA)
    return svg.replace(MARCA, gorro() + lentes() + MARCA)


for f in sorted(ORIGEN.glob("*.svg")):
    s = f.read_text(encoding="utf-8")
    cab = s[:s.index(">")]
    x, y, w, h = map(float, cab.split('viewBox="')[1].split('"')[0].split())
    tope = min(y, -946)
    s = s.replace(cab, f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x:g} {tope:g} {w:g} {h + y - tope:g}"', 1)
    (DESTINO / f.name).write_text(vestir(s), encoding="utf-8", newline="\n")
d = json.loads((ORIGEN / "bum-anim.json").read_text(encoding="utf-8"))
for t in d["tramos"]:
    t["base"] = vestir(t["base"])
(DESTINO / "bum-anim.json").write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")), encoding="utf-8", newline="\n")
print("listo", sorted(p.name for p in DESTINO.iterdir()))
