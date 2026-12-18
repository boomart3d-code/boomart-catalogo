/* Servicio mínimo de la app «Venta BA»: permite instalarla en Android. No guarda nada en caché
 * (siempre pide la versión vigente a boomart.pe), así nunca se queda con una versión vieja. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => { /* red directa */ });
