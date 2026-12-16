/*
 * Configuracion centralizada del flujo de carrito y pedido por WhatsApp.
 * Edita solo los valores de aqui abajo -- no hace falta tocar cart.js ni checkout.js.
 */
window.BOOMART_CHECKOUT = {
  // Numero de WhatsApp de atencion y recepcion de pedidos (formato: codigo de pais + numero, sin + ni espacios).
  whatsappNumber: "51925666542",

  // Desde el 11/12/2026 toda venta web se paga al 100 % (ya no hay adelanto del 50 %).
  // Los pedidos personalizados o muy grandes siguen coordinándose por WhatsApp.
  advanceRate: 1,

  // Pago en línea con Culqi (tarjeta y Yape), modo de prueba. publicKey es la llave
  // PÚBLICA (pk_test_... / pk_live_...): es segura en el navegador. La llave SECRETA
  // nunca va aquí: vive solo como secreto del servidor (CULQI_SECRET_KEY en Supabase).
  // Mientras publicKey esté vacía, la opción de pago en línea se oculta.
  culqi: {
    publicKey: "pk_live_RPKMqxUkPdSQV4mp",
    // false = ventana flotante de Culqi en pantalla completa (se cierra el carrito mientras se paga).
    // true = formulario pequeño dentro del carrito.
    embedded: false,
    functionsUrl: "https://sasqusmvysbvqiggdmuj.supabase.co/functions/v1",
    paidPage: "/pedido-pagado/",
    title: "BoomArt"
  },

  // Plazo de fabricacion en horas utiles, contado desde la validacion del pago.
  productionHours: 48,

  // Origen del taller (solo referencia general, no una direccion exacta de recojo).
  businessOrigin: "San José, Bellavista, Callao",

  // Metodos de pago (pago total). Hay dos tipos:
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
      qrPendiente: false,
      phone: "928034502",
      available: true
    },
    plin: {
      type: "qr",
      label: "Plin",
      holder: "Adrian Jerico Osores Nuñez",
      qrImage: "/assets/payments/plin-qr-adrian.jpg",
      qrPendiente: false,
      phone: "928034502",
      available: true
    },
    interbank: {
      type: "account",
      label: "Interbank",
      accountType: "ahorros en soles",
      holder: "Adrian Jerico Osores Nuñez",
      accountNumber: "2003372795625",
      cci: "00320001337279562531",
      available: true
    },
    bcp: {
      type: "account",
      label: "BCP",
      holder: "Adrian Jerico Osores Nuñez",
      accountNumber: "19221250392041",
      cci: "00219212125039204135",
      available: true
    },
    // type: "culqi" -> pago en línea con Culqi Checkout (tarjeta o Yape). El monto lo
    // calcula el servidor; el navegador solo abre la ventana de Culqi. Reemplaza al
    // enlace de pago de SumUp por WhatsApp (11/12/2026).
    culqi: {
      type: "culqi",
      label: "Tarjeta o Yape en línea",
      gateway: "Culqi",
      available: true
    }
  },

  // Condiciones de entrega (sin saldo desde el 11/12/2026), mostradas antes del pago y usadas
  // tambien en el mensaje de WhatsApp. destinationKey: "lima" | "provincias".
  deliveryTerms: {
    lima: {
      label: "Lima y Callao",
      summary:
        "El envío se coordina por motorizado o agencia según tu distrito; el costo se coordina por WhatsApp y no está incluido en estos importes.",
      balanceCondition: "Tus productos ya quedan pagados; el envío se paga aparte al courier."
    },
    provincias: {
      label: "Provincias",
      summary:
        "El despacho se realiza por Shalom. Tras despachar, BoomArt te envía foto del comprobante de envío y de la caja rotulada; el costo del envío se coordina por WhatsApp y no está incluido en estos importes.",
      balanceCondition:
        "Tus productos ya quedan pagados: tras despachar, BoomArt te entregará el código de recojo en la agencia Shalom."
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
        "Tus productos ya quedan pagados: tras despachar, BoomArt te entregará la clave de recojo en tu tienda o agente Olva.",
      agentNote:
        "Elegiste un agente Olva: los agentes no aceptan pago del envío en destino, así que el envío se paga a BoomArt antes de despachar tu pedido.",
      agentNoteUnknown:
        "Si tu punto de recojo es un agente Olva (y no una tienda Olva), el envío se paga a BoomArt antes de despachar tu pedido: los agentes no aceptan pago en destino."
    }
  }
};
