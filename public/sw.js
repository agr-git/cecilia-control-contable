// Service worker mínimo: solo deja la plataforma instalable en el teléfono (R5, PWA).
// No guarda nada en caché y no hay modo sin conexión: eso es una pregunta abierta en docs/preguntas.md.
// Lo registra components/registrar-sw.tsx.

// Al instalarse, se activa de una vez, sin esperar a que se cierren las pestañas abiertas.
self.addEventListener("install", () => {
  self.skipWaiting();
});

// Al activarse, toma el control de las pestañas que ya estaban abiertas.
self.addEventListener("activate", (evento) => {
  evento.waitUntil(self.clients.claim());
});

// Algunos navegadores piden un manejador de fetch para ofrecer «Instalar». Este no responde nada:
// sin llamar a respondWith, cada petición sigue a la red como si no hubiera service worker.
self.addEventListener("fetch", () => {});
