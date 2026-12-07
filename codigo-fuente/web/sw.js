// Service worker de DanzApp: guarda en la tablet la planilla del juez y sus archivos para que la
// página vuelva a abrir aunque se recargue sin Wi-Fi. Los datos (/api/) nunca se guardan acá:
// las notas pendientes las maneja la página (envioNotas.js).
const CACHE = "danzapp-planilla-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (evento) => evento.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (evento) => {
  const pedido = evento.request;
  const url = new URL(pedido.url);
  if (pedido.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  // Planilla del juez: primero la red (para tener siempre la última versión); sin red, la guardada.
  if (pedido.mode === "navigate" && url.pathname.startsWith("/juez/")) {
    evento.respondWith(
      fetch(pedido)
        .then((respuesta) => {
          if (respuesta.ok) {
            const copia = respuesta.clone();
            caches.open(CACHE).then((cache) => cache.put(pedido, copia));
          }
          return respuesta;
        })
        .catch(() => caches.match(pedido)),
    );
    return;
  }
  // Archivos de la página (JS, CSS, tipografías): tienen nombre único por versión, se guardan una vez.
  if (url.pathname.startsWith("/assets/")) {
    evento.respondWith(
      caches.match(pedido).then(
        (guardada) =>
          guardada ||
          fetch(pedido).then((respuesta) => {
            if (respuesta.ok) {
              const copia = respuesta.clone();
              caches.open(CACHE).then((cache) => cache.put(pedido, copia));
            }
            return respuesta;
          }),
      ),
    );
  }
});
