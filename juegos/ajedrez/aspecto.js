/* Aspecto del ajedrez: los tableros y los estilos de fichas para escoger. Todos los dibujos planos son propios.
   Aspecto.ficha(estilo, pieza, casa) devuelve la imagen; las «mágicas» de siempre son fotos y las pone ajedrez.js. */
(function (raiz) {
  "use strict";
  const TINTE = { gryffindor: "#cf2233", hufflepuff: "#edb51c", ravenclaw: "#2f74d8", slytherin: "#1f9150" };
  // tablero: [nombre, casilla clara, casilla oscura, marco]; «casa» es el tablero ilustrado de tu casa
  const TABLEROS = {
    casa: ["De tu casa"], torneo: ["Torneo", "#eef0d2", "#6f9553", "#3c5230"], madera: ["Madera", "#f0d6ab", "#a8683c", "#55301a"], cielo: ["Cielo", "#e4f0fb", "#5b8fc7", "#234a78"],
    contraste: ["Alto contraste", "#ffffff", "#5a5a5a", "#000000"], noche: ["Noche", "#8e86c4", "#3a3168", "#191233"], caramelo: ["Caramelo", "#ffe6f1", "#e889b6", "#9c3a6c"], pergamino: ["Pergamino", "#fbf3dc", "#cdb58a", "#7a5f38"],
  };
  const ESTILOS = { magicas: "Mágicas", magicas2d: "Mágicas 2D", clasicas: "Clásicas", torneo: "Torneo", neon: "Neón", caritas: "Caritas" };

  // ---------- clásicas, torneo y neón: siluetas sobre 100 x 100 ----------
  const bola = (x, y, r) => '<circle cx="' + x + '" cy="' + y + '" r="' + r + '"/>';
  const FORMA = {
    p: ['<path d="M41 47h18c0 11 4 19 12 27H29c8-8 12-16 12-27z"/><rect x="34" y="42" width="32" height="8" rx="4"/>' + bola(50, 28, 14.5), ""],
    r: ['<path d="M33 40h34l3 34H30z"/><path d="M25 15h12v9h7v-9h12v9h7v-9h12v19l-7 8H32l-7-8z"/>', '<path d="M34 42h32M32 66h36"/>'],
    n: ['<path d="M31 74c-1-15 17-19 18-31-6 5-12 4-17 9-5 5-14 3-14-5 0-7 9-12 12-20 2-6 6-9 11-11l1-9 9 7c20 2 29 24 26 60z"/>', '<path d="M58 22c8 8 11 24 9 44"/>', bola(39, 28, 3.6)],
    b: ['<path d="M42 56h16c1 8 5 13 10 18H32c5-5 9-10 10-18z"/><path d="M50 14c13 11 19 25 11 36H39c-8-11-2-25 11-36z"/><rect x="33" y="49" width="34" height="8" rx="4"/>' + bola(50, 10, 6), '<path d="M53 34l8-10"/>'],
    q: ['<path d="M27 74L13 33l19 15 1-27 13 24 4-29 4 29 13-24 1 27 19-15-14 41z"/>' + bola(12, 30, 6) + bola(32, 18, 6) + bola(50, 13, 6.5) + bola(68, 18, 6) + bola(88, 30, 6), '<path d="M26 63c15-5 33-5 48 0"/>'],
    k: ['<path d="M50 41c9-17 37-13 34 9-2 11-10 14-12 24H28c-2-10-10-13-12-24-3-22 25-26 34-9z"/><path d="M45.5 5h9v8h8v9h-8v15h-9V22h-8v-9h8z"/>', '<path d="M50 43v20M27 64c15-5 31-5 46 0"/>'],
  };
  const BASE = '<rect x="20" y="74" width="60" height="16" rx="6"/>';
  const capa = (at, x) => "<g " + at + ">" + x + "</g>";
  const lienzo = (x) => '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 100 100" stroke-linejoin="round" stroke-linecap="round">' + x + "</svg>";
  function silueta(estilo, p, banda) {
    const w = p === p.toUpperCase(), [cuerpo, trazo, ojo] = FORMA[p.toLowerCase()];
    if (estilo === "neon") {
      const n = w ? "#5ff4ff" : "#ff5fc4";
      return lienzo(capa('fill="#0b0818" stroke="' + n + '" stroke-width="9" opacity=".35"', cuerpo + BASE) + capa('fill="#0b0818" stroke="' + n + '" stroke-width="4.5"', cuerpo + BASE) +
        capa('fill="none" stroke="' + n + '" stroke-width="3.5"', trazo) + (ojo ? capa('fill="' + n + '"', ojo) : ""));
    }
    if (estilo === "torneo") {
      const f = w ? "#ffffff" : "#111111", l = w ? "#17111f" : "#ffffff";
      return lienzo(capa('fill="none" stroke="' + l + '" stroke-width="9"', cuerpo + BASE) + capa('fill="' + f + '" stroke="' + f + '" stroke-width="1"', cuerpo + BASE) +
        capa('fill="none" stroke="' + l + '" stroke-width="4"', trazo) + (ojo ? capa('fill="' + l + '"', ojo) : ""));
    }
    const tinta = w ? "#fff9e8" : "#211a30", linea = w ? "#17111f" : "#fff1cf";
    return lienzo(capa('fill="none" stroke="' + (w ? "#fff9e8" : "#120d1b") + '" stroke-width="10"', cuerpo + BASE) + capa('fill="' + tinta + '" stroke="' + linea + '" stroke-width="5"', cuerpo) +
      capa('fill="none" stroke="' + linea + '" stroke-width="4"', trazo) + (ojo ? capa('fill="' + linea + '"', ojo) : "") + capa('fill="' + banda + '" stroke="' + linea + '" stroke-width="5"', BASE));
  }

  // ---------- caritas y mágicas 2D: figuras sobre 200 x 200, con un halo que las separa del tablero ----------
  const L = "#1a1230";
  const marco = (s, w) => `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="-6 -8 212 206" stroke-linejoin="round" stroke-linecap="round"><filter id="h" x="-10%" y="-10%" width="120%" height="120%"><feFlood flood-color="${w ? L : "#fff3d6"}" result="c"/><feMorphology in="SourceAlpha" operator="dilate" radius="${w ? 1 : 5}" result="g"/><feComposite in="c" in2="g" operator="in" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter><g filter="url(#h)">${s}</g></svg>`;
  function carita(P,banda){
   const w=P===P.toUpperCase(), k=P.toLowerCase(), f=w?"#fff6df":"#54457f", so=w?"#ecd9b0":"#3b2f60", t=w?L:"#fff3d6", oro=w?"#ffcb3d":"#e8a92a", W=7;
   const p=(d,x="none",s=W,c=L)=>`<path d="${d}" fill="${x}" stroke="${c}" stroke-width="${s}"/>`;
   const e=(x,y,rx,ry,c,s=W)=>`<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${c}"${s?` stroke="${L}" stroke-width="${s}"`:""}/>`;
   const base=p("M56 158h88c8 0 13 8 15 26 0 4-3 6-7 6H48c-4 0-7-2-7-6 2-18 7-26 15-26z",banda);
   const cuello=(a,b=a+8)=>p(`M${100-a} 128h${2*a}l${b-a} 32H${100-b}z`,so);
   // ojos grandes y juntos, a la misma altura; boca centrada justo debajo
   const ojo=(x,y,r)=>e(x,y,r,r*1.12,"#fff",5)+e(x,y+1.5,r*.58,r*.68,L,0)+e(x-r*.22,y-r*.3,r*.24,r*.24,"#fff",0);
   const ojos=(y,d=20,r=14)=>ojo(100-d,y,r)+ojo(100+d,y,r);
   const rubor=(y,d)=>e(100-d,y,8,5.5,w?"#ff9a8d":"#d9659a",0)+e(100+d,y,8,5.5,w?"#ff9a8d":"#d9659a",0);
   const sonrisa=(y,a=13,h=10)=>p(`M${100-a} ${y}q${a} ${h*1.7} ${2*a} 0`,"none",6,t);
   const abierta=(y,a=15)=>p(`M${100-a} ${y}h${2*a}c0 ${a*1.35}-${2*a} ${a*1.35}-${2*a} 0z`,"#8b1a3a",5)+p(`M${100-a*.5} ${y+a*.8}q${a*.5}-7 ${a} 0`,"#ff7d8c",0);
   const cejas=(y,a,b,d=20)=>p(`M${100-d-12} ${y+a}L${100-d+10} ${y+b}M${100+d+12} ${y+a}L${100+d-10} ${y+b}`,"none",6,t);
   const luz=(d)=>p(d,"none",7,w?"#ffffff":"#8d7cc0");
   let s;
   if(k==="p") s=cuello(27)+base+e(100,88,51,49,f)+luz("M62 74c4-10 9-16 17-20")+ojos(86,19,14)+rubor(105,37)+sonrisa(107,11,9);
   if(k==="r") s=p("M52 64h96l-5 96H57z",f)+base+p("M38 18h30v17h17V18h30v17h17V18h30v36c0 9-6 14-14 14H52c-8 0-14-5-14-14z",f)+luz("M50 30v18")+cejas(80,-3,4)+ojos(99,20,14)+p("M85 125h30","none",6,t);
   if(k==="b") s=cuello(30)+base+p("M100 24c34 24 55 52 51 82-3 22-24 32-51 32s-48-10-51-32c-4-30 17-58 51-82z",f)+e(100,19,11,11,oro)+p("M119 47l-13 19","none",7,t)+luz("M62 88c3-12 9-22 17-31")+ojos(97,20,14)+rubor(115,37)+sonrisa(117,10,8);
   if(k==="q") s=cuello(28,38)+base+e(100,102,50,43,f)+p("M50 82L32 32l33 20 16-36 19 34 19-34 16 36 33-20-18 50c-28-13-72-13-100 0z",oro)+[[32,28],[81,13],[119,13],[168,28]].map(([x,y])=>e(x,y,9,9,banda,5)).join("")+p("M64 96l-8-4M136 96l8-4","none",5,t)+ojos(100,20,13.5)+rubor(117,37)+p("M89 120q11 13 22 0-6-4-11 0-5-4-11 0z","#e0315f",4);
   if(k==="k") s=cuello(32,42)+base+e(100,103,51,44,f)+p("M94 2h12v9h10v12h-10v12H94V23H84V11h10z",oro,6)+p("M48 82l-7-44 32 16 27-24 27 24 32-16-7 44c-30-12-74-12-104 0z",oro)+ojos(98,20,13.5)+p("M100 116c-9-8-24-6-31 6 11 7 24 7 31-1 7 8 20 8 31 1-7-12-22-14-31-6z",w?"#8a5630":"#f0dcb4",5)+sonrisa(129,7,5);
   if(k==="n") s=cuello(32,40)+base+p("M57 50L50 10l33 22zM143 50l7-40-33 22z",f)+p("M100 24c30 0 47 20 45 48-1 18-5 32-9 48H64c-4-16-8-30-9-48-2-28 15-48 45-48z",f)+p("M100 10c17 7 23 24 15 44-6-7-11-6-15 1-4-7-9-8-15-1-8-20-2-37 15-44z",banda)+e(100,118,44,29,so)+ojos(78,21,14)+e(85,108,4,5,t,0)+e(115,108,4,5,t,0)+sonrisa(122,17,10);
   return marco(s,w);
  }
  function magica(P,banda){
   const w=P===P.toUpperCase(), k=P.toLowerCase(), f=w?"#fbf4e2":"#4b4468", so=w?"#d9cfb8":"#322c4c", t=w?L:"#f3e6c4", oro=w?"#f6bd34":"#e3a52c", luz=w?"#ffffff":"#746a9c", W=7;
   const p=(d,x="none",s=W,c=L)=>`<path d="${d}" fill="${x}" stroke="${c}" stroke-width="${s}"/>`, c=(x,y,r,q,s=W)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${q}"${s?` stroke="${L}" stroke-width="${s}"`:""}/>`;
   const astro=(x,y,r,q=oro,s=4)=>p(Array.from({length:10},(_,i)=>{const a=i*Math.PI/5-Math.PI/2,z=i%2?r*.45:r;return (i?"L":"M")+(x+Math.cos(a)*z).toFixed(1)+" "+(y+Math.sin(a)*z).toFixed(1);}).join("")+"z",q,s);
   const base=p("M54 154h92v14H54z",f)+p("M42 168h116v22H42z",banda);
   let s;
   // peón: escudero con casco redondo y escudo
   if(k==="p") s=p("M60 154c-2-26 12-38 28-38h24c16 0 30 12 28 38z",f)+base+p("M66 96V84c0-46 68-46 68 0v12c0 26-68 26-68 0z",f)+p("M78 90h44","none",10,t)+p("M100 52v28","none",7,banda)+p("M75 76c2-8 6-13 11-16","none",5,luz)+p("M78 118h44v16c0 16-14 24-22 28-8-4-22-12-22-28z",banda,6)+astro(100,136,10,oro,3);
   // torre: almenas, ventana encendida y estandarte
   if(k==="r") s=p("M56 62h88l4 92H52z",f)+base+p("M40 18h30v16h16V18h28v16h16V18h30v34c0 8-5 12-12 12H52c-7 0-12-4-12-12z",f)+p("M52 26v22","none",7,luz)+p("M88 100V86c0-16 24-16 24 0v14z",oro,6)+p("M80 112h40v30l-20-10-20 10z",banda,6)+p("M62 84h12M126 98h12M62 124h8M130 128h9","none",5,so);
   // alfil: mitra partida y báculo
   if(k==="b") s=p("M66 112h60l16 42H52z",f)+base+p("M96 114v40","none",10,banda)+p("M66 82h60v22c0 14-14 22-30 22s-30-8-30-22z",so)+p("M96 12c32 22 42 46 38 76H58c-4-30 6-54 38-76z",f)+p("M58 82h76v14H58z",banda,6)+astro(94,58,14,oro,4)+p("M116 32l-8 13","none",6,t)+p("M160 166V64c0-24-30-24-28-4 1 12 16 10 15 1","none",15,L)+p("M160 166V64c0-24-30-24-28-4 1 12 16 10 15 1","none",7,oro);
   // reina: corona alta, melena y varita con estrella
   if(k==="q") s=p("M52 74c-8 34-4 58 4 72h88c8-14 12-38 4-72z",so)+p("M72 116h56l20 38H52z",f)+base+p("M80 116l20 26 20-26z",banda,6)+c(100,90,33,f)+p("M80 92q7 6 14 0M106 92q7 6 14 0","none",5,t)+p("M56 76L36 30l31 20 14-34 19 31 19-31 14 34 31-20-20 46c-26-11-62-11-88 0z",oro)+[[36,27],[81,13],[119,13],[164,27]].map(([x,y])=>c(x,y,8,banda,5)).join("")+p("M166 160l-10-58","none",13,L)+p("M166 160l-10-58","none",5,t==="#f3e6c4"?t:"#a8713a")+astro(154,92,17,oro,5);
   // rey: yelmo coronado y espada al frente
   if(k==="k") s=p("M46 154c-2-28 12-42 30-44h48c18 2 32 16 30 44z",f)+base+p("M62 68h76v34c0 18-18 26-38 26s-38-8-38-26z",f)+p("M70 90h22M108 90h22","none",9,t)+p("M94 1h12v9h11v12h-11v12H94V22H83V10h11z",oro,6)+p("M54 74l-8-40 31 15 23-22 23 22 31-15-8 40z",oro)+c(77,63,5,banda,4)+c(123,63,5,banda,4)+c(100,60,6,banda,4)+p("M94 124h12v54l-6 9-6-9z",w?"#cfe0f2":"#c3cde6",5)+p("M78 118h44v10H78z",oro,5)+c(100,109,7,banda,5);
   // caballo: de perfil, con testera, penacho y riendas
   if(k==="n") s=p("M58 154c-4-32 34-40 36-64-12 12-24 8-34 18-10 10-28 6-28-10 0-14 18-24 24-40 4-12 12-18 22-22l2-18 18 14c40 4 60 52 52 122z",f)+base+p("M94 28c22-26 48-14 50 6 18 6 24 26 16 40 10 14 8 32-2 42-4-44-24-78-64-88z",banda)+p("M64 62l26-20 10 22-26 20z",oro,5)+p("M52 84l18 22M74 84c20 6 40 28 44 70","none",6,oro)+c(82,60,7,L,0)+c(84,58,2.5,"#fff",0)+c(42,96,3.5,t,0)+p("M116 112c12 10 16 24 16 38","none",6,luz);
   return marco(s,w);
  }

  const HECHAS = {};
  function ficha(estilo, p, casa) {
    const id = estilo + casa + p;
    if (HECHAS[id]) return HECHAS[id];
    const banda = TINTE[casa], svg = estilo === "caritas" ? carita(p, banda) : estilo === "magicas2d" ? magica(p, banda) : silueta(estilo, p, banda);
    // va dentro de url(...) sin comillas: también se escapan los paréntesis
    return (HECHAS[id] = "data:image/svg+xml," + encodeURIComponent(svg).replace(/[()']/g, (c) => "%" + c.charCodeAt(0).toString(16)));
  }
  const API = { TABLEROS, ESTILOS, ficha };
  if (typeof module !== "undefined" && module.exports) module.exports = API; else raiz.Aspecto = API;
})(typeof window !== "undefined" ? window : globalThis);
