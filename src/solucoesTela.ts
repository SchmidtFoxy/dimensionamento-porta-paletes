// Janela "Comparar soluções": o espaço livre (comprimento × largura × pé-direito) e, para cada produto,
// quantas posições cabem, quantas se pega direto e a regra de saída. "Usar" abre a solução como projeto.

import type { RackConfig } from './modelo.ts';
import { h } from './painel.ts';
import { CORREDOR_MANOBRA, compararSolucoes, type Solucao } from './solucoes.ts';
import { resumoProduto } from './produtos.ts';
import { pares } from './relatorio.ts';
import { svgAutonomo, svgComEstilo } from './vistas2d.ts';

export interface ApiSolucoes {
  atual: () => RackConfig;
  /** Abre a solução escolhida como o projeto (dá para desfazer) */
  usar: (cfg: RackConfig) => void;
}

const fmt = (n: number): string => n.toLocaleString('pt-BR');
const m = (mm: number): string => `${(mm / 1000).toLocaleString('pt-BR')} m`;

/** Folha para o cliente: o espaço, a tabela e a planta de cada solução */
export function imprimirComparacao(base: RackConfig, espaco: [number, number, number], sol: Solucao[]): void {
  document.querySelectorAll('body > .rc-relatorio').forEach((x) => x.remove());
  const [a, mes, dd] = (base.projeto.data || new Date().toISOString().slice(0, 10)).split('-');
  const linhas = sol.map((s) =>
    h('tr', {}, h('td', {}, s.nome), h('td', { class: 'num' }, fmt(s.posicoes)), h('td', { class: 'num' }, `${fmt(s.acessiveis)} (${Math.round((s.acessiveis / Math.max(1, s.posicoes)) * 100)}%)`), h('td', {}, s.regra), h('td', { class: 'num' }, s.acoKg ? `${(s.acoKg / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} t` : '—'), h('td', { class: 'num' }, s.diasMontagem ? `≈ ${s.diasMontagem} dias` : '—')),
  );
  const figuras = sol.map((s) => {
    const caixa = h('div', { class: 'rel-desenho' });
    // SVG gerado pelo próprio configurador
    caixa.innerHTML = s.produto === 'portaPaletes' ? svgAutonomo('planta', s.cfg) : svgComEstilo(resumoProduto(s.cfg)?.desenho('planta') ?? '');
    return h('figure', { class: 'rel-figura' }, h('figcaption', {}, `${s.nome} — ${fmt(s.posicoes)} posições`), caixa);
  });
  const rel = h(
    'div',
    { class: 'rc-relatorio' },
    h('header', { class: 'rel-topo' }, h('h1', {}, 'Comparação de soluções de armazenagem'), pares([['Projeto', base.projeto.nome], ['Cliente', base.projeto.cliente || '—'], ['Data', `${dd}/${mes}/${a}`], ['Espaço livre', `${m(espaco[0])} × ${m(espaco[1])}, pé-direito ${m(espaco[2])}`], ['Palete', `${base.palete.largura} × ${base.palete.profundidade} × ${base.palete.alturaCarga} mm, ${fmt(base.rapido.pesoPalete)} kg`]])),
    h('section', {}, h('h2', {}, 'Resumo'), h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Solução'), h('th', { class: 'num' }, 'Posições'), h('th', { class: 'num' }, 'Acesso direto'), h('th', {}, 'Saída'), h('th', { class: 'num' }, 'Aço estrutural'), h('th', { class: 'num' }, 'Montagem'))), h('tbody', {}, ...linhas))),
    h('p', {}, `Corredor de manobra de ${m(CORREDOR_MANOBRA)} na frente das ruas e canais (no dinâmico, um de cada lado). "Acesso direto" são os paletes que se pega sem mexer em outro. Aço: colunas, longarinas, trilhos e vigas; montagem: prazo de referência com a equipe da proposta. Estimativa de pré-projeto: a solução escolhida é detalhada e verificada no projeto executivo.`),
    h('section', {}, h('h2', {}, 'Plantas'), ...figuras),
  );
  document.body.append(rel);
  document.body.classList.add('rc-imprimindo');
  const limpar = () => {
    document.body.classList.remove('rc-imprimindo');
    rel.remove();
    window.removeEventListener('afterprint', limpar);
  };
  window.addEventListener('afterprint', limpar);
  setTimeout(() => window.print(), 120);
}

export function abrirSolucoes(raiz: HTMLElement, api: ApiSolucoes): void {
  const base = api.atual();
  const campo = (rotulo: string, valor: number, min: number, max: number) => {
    const el = h('input', { type: 'number', min, max, step: 100, value: valor, inputmode: 'numeric' }) as HTMLInputElement;
    return { el, rot: h('label', { class: 'rc-campo' }, h('span', { class: 'rc-rotulo' }, rotulo), h('div', { class: 'rc-controle' }, el)) };
  };
  const comp = campo('Comprimento (mm)', base.galpao.comprimento, 5000, 300000);
  const larg = campo('Largura (mm)', base.galpao.largura, 5000, 300000);
  const pd = campo('Pé-direito livre (mm)', base.checklist.peDireito || 10000, 3000, 30000);
  const saida = h('div', { class: 'rc-solucoes-saida', 'aria-live': 'polite' });

  const comparar = (): void => {
    const v = [comp, larg, pd].map((c) => Number(c.el.value));
    if (v.some((x, i) => !Number.isFinite(x) || x < Number([comp, larg, pd][i].el.min))) {
      saida.replaceChildren(h('p', { class: 'rc-dica-txt' }, 'Informe o comprimento e a largura (a partir de 5 m) e o pé-direito (a partir de 3 m).'));
      return;
    }
    const sol = compararSolucoes(base, v[0], v[1], v[2]);
    if (!sol.length) {
      saida.replaceChildren(h('p', { class: 'rc-dica-txt' }, 'Nenhum produto coube neste espaço com o palete do projeto.'));
      return;
    }
    const maior = Math.max(...sol.map((s) => s.posicoes));
    const linha = (s: Solucao) =>
      h(
        'tr',
        {},
        h('th', { scope: 'row' }, s.nome, s.ok ? null : h('small', { class: 'rc-solucoes-alerta' }, ' revisar')),
        h('td', { class: 'num' }, h('b', {}, fmt(s.posicoes)), h('span', { class: 'rc-solucoes-barra', style: `--p:${(s.posicoes / maior) * 100}%`, 'aria-hidden': 'true' })),
        h('td', { class: 'num' }, `${fmt(s.acessiveis)} (${Math.round((s.acessiveis / Math.max(1, s.posicoes)) * 100)}%)`),
        h('td', {}, s.regra),
        h('td', { class: 'num' }, s.acoKg ? `${(s.acoKg / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} t` : '—', s.acoKg && s.posicoes ? h('small', {}, ` ${Math.round(s.acoKg / s.posicoes)} kg/pos.`) : null),
        h('td', { class: 'num' }, s.diasMontagem ? `≈ ${s.diasMontagem} d` : '—'),
        h(
          'td',
          {},
          h(
            'button',
            {
              type: 'button',
              class: 'rc-btn',
              onclick: () => {
                dlg.close();
                api.usar(s.cfg);
              },
            },
            'Usar',
          ),
        ),
      );
    saida.replaceChildren(
      h(
        'div',
        { class: 'rc-tabela-rolagem' },
        h(
          'table',
          { class: 'rc-tabela rc-solucoes' },
          h('thead', {}, h('tr', {}, h('th', {}, 'Produto'), h('th', { class: 'num' }, 'Posições'), h('th', { class: 'num' }, 'Acesso direto'), h('th', {}, 'Saída'), h('th', { class: 'num' }, 'Aço'), h('th', { class: 'num' }, 'Montagem'), h('th', {}, ''))),
          h('tbody', {}, ...sol.map(linha)),
        ),
      ),
      h('div', { class: 'rc-acoes' }, h('button', { type: 'button', class: 'rc-btn', onclick: () => imprimirComparacao(base, [v[0], v[1], v[2]], sol) }, 'Imprimir comparação (PDF)')),
      h(
        'p',
        { class: 'rc-dica-txt' },
        `Com o palete do projeto (${base.palete.largura} × ${base.palete.profundidade} × ${base.palete.alturaCarga} mm, ${fmt(base.rapido.pesoPalete)} kg). Corredor de manobra de ${(CORREDOR_MANOBRA / 1000).toLocaleString('pt-BR')} m (no dinâmico, um de cada lado). "Acesso direto" são os paletes que se pega sem mexer em outro. Aço: colunas, longarinas, trilhos e vigas; montagem: prazo de referência com a equipe da proposta. Estimativa para comparar: o projeto escolhido segue para ajuste nas etapas.`,
      ),
    );
  };

  const dlg = h(
    'dialog',
    { class: 'rc-dialogo rc-dialogo-medio' },
    h(
      'form',
      {
        class: 'rc-calc',
        onsubmit: (e: Event) => {
          e.preventDefault();
          comparar();
        },
      },
      h('header', {}, h('h2', {}, 'Comparar soluções para um espaço'), h('span', { class: 'rc-espaco' }), h('button', { type: 'button', class: 'rc-icone neutro', 'aria-label': 'Fechar', onclick: () => dlg.close() }, '✕')),
      h('p', { class: 'rc-dica-txt' }, 'Informe a área livre: o configurador monta cada produto nela e mostra quantas posições cabem e com que acesso.'),
      h('div', { class: 'rc-grade' }, comp.rot, larg.rot, pd.rot),
      h('div', { class: 'rc-acoes' }, h('button', { type: 'submit', class: 'rc-btn primario' }, 'Comparar')),
      saida,
    ),
  );
  dlg.addEventListener('close', () => dlg.remove());
  raiz.append(dlg);
  dlg.showModal();
  comparar();
}
