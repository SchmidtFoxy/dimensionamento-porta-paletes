// Entrada do protótipo autônomo (dist/index.html).
import { fecharAbertura, mostrarAbertura } from './abertura.ts';
import { mount } from './app.ts';
import { definirCatalogo } from './catalogo.ts';
import { prepararInstalacao } from './instalar.ts';

const estilo = document.createElement('style');
estilo.textContent = 'html,body,#app{height:100%;margin:0}';
document.head.append(estilo);

/**
 * Se houver um catalogo.json ao lado do index.html, ele substitui o catálogo embutido.
 * Só funciona quando a página é servida por HTTP(S); aberto direto do disco (file://) o
 * navegador bloqueia a leitura e o catálogo embutido é usado.
 */
async function carregarCatalogo(): Promise<void> {
  if (!location.protocol.startsWith('http')) return;
  try {
    const resp = await fetch('./catalogo.json', { cache: 'no-cache', signal: AbortSignal.timeout(2500) });
    if (!resp.ok) return;
    // sem catalogo.json, muitos servidores devolvem a própria página (HTML): não é erro
    if (!(resp.headers.get('content-type') ?? '').includes('json')) return;
    const trocadas = definirCatalogo(await resp.json(), 'catalogo.json');
    if (!trocadas.length) console.warn('catalogo.json encontrado, mas sem nenhuma lista válida; usando o catálogo embutido.');
  } catch (erro) {
    // 404 em servidores que devolvem HTML, JSON inválido, tempo esgotado: segue com o embutido
    console.warn('catalogo.json não carregado; usando o catálogo embutido.', erro);
  }
}

mostrarAbertura();

carregarCatalogo().finally(() => {
  const inst = mount(document.getElementById('app')!, { persistir: true, linkNoEndereco: true });
  // exposto para depuração no console do navegador
  (window as unknown as Record<string, unknown>).rack = inst;
  prepararInstalacao();
  fecharAbertura();
});
