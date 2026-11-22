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

// Internet lenta (4G fraco): se a rede não responder em PRAZO ms e houver cópia guardada, abre a cópia;
// a busca continua por trás e guarda a versão nova para a próxima vez.
const PRAZO = 3500;

self.addEventListener('fetch', (ev) => {
  const pedido = ev.request;
  if (pedido.method !== 'GET' || new URL(pedido.url).origin !== self.location.origin) return;
  const daRede = fetch(pedido).then((resp) => {
    if (resp.ok) {
      const copia = resp.clone();
      caches.open(CACHE).then((c) => c.put(pedido, copia));
    }
    return resp;
  });
  ev.waitUntil(daRede.catch(() => {}));
  const guardado = () => caches.match(pedido, { ignoreSearch: true });
  ev.respondWith(
    new Promise((ok) => {
      let feito = false;
      const responder = (r) => {
        if (!feito && r) {
          feito = true;
          ok(r);
        }
      };
      const prazo = setTimeout(() => guardado().then(responder), PRAZO);
      daRede
        .then((r) => {
          clearTimeout(prazo);
          responder(r);
        })
        .catch(() => {
          clearTimeout(prazo);
          guardado().then((g) => (feito ? null : ok(g || Response.error())));
        });
    }),
  );
});
