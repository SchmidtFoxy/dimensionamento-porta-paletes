// Servidor local do projeto (substitui o servidor do Vite). Só o Node, sem pacotes.
//
//   node ferramentas/servidor.mjs --dev     desenvolvimento: empacota na hora, a cada alteração
//                                           em src/ ou index.html, e recarrega a página sozinho
//   node ferramentas/servidor.mjs           serve a pasta dist/ como está (conferir o build)
//
// Opções: --porta 4173 (padrão 5173 no --dev e 4173 sem ele).

import { existsSync, readFileSync, statSync, watch } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gerarPagina } from './empacotar.mjs';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dev = process.argv.includes('--dev');
const iPorta = process.argv.indexOf('--porta');
const porta = iPorta > 0 ? Number(process.argv[iPorta + 1]) : dev ? 5173 : 4173;

const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};

// recarga automática: a página escuta /__recarga (eventos do servidor) e recarrega quando o build muda
const clientes = new Set();
// A conexão é fechada antes de recarregar e ao sair da página: o navegador só abre 6 conexões por
// endereço, e conexões esquecidas abertas travam a página depois de algumas recargas.
const SCRIPT_RECARGA = `(() => {
  const es = new EventSource('/__recarga');
  es.addEventListener('recarregar', () => { es.close(); location.reload(); });
  addEventListener('pagehide', () => es.close());
})();`;

let pagina = '';
let erro = '';
function reempacotar() {
  try {
    pagina = gerarPagina(SCRIPT_RECARGA).html;
    erro = '';
    console.log(`[${new Date().toLocaleTimeString()}] empacotado`);
  } catch (e) {
    erro = e.message;
    console.error(`[${new Date().toLocaleTimeString()}] erro: ${e.message}`);
  }
  // avisa e encerra cada conexão: a página nova abre a sua
  for (const c of clientes) c.end('event: recarregar\ndata: 1\n\n');
  clientes.clear();
}

if (dev) {
  reempacotar();
  let espera = 0;
  const aoMudar = () => {
    clearTimeout(espera);
    espera = setTimeout(reempacotar, 80);
  };
  watch(join(RAIZ, 'src'), { recursive: true }, aoMudar);
  watch(join(RAIZ, 'index.html'), aoMudar);
}

/** Arquivo dentro de `pasta` para o caminho pedido, sem deixar sair dela. */
function arquivoEm(pasta, caminho) {
  const alvo = normalize(join(pasta, decodeURIComponent(caminho)));
  if (alvo !== pasta && !alvo.startsWith(pasta + sep)) return null;
  return existsSync(alvo) && statSync(alvo).isFile() ? alvo : null;
}

const servidor = createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  let caminho = url.pathname;
  if (dev && caminho === '/__recarga') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
    res.write(': conectado\n\n');
    clientes.add(res);
    req.on('close', () => clientes.delete(res));
    return;
  }
  if (caminho === '/' || caminho === '/index.html') {
    if (dev) {
      res.writeHead(erro ? 500 : 200, { 'content-type': TIPOS['.html'], 'cache-control': 'no-store' });
      res.end(erro ? `<pre style="font:14px monospace;padding:16px;color:#b00">Erro no empacotamento:\n\n${erro.replace(/</g, '&lt;')}</pre><script>${SCRIPT_RECARGA}</script>` : pagina);
      return;
    }
    caminho = '/index.html';
  }
  const pastas = dev ? [join(RAIZ, 'public')] : [join(RAIZ, 'dist')];
  for (const pasta of pastas) {
    const arq = arquivoEm(pasta, caminho);
    if (arq) {
      res.writeHead(200, { 'content-type': TIPOS[extname(arq).toLowerCase()] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
      res.end(readFileSync(arq));
      return;
    }
  }
  res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
  res.end('não encontrado');
});

servidor.listen(porta, '127.0.0.1', () => {
  console.log(`${dev ? 'desenvolvimento' : 'dist/'} em http://localhost:${porta}`);
});
