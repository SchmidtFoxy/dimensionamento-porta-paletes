// Service worker do configurador instalado.
// Estratégia "rede primeiro": sempre busca a versão mais nova no servidor e guarda uma cópia;
// sem conexão, usa a cópia guardada. Assim uma atualização publicada aparece na hora e o
// aplicativo ainda abre offline.
const CACHE = 'porta-paletes-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (ev) => {
  ev.waitUntil(
    caches
      .keys()
      .then((nomes) => Promise.all(nomes.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (ev) => {
  const pedido = ev.request;
  if (pedido.method !== 'GET' || new URL(pedido.url).origin !== self.location.origin) return;
  ev.respondWith(
    fetch(pedido)
      .then((resp) => {
        if (resp.ok) {
          const copia = resp.clone();
          caches.open(CACHE).then((c) => c.put(pedido, copia));
        }
        return resp;
      })
      .catch(() => caches.match(pedido, { ignoreSearch: true }).then((guardado) => guardado || Response.error())),
  );
});
