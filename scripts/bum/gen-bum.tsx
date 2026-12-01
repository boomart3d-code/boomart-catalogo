// Exporta a Bum R1 (componente oficial ImpresoraRoja) como SVG estático para la web.
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import fs from "node:fs";
import { ImpresoraRoja } from "D:/CLAUDE CODE/video-tools/boomart-videos/src/personaje/PersonajeRoja";
import { POSES, EXPR, GOLD } from "D:/CLAUDE CODE/video-tools/boomart-videos/src/personaje/ImpresoraPiloto";
const est = (o: any) => {
  const expr = o.expr ?? "happy";
  return { ang: POSES.idle, expr, mira: [0, 0], boca: 0, parp: 0, lvl: 0.3, hop: 0, shake: 0, imprimiendo: false, progreso: 1, terminado: true,
    pieza: "estrella", x: 500, suelo: 1000, escala: 1, carrete: GOLD, f: 40, ...o, e: EXPR[expr] };
};
const variantes: Record<string, any> = {
  "bum-saluda":     { expr: "happy", ang: POSES.wave, boca: 2, pieza: "estrella" },
  "bum-imprime":    { expr: "proud", ang: POSES.idle, imprimiendo: true, progreso: 0.58, terminado: false, pieza: "estrella", f: 46 },
  "bum-emocionado": { expr: "estrellas", ang: POSES.celebrate, boca: 2, pieza: "estrella" },
  "bum-curioso":    { expr: "curioso", ang: POSES.pointUp, mira: [0.4, -0.2], pieza: "cascanueces", terminado: false, progreso: 0 },
  "bum-orgulloso":  { expr: "proud", ang: POSES.jarras, pieza: "cascanueces" },
  "bum-3am":        { expr: "sleepy", ang: POSES.limp, pieza: "estrella", terminado: false, progreso: 0.2 },
};
for (const [nombre, o] of Object.entries(variantes)) {
  const g = renderToStaticMarkup(<ImpresoraRoja s={est({ uid: nombre.replace("bum-", "b"), ...o })} />);
  fs.writeFileSync(`out/${nombre}.svg`, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1100">${g}</svg>`);
  console.log(nombre, g.length);
}
