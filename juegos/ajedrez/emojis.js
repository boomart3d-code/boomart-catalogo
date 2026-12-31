/* Emojis propios de las partidas online: las seis fichas del ajedrez con cara. Lienzo 200 x 200.
   EmojisAj.lista = [clave, frase, grupo]; EmojisAj.img(clave) devuelve la imagen. */
(function (raiz) {
  "use strict";
  const L="#241733", c=(x,y,r,f,s=5)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${f}"${s?` stroke="${L}" stroke-width="${s}"`:""}/>`;
  const el=(x,y,rx,ry,f,s=5,t="")=>`<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${f}"${s?` stroke="${L}" stroke-width="${s}"`:""} ${t}/>`;
  const p=(d,f="none",s=6,k=L)=>`<path d="${d}" fill="${f}" stroke="${k}" stroke-width="${s}"/>`;
  const base=(f)=>p("M58 162h84l8 24H50z",f);
  const brillo=(d)=>p(d,"none",7,"#ffffffb0");
  // cuerpos
  const peon=(f="#fff0cf",b="#e3342f")=>p("M72 128h56l14 36H58z",f)+base(b)+c(100,82,56,f,6)+brillo("M58 66c4-12 12-20 22-24");
  const torre=(f="#b9c4e6",b="#3b63c9")=>p("M56 66h88l-6 98H62z",f)+base(b)+p("M44 22h26v16h17V22h26v16h17V22h26v36l-12 12H56L44 58z",f)+brillo("M54 34v18");
  const alfil=(f="#b58cf0",b="#6a35b8")=>p("M70 134h60l12 30H58z",f)+base(b)+p("M100 26c36 26 58 58 48 88-6 18-24 26-48 26s-42-8-48-26c-10-30 12-62 48-88z",f)+c(100,22,11,"#ffd34d")+p("M124 46l-16 22")+brillo("M60 88c2-12 8-22 15-31");
  const reina=(f="#ffc2d4",b="#c81e5b")=>p("M72 132h56l14 32H58z",b)+base("#ffd34d")+c(100,94,51,f,6)+p("M52 68L38 26l28 18 14-30 20 28 20-28 14 30 28-18-14 42c-28-12-68-12-96 0z","#ffd34d")+c(38,24,8,"#ff5b8a")+c(80,13,8,"#ff5b8a")+c(120,13,8,"#ff5b8a")+c(162,24,8,"#ff5b8a");
  const rey=(f="#ffd9a8",b="#2f8f57")=>p("M68 132h64l14 32H54z",b)+base("#ffd34d")+c(100,96,52,f,6)+p("M50 66l-6-34 32 14 24-20 24 20 32-14-6 34c-28-10-72-10-100 0z","#ffc62e")+p("M94 4h12v8h9v11h-9v9H94v-9h-9V12h9z","#ffc62e",5);
  const caballo=(f="#d08a4e",b="#7a3e17")=>p("M66 126h68l12 38H54z",f)+base(b)+p("M58 46L52 12l28 18zM142 46l6-34-28 18z",f)+p("M100 26c32 0 48 20 46 50-1 20-6 34-10 48H64c-4-14-9-28-10-48-2-30 14-50 46-50z",f)+p("M100 14c14 6 20 20 14 40-6-6-10-6-14 0-4-6-8-6-14 0-6-20 0-34 14-40z",b)+el(100,122,46,32,"#f3c999",6);
  // caras
  const ojo=(x,y,r=11,mx=0,my=0)=>c(x,y,r,"#fff",4)+c(x+mx,y+my,r*.55,L,0)+c(x+mx-2,y+my-2.5,r*.2,"#fff",0);
  const ojos=(y,d=20,r=11,mx=0,my=0)=>ojo(100-d,y,r,mx,my)+ojo(100+d,y,r,mx,my);
  const feliz=(y,d=20)=>p(`M${88-d} ${y+5}q12-15 24 0M${88+d} ${y+5}q12-15 24 0`);
  const apreta=(y,d=22)=>p(`M${90-d} ${y-9}l18 9-18 9M${110+d} ${y-9}l-18 9 18 9`);
  const cejas=(y,a,b,d=20)=>p(`M${88-d} ${y+a}L${112-d} ${y+b}M${88+d} ${y+b}L${112+d} ${y+a}`);
  const rubor=(y,d=36)=>el(100-d,y,9,6,"#ff6f7d99",0)+el(100+d,y,9,6,"#ff6f7d99",0);
  const risa=(y,w=24,h=26)=>p(`M${100-w} ${y}h${2*w}c0 ${h*1.4}-${2*w} ${h*1.4}-${2*w} 0z`,"#7c1230")+p(`M${100-w+5} ${y+2}h${2*w-10}v6h-${2*w-10}z`,"#fff",0)+el(100,y+h*.82,w*.5,h*.2,"#ff6f7d",0);
  const lagrima=(x,y,e=1,g=0)=>`<path transform="translate(${x} ${y}) rotate(${g}) scale(${e})" d="M0-15c8 11 12 16 12 23a12 12 0 0 1-24 0c0-7 4-12 12-23z" fill="#4cc3ff" stroke="${L}" stroke-width="${4/e}"/>`;
  const brazo=(d)=>p(d,"none",19)+p(d,"none",9,"var(--b)");
  const corazon=(x,y,e,f="#ff2f55")=>`<path transform="translate(${x} ${y}) scale(${e})" d="M0 14C-24-2-16-18-6-16-2-15 0-11 0-9c0-2 2-6 6-7C16-18 24-2 0 14z" fill="${f}" stroke="${L}" stroke-width="${4/e}"/>`;
  const estrella=(x,y,r,f)=>p(Array.from({length:10},(_,i)=>{const a=i*Math.PI/5-Math.PI/2,q=i%2?r*.45:r;return (i?"L":"M")+(x+Math.cos(a)*q).toFixed(1)+" "+(y+Math.sin(a)*q).toFixed(1)}).join("")+"z",f,4);
  const llama=(d,f,s=6)=>p(d,f,s);
  const EMOJIS=[
   ["campeon","¡Campeón!","Celebrar",estrella(24,60,15,"#ff5b8a")+estrella(178,52,14,"#4cc3ff")+estrella(20,120,10,"#6fe08a")+rey()+feliz(88)+rubor(104)+p("M66 110c10-8 24-8 34 0 10-8 24-8 34 0-6 14-24 14-34 4-10 10-28 10-34-4z","#8a4b1c",5)+risa(122,13,12)
     +`<g transform="translate(150 134)">${p("M-22-24h44v12c0 18-10 26-22 26s-22-8-22-26zM-22-18h-10c0 14 4 20 13 21M22-18h10c0 14-4 20-13 21","#ffd34d",5)}${p("M-5 14h10v10h10v9h-30v-9h10z","#ffd34d",5)}${estrella(0,-7,8,"#fff")}</g>`],
   ["fuerza","¡Qué fuerza!","Celebrar",`<g style="--b:#b9c4e6">${brazo("M58 118C22 126 12 104 26 78")}${brazo("M142 118c36 8 46-14 32-40")}</g>`+c(27,72,14,"#b9c4e6")+c(173,72,14,"#b9c4e6")+el(32,112,14,11,"#b9c4e6",5)+el(168,112,14,11,"#b9c4e6",5)+torre()+cejas(82,-3,5)+ojos(98,20,11,0,1)+p("M80 124h40c0 18-40 18-40 0z","#fff")+p("M100 124v13M89 124v11M111 124v11","none",3)],
   ["enllamas","¡En llamas!","Celebrar",llama("M100 0c10 22 34 24 40 52 8-6 10-14 10-22 24 28 34 62 20 98-10 30-40 44-70 44s-60-14-70-44C16 92 28 62 48 38c0 10 4 18 10 22C62 36 92 28 100 0z","#ff6a1a")+llama("M100 24c12 24 44 34 48 72 4 44-24 60-48 60s-52-16-48-60c4-38 36-48 48-72z","#ffc62e",0)+`<g transform="translate(20 32) scale(.8)">${peon()}${p("M48 70h104v10c0 20-40 22-46 2h-12c-6 20-46 18-46-2z",L,5)}${p("M60 76l12 10M116 76l12 10","none",5,"#fff")}${p("M80 112q24 16 42-6")}</g>`],
   ["nopuede","¡No puede ser!","Emoción",alfil()+ojos(90,21,16,0,0)+cejas(66,3,-4,22)+el(100,122,11,14,"#7c1230")+`<g style="--b:#b58cf0">${brazo("M50 160C34 146 38 128 52 118")}${brazo("M150 160c16-14 12-32-2-42")}</g>`+p("M20 40l14 12M12 70h18M180 40l-14 12M188 70h-18","none",6,"#ffd34d")],
   ["encanta","¡Me encanta!","Emoción",corazon(24,96,.9)+corazon(178,88,1.1)+corazon(174,140,.7,"#ff7fa0")+reina()+corazon(79,94,1.05)+corazon(121,94,1.05)+rubor(116,34)+risa(116,17,17)],
   ["llorando","¡Nooo!","Emoción",rey()+p("M68 96q10 8 22 0M110 96q12 8 22 0")+cejas(80,6,-6)+`<path d="M70 102h16v56c0 10-22 10-22 0zM114 102h16l6 56c0 10-22 10-22 0z" fill="#4cc3ff" stroke="${L}" stroke-width="4"/>`+p("M84 138c4-22 28-22 32 0z","#7c1230")+el(48,180,26,9,"#4cc3ff",4)+el(152,180,26,9,"#4cc3ff",4)],
   ["explota","¡Me explotó la cabeza!","Emoción",p("M72 128h56l14 36H58z","#fff0cf")+base("#e3342f")+p("M44 84h112c0 32-24 54-56 54S44 116 44 84z","#fff0cf")+c(66,40,22,"#ffb12e")+c(134,40,22,"#ffb12e")+c(100,26,25,"#ffb12e")+p("M44 86l12-18 14 14 14-22 16 20 16-20 14 22 14-14 12 18z","#ff5a1f")+el(100,46,34,20,"#ffd34d",0)+estrella(20,38,13,"#ffd34d")+estrella(182,36,13,"#ffd34d")+ojos(100,20,13)+el(100,125,9,7,"#7c1230")],
   ["carcajada","¡Jajaja!","Cachita",`<g transform="rotate(-9 100 110)">${caballo()}${apreta(76)}${risa(108,29,30)}${el(74,102,4,3,L,0)}${el(126,102,4,3,L,0)}</g>`+lagrima(30,92,1.1,38)+lagrima(168,74,1.1,-38)],
   ["facil","Muy fácil…","Cachita",reina()+p("M66 92h26M108 92h26","none",7)+p("M70 93a10 10 0 0 0 19 0zM112 93a10 10 0 0 0 19 0z",L,3)+p("M64 88l-9-7M136 88l9-7","none",5)+cejas(78,2,-1)+rubor(110)+p("M84 119q20 12 32-7","none",7,"#c81e5b")+`<g transform="translate(152 136) rotate(16)">${p("M0 26L-34-10C-18-32 18-32 34-10z","#8f3fe0")}${p("M0 26l-17-46M0 26v-52M0 26l17-46","none",4)}</g>`],
   ["bostezo","Me aburro…","Cachita",torre()+p("M68 92q12 8 24 0M108 92q12 8 24 0")+el(100,124,17,21,"#7c1230")+el(100,137,10,6,"#ff6f7d",0)+lagrima(56,106,.6)+`<g font-family="Arial Black,Arial" font-weight="900" fill="#fff" stroke="${L}" stroke-width="7" paint-order="stroke"><text x="150" y="66" font-size="30">Z</text><text x="168" y="38" font-size="24">Z</text></g>`],
   ["gallina","¡Gallina!","Cachita",p("M78 34c-10-22 10-32 18-16 2-20 24-18 20 2 14-10 26 4 12 18z","#ef2f3a")+p("M52 118C20 110 14 136 26 152c12 8 28 6 38-4zM148 118c32-8 38 18 26 34-12 8-28 6-38-4z","#fff")+peon("#ffffff","#ff9d1f")+ojos(76,19,12,3,1)+p("M80 96l20-10 20 10-20 16z","#ffb12e")+p("M94 112c-6 16 0 22 6 22s12-6 6-22l-6 3z","#ef2f3a",5)],
   ["chau","¡Chau chau!","Cachita",`<g style="--b:#d08a4e">${brazo("M140 146c26-8 34-30 32-52")}</g>`+c(172,84,17,"#d08a4e")+p("M190 52q12 12 8 28M154 50q-9 9-9 20","none",5,"#ffd34d")+caballo()+ojo(78,76,12,2,0)+p("M110 78q12-14 24 0")+p("M66 114q34 22 68 0")+p("M92 124h26v18c0 16-26 16-26 0z","#ff6f7d",5)+p("M105 128v12","none",3)],
  ];
  const HECHOS = {};
  const img = (clave) => HECHOS[clave] || (HECHOS[clave] = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="-4 -6 208 202" stroke-linejoin="round" stroke-linecap="round">' + EMOJIS.find((e) => e[0] === clave)[3] + "</svg>"));
  raiz.EmojisAj = { lista: EMOJIS.map((e) => e.slice(0, 3)), img };
})(window);
