/* Nota de venta en PDF, generada en el teléfono con la MISMA estructura que la de BoomArt Studio
 * (generate_sale_note_pdf): cabecera con logo, Cliente, Detalle de la venta, resumen de montos,
 * Envío y recojo, Pagos y entrega, aviso del envío, redes y una página por foto de producto.
 * Escritor de PDF propio (sin librerías): Helvetica / Helvetica-Bold (WinAnsi), líneas, rectángulos
 * y fotos JPEG. Los títulos «condensados» usan Helvetica-Bold estrechada, como la familia condensada
 * de Studio. Medidas en mm, iguales a las de Studio. */
(function () {
  "use strict";
  const MM = 72 / 25.4;
  const A4W = 595.28, A4H = 841.89;
  const RED = [1, 0x30 / 255, 0x30 / 255], BLACK = [0x11 / 255, 0x11 / 255, 0x11 / 255],
    DARK = [0x2e / 255, 0x2e / 255, 0x2e / 255], LINE = [0xd7 / 255, 0xdb / 255, 0xe0 / 255], LINK = [0xc8 / 255, 0x1e / 255, 0x1a / 255];
  const CONDENSED = 82;  // % de ancho para los títulos

  // ---------------------------------------------------------------- texto WinAnsi
  const SPECIAL = { "€": 0x80, "‚": 0x82, "„": 0x84, "…": 0x85, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95, "–": 0x96, "—": 0x97, "™": 0x99 };
  function bytesOf(str) {
    const out = [];
    for (const ch of String(str ?? "")) {
      const c = ch.codePointAt(0);
      if (c >= 32 && c <= 126) out.push(c);
      else if (c >= 0xa0 && c <= 0xff) out.push(c);
      else if (SPECIAL[ch]) out.push(SPECIAL[ch]);
      else if (c === 10 || c === 13 || c === 9) out.push(32);
      else if (c > 0xff && /\p{Extended_Pictographic}/u.test(ch)) continue;  // emojis fuera
      else out.push(63);
    }
    return out;
  }
  function widthOf(str, font, size) {
    const t = window.NOTA_ANCHOS[font];
    return bytesOf(str).reduce((a, b) => a + (t[b - 32] || 556), 0) * size / 1000;
  }
  function pdfString(str) {
    return "(" + bytesOf(str).map((b) => b === 40 || b === 41 || b === 92 ? "\\" + String.fromCharCode(b)
      : b < 128 ? String.fromCharCode(b) : "\\" + b.toString(8).padStart(3, "0")).join("") + ")";
  }
  function wrap(text, font, size, maxW, scale = 100) {
    const words = String(text ?? "").split(/\s+/).filter(Boolean);
    const lines = []; let cur = "";
    const w = (s) => widthOf(s, font, size) * scale / 100;
    for (const word of words) {
      const next = cur ? cur + " " + word : word;
      if (w(next) <= maxW || !cur) { cur = next; } else { lines.push(cur); cur = word; }
      while (w(cur) > maxW && cur.length > 1) {  // palabra larguísima (URL): se corta
        let k = cur.length; while (k > 1 && w(cur.slice(0, k)) > maxW) k--;
        lines.push(cur.slice(0, k)); cur = cur.slice(k);
      }
    }
    if (cur) lines.push(cur);
    return lines.length ? lines : [""];
  }

  // ---------------------------------------------------------------- documento
  function Doc() {
    this.pages = []; this.images = []; this.page = null;
    this.newPage();
  }
  Doc.prototype.newPage = function () { this.page = { ops: [] }; this.pages.push(this.page); };
  Doc.prototype.op = function (s) { this.page.ops.push(s); };
  const col = (c) => c.map((v) => v.toFixed(3)).join(" ");
  // y se mide desde ARRIBA (como en pantalla); se convierte al sistema PDF.
  Doc.prototype.text = function (x, yTop, str, { font = "Helvetica", size = 8, color = DARK, align = "left", scale = 100 } = {}) {
    const w = widthOf(str, font, size) * scale / 100;
    const xx = align === "right" ? x - w : align === "center" ? x - w / 2 : x;
    const f = font === "Helvetica-Bold" ? "F2" : "F1";
    this.op(`BT /${f} ${size} Tf ${scale} Tz ${col(color)} rg ${xx.toFixed(2)} ${(A4H - yTop - size * 0.8).toFixed(2)} Td ${pdfString(str)} Tj ET`);
    return w;
  };
  Doc.prototype.line = function (x1, y1, x2, y2, w = 0.5, color = LINE) {
    this.op(`${w} w ${col(color)} RG ${x1.toFixed(2)} ${(A4H - y1).toFixed(2)} m ${x2.toFixed(2)} ${(A4H - y2).toFixed(2)} l S`);
  };
  Doc.prototype.rect = function (x, yTop, w, h, color) {
    this.op(`${col(color)} rg ${x.toFixed(2)} ${(A4H - yTop - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
  };
  Doc.prototype.box = function (x, yTop, w, h, lw, color) {
    this.op(`${lw} w ${col(color)} RG ${x.toFixed(2)} ${(A4H - yTop - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re S`);
  };
  Doc.prototype.image = function (img, x, yTop, w, h) {
    let i = this.images.indexOf(img);
    if (i < 0) { this.images.push(img); i = this.images.length - 1; }
    this.page.usesImg = this.page.usesImg || new Set(); this.page.usesImg.add(i);
    this.op(`q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${x.toFixed(2)} ${(A4H - yTop - h).toFixed(2)} cm /Im${i} Do Q`);
  };
  Doc.prototype.link = function (x, yTop, w, h, url) {
    this.page.links = this.page.links || [];
    this.page.links.push({ rect: [x, A4H - yTop - h, x + w, A4H - yTop], url });
  };
  Doc.prototype.build = function () {
    const enc = new TextEncoder();
    const parts = []; const offsets = []; let len = 0;
    const push = (chunk) => { const b = typeof chunk === "string" ? latin(chunk) : chunk; parts.push(b); len += b.length; };
    const latin = (s) => { const a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i) & 0xff; return a; };
    const objs = [];  // contenido de cada objeto (string o array de partes)
    const add = (body) => { objs.push(body); return objs.length; };
    const catalog = add(null), pagesObj = add(null);
    const f1 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
    const f2 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
    const imgIds = this.images.map((im) => add({ img: im }));
    const kids = [];
    this.pages.forEach((pg) => {
      const content = pg.ops.join("\n");
      const cId = add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
      const annots = (pg.links || []).map((l) => add(`<< /Type /Annot /Subtype /Link /Rect [${l.rect.map((v) => v.toFixed(2)).join(" ")}] /Border [0 0 0] /A << /S /URI /URI ${pdfString(l.url)} >> >>`));
      const xo = pg.usesImg ? `/XObject << ${[...pg.usesImg].map((i) => `/Im${i} ${imgIds[i]} 0 R`).join(" ")} >>` : "";
      const pId = add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 ${A4W} ${A4H}] /Contents ${cId} 0 R `
        + `/Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> ${xo} >>${annots.length ? ` /Annots [${annots.map((a) => a + " 0 R").join(" ")}]` : ""} >>`);
      kids.push(pId);
    });
    objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
    objs[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map((k) => k + " 0 R").join(" ")}] /Count ${kids.length} >>`;
    push("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n");
    objs.forEach((body, i) => {
      offsets[i] = len;
      push(`${i + 1} 0 obj\n`);
      if (body && body.img) {
        const im = body.img;
        push(`<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.bytes.length} >>\nstream\n`);
        push(im.bytes); push("\nendstream");
      } else push(body);
      push("\nendobj\n");
    });
    const xref = len;
    push(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join(""));
    push(`trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF`);
    void enc;
    return new Blob(parts, { type: "application/pdf" });
  };

  // ---------------------------------------------------------------- formato
  const money = (n) => "S/ " + Number(n || 0).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const phoneText = (p) => { const d = String(p || "").replace(/\D/g, ""); const n = d.length === 11 && d.startsWith("51") ? d.slice(2) : d;
    return n.length === 9 ? `${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}` : String(p || ""); };
  const fechaCorta = (iso) => { const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1].slice(2)}` : ""; };

  // ---------------------------------------------------------------- la nota
  // v = { codigo, fechaISO, cliente:{nombre, telefono, docTipo, doc, correo}, items:[{nombre, cantidad, precio, subtotal, foto}],
  //       subtotal, descuento, total, pagado, saldo, medioPago, metodoEnvio, envioFilas:[[etiqueta, valor]], fechaEntrega,
  //       recibeEtiqueta, recibe, plazo, esEnvio, logo:{bytes,w,h}, fotos:[{nombre, bytes, w, h}], redes:[[etiqueta,url]], cuentas }
  function generar(v) {
    const pagoCompleto = v.saldo <= 0.009;
    const titulo = "Nota de venta parcial", estado = pagoCompleto ? "Pago completo" : "Pago parcial";
    const intentos = [[13, 5.0, 18], [8, 4.5, 17], [5, 3.5, 15], [3, 2.5, 13], [2, 2.0, 11]];
    for (const [gapMm, pad, marginMm] of intentos) {
      const r = dibujar(v, gapMm * MM, pad, marginMm, titulo, estado, pagoCompleto);
      if (r.paginasNota === 1 || gapMm === 2) return r.doc.build();
    }
    return null;
  }

  function dibujar(v, GAP, PAD, marginMm, titulo, estado, pagoCompleto) {
    const d = new Doc();
    // Como reportlab: marco con 6 pt de relleno; las tablas (168 mm) van centradas y los párrafos al borde del marco.
    const FX = marginMm * MM + 6, FW = A4W - 2 * marginMm * MM - 12;
    const L = FX + (FW - 168 * MM) / 2, R = L + 168 * MM, W = R - L;
    const TOP = (marginMm - 5) * MM, BOTTOM = A4H - (marginMm - 2) * MM - 6 * MM;
    let y = TOP; let paginasNota = 1;
    const footer = () => {
      d.line(18 * MM, A4H - 15 * MM, A4W - 18 * MM, A4H - 15 * MM, 0.5, LINE);
      d.text(18 * MM, A4H - 10 * MM - 6, "BoomArt - Impresion 3D personalizada", { size: 8, color: DARK });
      d.text(A4W - 18 * MM, A4H - 10 * MM - 6, `Pagina ${d.pages.length}`, { size: 8, color: DARK, align: "right" });
    };
    const espacio = (h) => { if (y + h > BOTTOM) { footer(); d.newPage(); paginasNota++; y = TOP; } };

    // Cabecera
    let logoReal = 22;
    if (v.logo) {
      const logoH = 22 * MM, logoW = Math.min(49 * MM, logoH * v.logo.w / v.logo.h);
      d.image(v.logo, L, y, logoW, logoW * v.logo.h / v.logo.w);
      logoReal = logoW * v.logo.h / v.logo.w;
    } else d.text(L, y, "BOOMART", { font: "Helvetica-Bold", size: 20, color: BLACK });
    d.text(L, y + logoReal + 1.5, "DISEÑO Y FABRICACIÓN 3D", { font: "Helvetica-Bold", size: 6.5 });
    let ym = y;
    d.text(R, ym, estado.toUpperCase(), { font: "Helvetica-Bold", size: 7.2, color: RED, align: "right", scale: CONDENSED }); ym += 8.5;
    d.text(R, ym, titulo.toUpperCase(), { font: "Helvetica-Bold", size: 20, color: BLACK, align: "right", scale: CONDENSED }); ym += 22;
    d.text(R, ym, v.codigo, { size: 8.5, align: "right", scale: CONDENSED }); ym += 11;
    d.text(R, ym, fechaCorta(v.fechaISO), { size: 8.5, align: "right", scale: CONDENSED }); ym += 11;
    y = Math.max(y + logoReal + 1.5 + 8, ym) + 4;
    d.line(L, y, R, y, 1.1, BLACK);
    y += GAP;

    const seccion = (t) => {
      espacio(13 + 4 * MM);
      d.rect(L, y + 4.5, 8 * MM, 1.5 * MM, RED);
      d.text(L + 12 * MM, y, t.toUpperCase(), { font: "Helvetica-Bold", size: 11, color: BLACK, scale: CONDENSED });
      y += 13 + 1.5 * MM;
    };
    const filas = (rows) => {
      const lw = 43 * MM, vw = 125 * MM - 4;
      rows.forEach(([lab, val]) => {
        const lab2 = wrap(String(lab).toUpperCase(), "Helvetica-Bold", 6.8, lw - 4);
        const val2 = wrap(val == null || val === "" ? "-" : String(val), "Helvetica", 8, vw);
        const h = Math.max(lab2.length * 8, val2.length * 10) + 5;
        espacio(h);
        lab2.forEach((s, i) => d.text(L, y + 2.5 + i * 8, s, { font: "Helvetica-Bold", size: 6.8, color: RED }));
        val2.forEach((s, i) => d.text(L + lw, y + 2.5 + i * 10, s, { size: 8 }));
        y += h; d.line(L, y, L + 168 * MM, y, 0.25, LINE);
      });
    };

    // Cliente
    seccion("Cliente");
    const cli = [["Cliente", v.cliente.nombre || "Sin nombre"], ["Telefono", phoneText(v.cliente.telefono)]];
    if (v.cliente.doc) cli.push([v.cliente.docTipo || "DNI", v.cliente.doc]);
    if (v.cliente.correo) cli.push(["Correo", v.cliente.correo]);
    if (!v.esEnvio && v.direccion) cli.push(["Direccion de envio", v.direccion]);
    filas(cli);
    y += GAP;

    // Detalle de la venta
    seccion("Detalle de la venta");
    const cw = [80 * MM, 18 * MM, 34 * MM, 34 * MM], cx = [L, L + cw[0], L + cw[0] + cw[1], L + cw[0] + cw[1] + cw[2]];
    const tw = cw.reduce((a, b) => a + b, 0);
    const cab = () => {
      espacio(9 + 2 * PAD + 2);
      d.line(L, y, L + tw, y, 0.8, BLACK);
      ["Producto", "Cant.", "Precio normal", "Subtotal"].forEach((t, i) => d.text(cx[i] + 5, y + PAD, t, { font: "Helvetica-Bold", size: 7.5, color: BLACK }));
      y += 9 + 2 * PAD; d.line(L, y, L + tw, y, 0.8, BLACK);
    };
    cab();
    v.items.forEach((it) => {
      const nom = wrap(it.nombre, "Helvetica", 8, cw[0] - 10);
      const h = nom.length * 10 + 2 * PAD;
      if (y + h > BOTTOM) { espacio(h); cab(); }
      nom.forEach((s, i) => d.text(cx[0] + 5, y + PAD + i * 10, s, { size: 8 }));
      d.text(cx[1] + 5, y + PAD, String(+it.cantidad), { size: 8 });
      d.text(cx[2] + 5, y + PAD, money(it.precio), { size: 8 });
      d.text(cx[3] + 5, y + PAD, money(it.subtotal), { size: 8 });
      y += h; d.line(L, y, L + tw, y, 0.25, LINE);
    });
    if (v.descuento > 0.009) {
      [["Total normal", v.subtotal], ["Descuento promocional total", v.descuento], ["Total final", v.total]].forEach(([t, n]) => {
        const h = 12 + 2 * PAD; espacio(h);
        d.text(cx[3] - 5, y + PAD, t, { font: "Helvetica-Bold", size: 9, align: "right" });
        d.text(cx[3] + cw[3] - 5, y + PAD, money(n), { font: "Helvetica-Bold", size: 9, align: "right" });
        y += h; d.line(L, y, L + tw, y, 0.25, LINE);
      });
    }
    y += GAP;

    // Resumen de montos
    espacio(32);
    const mw = 56 * MM;
    d.line(L, y, L + 3 * mw, y, 0.6, LINE);
    [["PRECIO FINAL", v.total], ["TOTAL ABONADO", v.pagado], ["SALDO PENDIENTE", v.saldo]].forEach(([t, n], i) => {
      const xr = L + (i + 1) * mw - 5;
      d.text(xr, y + 4, t, { font: "Helvetica-Bold", size: 7, color: BLACK, align: "right" });
      d.text(xr, y + 4 + 9 + 1, money(n), { font: "Helvetica-Bold", size: 11, color: BLACK, align: "right" });
      if (i < 2) d.line(L + (i + 1) * mw, y, L + (i + 1) * mw, y + 31, 0.35, LINE);
    });
    y += 31; d.line(L, y, L + 3 * mw, y, 1.8, RED);
    y += GAP;

    // Envío y recojo
    if (v.esEnvio) {
      seccion("Envio y recojo");
      filas([["Metodo de envio", v.metodoEnvio], ...v.envioFilas, ["Fecha de entrega acordada", fechaCorta(v.fechaEntrega) || "Por confirmar"],
             [v.recibeEtiqueta, v.recibe]]);
      y += GAP;
    }

    // Pagos y entrega
    seccion("Pagos y entrega");
    const fechaFila = v.esEnvio ? [] : [["Fecha de entrega acordada", fechaCorta(v.fechaEntrega) || "Por confirmar"]];
    if (pagoCompleto) {
      filas([["Tiempo de entrega", v.plazo || "-"], ...fechaFila, ["Medio de pago", v.medioPago || "-"], ["Corresponde a", "Monto total de la pieza"]]);
    } else {
      filas([["Tiempo de entrega", v.plazo || "-"], ...fechaFila, ["Fecha/hora limite", "-"], ["Medio de pago", v.medioPago || "-"],
             ["Estado de pago", "Pago parcial"], ["Estado operativo", "Pendiente"], ["Cuentas", v.cuentas]]);
    }
    y += GAP;
    const parrafo = (partes, size = 9, lead = 12) => {
      // partes: [[texto, negrita]]; se arma línea por línea respetando la negrita del inicio.
      const full = partes.map((p) => p[0]).join("");
      const boldLen = partes[0][1] ? partes[0][0].length : 0;
      const lines = wrap(full, "Helvetica", size, FW);
      let consumed = 0;
      espacio(lines.length * lead);
      lines.forEach((ln, i) => {
        let x = FX;
        const startIdx = full.indexOf(ln, consumed); consumed = startIdx + ln.length;
        if (startIdx < boldLen) {
          const b = ln.slice(0, Math.max(0, boldLen - startIdx));
          x += d.text(x, y + i * lead, b, { font: "Helvetica-Bold", size, color: DARK });
          d.text(x, y + i * lead, ln.slice(b.length), { size, color: DARK });
        } else d.text(x, y + i * lead, ln, { size, color: DARK });
      });
      y += lines.length * lead;
    };
    parrafo([[pagoCompleto ? "Pago total recibido. El pedido sigue pendiente de produccion, envio o entrega segun el estado operativo indicado."
      : "Esta nota confirma el abono de reserva para iniciar fabricacion.", false]]);
    if (v.esEnvio) {
      y += GAP * 0.5;
      parrafo([["Sobre el envio:", true], [v.agenteOlva
        ? " el costo del envio no esta incluido en este monto. Tu punto de recojo es un agente Olva, que no acepta pago en destino: el envio se paga a BoomArt antes del despacho y su precio se informa en ese momento."
        : " el costo del envio no esta incluido en este monto. Se paga directamente al courier (InDrive, Yango, Shalom u Olva) y su precio se informa al momento del despacho.", false]]);
    }
    // Redes
    y += 3 * MM; espacio(12 + v.redes.length * 13);
    d.text(FX, y, "Te invito a visitar nuestra pagina web y redes sociales:", { font: "Helvetica-Bold", size: 8 }); y += 10 + 1.5 * MM;
    v.redes.forEach(([lab, url]) => {
      d.text(FX, y + 1.5, lab, { font: "Helvetica-Bold", size: 8 });
      const w = d.text(FX + 22 * MM, y + 1.5, url, { size: 8, color: LINK });
      d.line(FX + 22 * MM, y + 1.5 + 8.2, FX + 22 * MM + w, y + 1.5 + 8.2, 0.5, LINK);
      d.link(FX + 22 * MM, y + 1.5, w, 9, url);
      y += 13;
    });
    footer();

    // Fotos referenciales: una por página
    (v.fotos || []).forEach((f) => {
      d.newPage(); y = TOP;
      seccion("Foto referencial");
      y += 3 * MM;
      wrap(f.nombre || "Producto", "Helvetica-Bold", 18, W, CONDENSED).forEach((s) => { d.text(L, y, s, { font: "Helvetica-Bold", size: 18, color: BLACK, scale: CONDENSED }); y += 21; });
      y += 7 * MM;
      const maxW = 168 * MM - 8, maxH = 210 * MM - 8, k = Math.min(maxW / f.w, maxH / f.h);
      const iw = f.w * k, ih = f.h * k;
      d.box(L, y, 168 * MM, ih + 8, 0.45, LINE);
      d.image(f, L + (168 * MM - iw) / 2, y + 4, iw, ih);
      footer();
    });
    return { doc: d, paginasNota };
  }

  window.NotaVentaPDF = { generar, money, phoneText, fechaCorta };
})();
