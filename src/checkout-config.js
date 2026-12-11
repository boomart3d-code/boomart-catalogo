/*
 * Configuracion centralizada del flujo de carrito y pedido por WhatsApp.
 * Edita solo los valores de aqui abajo -- no hace falta tocar cart.js ni checkout.js.
 */
window.BOOMART_CHECKOUT = {
  // Numero de WhatsApp de atencion y recepcion de pedidos (formato: codigo de pais + numero, sin + ni espacios).
  whatsappNumber: "51925666542",

  // Porcentaje de adelanto sobre el total de productos (0.5 = 50%).
  advanceRate: 0.5,

  // Plazo de fabricacion en horas utiles, contado desde la validacion del adelanto.
  productionHours: 48,

  // Origen del taller (solo referencia general, no una direccion exacta de recojo).
  businessOrigin: "San José, Bellavista, Callao",

  // Metodos de pago del adelanto. Hay dos tipos:
  //  - type: "qr"      -> Yape/Plin: muestra el QR, boton de descarga, titular y
  //                       numero (con boton Copiar). Pon available:true cuando la
  //                       imagen del QR real este lista en assets/payments/.
  //  - type: "account" -> Interbank/BCP: muestra titular, numero de cuenta (con
  //                       boton Copiar) y, si completas "cci", tambien el CCI con
  //                       su propio boton Copiar. Deja cci: "" mientras no lo tengas
  //                       -- esa fila simplemente no se muestra.
  // El titular ("holder") sale siempre igual en las 4 opciones: cambialo aqui una
  // sola vez si hiciera falta. Mientras available sea false (o falte el numero),
  // la web muestra ese metodo como "No disponible" y no inventa datos.
  // Un valor que contiene "[PEGAR" es un marcador pendiente (11/12/2026, datos a nombre de
  // Adrian): la web no lo muestra y scripts/test-datos-vendedor.mjs falla mientras quede alguno.
  paymentMethods: {
    yape: {
      type: "qr",
      label: "Yape",
      holder: "Adrian Jerico Osores Nuñez",
      qrImage: "/assets/payments/yape-qr-adrian.jpg",
      // Mientras el QR nuevo no este en assets/payments/, true: se paga por numero y no se muestra imagen.
      qrPendiente: true,
      phone: "928034502",
      available: true
    },
    plin: {
      type: "qr",
      label: "Plin",
      holder: "Adrian Jerico Osores Nuñez",
      qrImage: "/assets/payments/plin-qr-adrian.jpg",
      qrPendiente: true,
      phone: "928034502",
      available: true
    },
    interbank: {
      type: "account",
      label: "Interbank",
      accountType: "ahorros en soles",
      holder: "Adrian Jerico Osores Nuñez",
      accountNumber: "[PEGAR AQUÍ N.º DE CUENTA INTERBANK]",
      cci: "[PEGAR AQUÍ CCI INTERBANK]",
      available: true
    },
    bcp: {
      type: "account",
      label: "BCP",
      holder: "Adrian Jerico Osores Nuñez",
      accountNumber: "[PEGAR AQUÍ N.º DE CUENTA BCP]",
      cci: "[PEGAR AQUÍ CCI BCP]",
      available: true
    },
    // type: "link" -> pago con tarjeta mediante ENLACE DE PAGO: no se muestra
    // ningun dato de cuenta; la web solo resume el monto y abre WhatsApp pidiendo
    // el enlace, que BoomArt crea a mano en la pasarela. "gateway" es el nombre
    // que ve el cliente (da confianza antes de ingresar su tarjeta). Pon
    // available:false para ocultarlo/desactivarlo hasta que la cuenta este validada.
    tarjeta: {
      type: "link",
      label: "Tarjeta de crédito/débito",
      gateway: "SumUp",
      available: true
    }
  },

  // Texto del mensaje de WhatsApp cuando el cliente elige pagar con tarjeta.
  // Marcadores: {nombre} {apellido} {pedido} {modalidad} {monto} {pasarela}
  // {destino} {correo}. Una linea en blanco = "" en la lista.
  cardPaymentMessage: [
    "Hola, BoomArt. Soy {nombre} {apellido} y quiero pagar mi compra con tarjeta de crédito/débito.",
    "",
    "{pedido}",
    "",
    "Modalidad: {modalidad}",
    "Monto a pagar con tarjeta: {monto}",
    "Destino: {destino}",
    "Correo: {correo}",
    "",
    "Por favor, envíenme el enlace de pago de {pasarela} por {monto}."
  ],

  // Condiciones de entrega y cobro del saldo, mostradas antes del pago y usadas
  // tambien en el mensaje de WhatsApp. destinationKey: "lima" | "provincias".
  deliveryTerms: {
    lima: {
      label: "Lima y Callao",
      summary:
        "El envío se coordina por motorizado o agencia según tu distrito; el costo se coordina por WhatsApp y no está incluido en estos importes.",
      balanceCondition: "Pagarás el saldo de los productos cuando recibas tu pedido."
    },
    provincias: {
      label: "Provincias",
      summary:
        "El despacho se realiza por Shalom. Tras despachar, BoomArt te envía foto del comprobante de envío y de la caja rotulada; el costo del envío se coordina por WhatsApp y no está incluido en estos importes.",
      balanceCondition:
        "Pagarás el saldo de los productos y, tras validarlo, BoomArt te entregará el código de recojo en la agencia Shalom."
    },
    // Envío por Olva (delivery_method "olva"): mismo esquema que Shalom. Regla de Adrián
    // (2026-11-22): los agentes Olva no aceptan pago del envío en destino, así que con un
    // agente el envío se paga antes de despachar. agentNote se muestra si el punto elegido
    // es un agente; agentNoteUnknown, si no se pudo saber si es tienda o agente.
    olva: {
      label: "Provincias",
      summary:
        "El despacho se realiza por Olva. Tras despachar, BoomArt te envía foto del comprobante de envío y de la caja rotulada; el costo del envío se coordina por WhatsApp y no está incluido en estos importes.",
      balanceCondition:
        "Pagarás el saldo de los productos cuando recibas la foto del comprobante de envío y, tras validarlo, BoomArt te entregará la clave de recojo en tu tienda o agente Olva.",
      agentNote:
        "Elegiste un agente Olva: los agentes no aceptan pago del envío en destino, así que el envío se paga a BoomArt antes de despachar tu pedido.",
      agentNoteUnknown:
        "Si tu punto de recojo es un agente Olva (y no una tienda Olva), el envío se paga a BoomArt antes de despachar tu pedido: los agentes no aceptan pago en destino."
    }
  }
};
