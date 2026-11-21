// Etiquetas de endereço para as longarinas: código legível (Rua-Prédio-Nível-Apartamento) e código de
// barras Code 128 (subconjunto B), feito aqui mesmo, sem bibliotecas. O código de barras lê exatamente
// o texto do endereço (ex.: 02-015-3-1), como os coletores dos WMS esperam.

import { type Endereco, enderecamento } from './enderecos.ts';
import type { RackConfig } from './modelo.ts';
import { h } from './painel.ts';

/**
 * Larguras (em módulos) de barra, espaço, barra, espaço, barra, espaço de cada símbolo do Code 128,
 * do valor 0 ao 106. 103 a 105 são os inícios (A, B, C) e 106 é o fim (que tem uma barra a mais).
 */
export const PADROES_CODE128 = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];

const INICIO_B = 104;
const FIM = 106;

/** Símbolos (valores) do Code 128-B para um texto ASCII imprimível, com início, verificador e fim. */
export function simbolosCode128(texto: string): number[] {
  const valores = [...texto].map((ch) => {
    const c = ch.charCodeAt(0);
    if (c < 32 || c > 126) throw new Error(`caractere fora do Code 128-B: ${ch}`);
    return c - 32;
  });
  // dígito verificador: início + soma de (posição × valor), módulo 103
  const soma = valores.reduce((s, v, i) => s + v * (i + 1), INICIO_B);
  return [INICIO_B, ...valores, soma % 103, FIM];
}

/** Larguras alternadas (barra, espaço, barra...) de todo o código, sem as margens. */
export function largurasCode128(texto: string): number[] {
  return simbolosCode128(texto).flatMap((s) => [...PADROES_CODE128[s]].map(Number));
}

/** SVG do código de barras (barras pretas sobre branco, com margem de 10 módulos de cada lado). */
export function svgCode128(texto: string, altura = 40): string {
  const larg = largurasCode128(texto);
  const margem = 10;
  const total = larg.reduce((s, w) => s + w, 0) + margem * 2;
  let x = margem;
  let barras = '';
  larg.forEach((w, i) => {
    if (i % 2 === 0) barras += `<rect x="${x}" y="0" width="${w}" height="${altura}"/>`;
    x += w;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" class="rc-codigo-barras" viewBox="0 0 ${total} ${altura}" preserveAspectRatio="none" shape-rendering="crispEdges"><rect width="${total}" height="${altura}" fill="#fff"/><g fill="#000">${barras}</g></svg>`;
}

/** Endereços das etiquetas, de uma rua ou de todas, na ordem de colagem (rua, prédio, nível, apto). */
export function enderecosParaEtiquetas(cfg: RackConfig, rua: number | null): Endereco[] {
  return enderecamento(cfg).enderecos.filter((e) => rua === null || e.rua === rua);
}

// ---------------------------------------------------------------- tela e impressão

/** Uma etiqueta: endereço grande, detalhe por extenso e o código de barras. */
function etiqueta(e: Endereco): HTMLElement {
  const el = h(
    'div',
    { class: 'rc-etq' },
    h('b', {}, e.codigo),
    h('span', {}, `Rua ${String(e.rua).padStart(2, '0')} · Prédio ${String(e.predio).padStart(3, '0')} · Nível ${e.nivel} · Apto ${e.apto}`),
  );
  el.insertAdjacentHTML('beforeend', svgCode128(e.codigo));
  return el;
}

/** Imprime as etiquetas (folha A4 com 24 etiquetas de 70 × 37 mm). */
export function imprimirEtiquetas(lista: Endereco[]): void {
  document.querySelectorAll('body > .rc-relatorio').forEach((x) => x.remove());
  const folha = h('div', { class: 'rc-relatorio rc-etiquetas' }, ...lista.map(etiqueta));
  document.body.append(folha);
  document.body.classList.add('rc-imprimindo');
  const limpar = () => {
    document.body.classList.remove('rc-imprimindo');
    folha.remove();
    window.removeEventListener('afterprint', limpar);
  };
  window.addEventListener('afterprint', limpar);
  setTimeout(() => window.print(), 80);
}

/** Janela "Etiquetas de endereço": escolhe a rua, mostra uma amostra e imprime. */
export function abrirEtiquetas(raiz: HTMLElement, cfg: RackConfig): void {
  const { ruas } = enderecamento(cfg);
  const sel = h('select', {}, h('option', { value: '' }, 'Todas as ruas'), ...ruas.map((r) => h('option', { value: String(r.numero) }, `Rua ${String(r.numero).padStart(2, '0')}`)));
  const info = h('p', { class: 'rc-nota' });
  const amostra = h('div', { class: 'rc-etq-amostra' });
  const btn = h('button', { type: 'button', class: 'rc-btn primario' }, 'Imprimir');
  const lista = () => enderecosParaEtiquetas(cfg, sel.value ? Number(sel.value) : null);
  const atualizar = () => {
    const l = lista();
    const folhas = Math.ceil(l.length / 24);
    info.textContent = `${l.length.toLocaleString('pt-BR')} etiqueta(s) · ${folhas.toLocaleString('pt-BR')} folha(s) A4 de 24 (70 × 37 mm).`;
    amostra.replaceChildren(...l.slice(0, 2).map(etiqueta));
    btn.disabled = !l.length;
  };
  sel.addEventListener('change', atualizar);
  const dlg = h(
    'dialog',
    { class: 'rc-dialogo rc-dialogo-medio' },
    h(
      'div',
      { class: 'rc-calc' },
      h('header', {}, h('h2', {}, 'Etiquetas de endereço'), h('span', { class: 'rc-espaco' }), h('button', { type: 'button', class: 'rc-icone neutro', 'aria-label': 'Fechar', onclick: () => dlg.close() }, '✕')),
      h(
        'div',
        { class: 'rc-etq-corpo' },
        h('label', { class: 'rc-campo' }, h('span', { class: 'rc-rotulo' }, 'Imprimir'), h('span', { class: 'rc-controle' }, sel)),
        info,
        amostra,
        h('p', { class: 'rc-dica-txt' }, 'O código de barras (Code 128) lê o próprio endereço, como os coletores dos sistemas de armazém. Antes de imprimir tudo, teste uma folha com o seu leitor.'),
      ),
      h('footer', {}, h('button', { type: 'button', class: 'rc-btn', onclick: () => dlg.close() }, 'Fechar'), btn),
    ),
  );
  btn.addEventListener('click', () => {
    const l = lista();
    if (l.length > 3000 && !confirm(`São ${l.length.toLocaleString('pt-BR')} etiquetas: a impressão pode demorar. Dica: imprima uma rua por vez. Continuar?`)) return;
    dlg.close();
    imprimirEtiquetas(l);
  });
  dlg.addEventListener('close', () => dlg.remove());
  raiz.append(dlg);
  atualizar();
  dlg.showModal();
}
