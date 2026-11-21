// Manual didático das peças (material de treinamento para quem está chegando): para cada produto, o que ele
// é, como as peças se juntam (sequência de montagem com imagens 3D), cada peça com imagem, o que é, para que
// serve, onde vai, como se monta e o que conferir, um glossário dos outros nomes e regras básicas de
// segurança. Sai pela impressão do navegador ("Salvar como PDF") e em Word (mesmo conteúdo).

import { BANCO_PECAS, PRODUTO_DIDATICO, fichasDoProduto } from './bancoPecas.ts';
import type { ClassePeca } from './bim.ts';
import { cartaoPeca, comProduto, usoNoProjeto } from './catalogoPecasTela.ts';
import type { EtapaImagem } from './manualMontagem.ts';
import { figurasMontagem, imprimirQuandoCarregar } from './manualMontagem.ts';
import type { Produto, RackConfig } from './modelo.ts';
import { h } from './painel.ts';
import { pares } from './relatorio.ts';

export interface ImagensProduto {
  pecas: Map<ClassePeca, string>;
  etapas: EtapaImagem[];
}

export const SEGURANCA = [
  'Nunca suba na estrutura: use plataforma ou PTA. Acima de 2 m, cinto preso em ponto seguro (NR-35).',
  'Respeite a carga da placa de capacidade de cada nível; na dúvida, pergunte.',
  'Batida de empilhadeira em coluna ou longarina: avise na hora. Peça danificada se troca, não se desempena.',
  'Ninguém embaixo de carga sendo içada ou de peça sendo montada.',
  'Não retire travas, diagonais, distanciadores ou travamentos para "ganhar espaço".',
];

/** Seção de um produto (o manual de um produto, ou um capítulo do catálogo completo) */
function secaoProduto(cfg: RackConfig, produto: Produto, img: ImagensProduto, capitulo: string, quebra: boolean): HTMLElement[] {
  const d = PRODUTO_DIDATICO[produto];
  const base = comProduto(cfg, produto);
  const uso = usoNoProjeto(base);
  const fichas = fichasDoProduto(produto);
  return [
    h('h2', { class: quebra ? 'rel-quebra mt-secao' : 'mt-secao' }, `${capitulo}${d.nome}`),
    h('p', {}, d.texto),
    h('p', {}, h('b', {}, 'Acesso aos paletes: '), d.acesso),
    h('h3', {}, 'As peças, de baixo para cima'),
    h('p', { class: 'rel-fraco' }, `${fichas.length} tipos de peça. Na imagem, a peça aparece em destaque (rosa) na estrutura do projeto "${cfg.projeto.nome || 'aberto'}". As que não aparecem no 3D (chumbadores, travas, roletes…) estão descritas sem imagem.`),
    h('div', { class: 'mp-pecas' }, ...fichas.map((f) => cartaoPeca(f, f.classe ? img.pecas.get(f.classe) : undefined, f.classe ? uso.get(f.classe) : undefined))),
    ...(img.etapas.length ? [h('h3', { class: 'rel-quebra' }, 'Como as peças se juntam'), ...figurasMontagem(img.etapas).slice(1)] : []),
  ];
}

/** Manual didático: um produto ou vários (catálogo completo) */
export function montarManualPecas(cfg: RackConfig, produtos: Produto[], imagens: Map<Produto, ImagensProduto>): HTMLElement {
  const [a, m, d] = (cfg.projeto.data || new Date().toISOString().slice(0, 10)).split('-');
  const varios = produtos.length > 1;
  const doc = h(
    'div',
    { class: 'rc-relatorio rc-manual rc-manual-pecas' },
    h(
      'section',
      { class: 'mt-capa' },
      h('h1', {}, varios ? 'Catálogo de peças' : 'Manual didático das peças'),
      h('p', { class: 'mt-sub' }, varios ? 'Estruturas de armazenagem — todos os produtos' : PRODUTO_DIDATICO[produtos[0]].nome),
      pares([
        ['Para', 'Treinamento de quem está chegando: vendas, projeto, montagem e manutenção'],
        ['Projeto de referência', cfg.projeto.nome || '—'],
        ['Data', `${d}/${m}/${a}`],
      ]),
      h('p', { class: 'rel-fraco' }, 'Material de referência: os textos são genéricos e as imagens usam o projeto aberto como exemplo. Perfis, medidas e capacidades de cada obra são os do projeto dela.'),
      h('h2', {}, 'Sumário'),
      h('ol', { class: 'mt-sumario' }, ...produtos.map((p) => h('li', {}, PRODUTO_DIDATICO[p].nome)), h('li', {}, 'Outros nomes das peças'), h('li', {}, 'Segurança: o básico')),
    ),
    ...produtos.flatMap((p, i) => secaoProduto(cfg, p, imagens.get(p) ?? { pecas: new Map(), etapas: [] }, `${i + 1}. `, true)),
    h('h2', { class: 'rel-quebra mt-secao' }, `${produtos.length + 1}. Outros nomes das peças`),
    h('p', { class: 'rel-fraco' }, 'Na obra, nos catálogos e com os clientes a mesma peça aparece com nomes diferentes.'),
    (() => {
      const fichas = BANCO_PECAS.filter((f) => f.tambem && f.produtos.some((p) => produtos.includes(p)));
      return h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Peça'), h('th', {}, 'Também chamada de'))), h('tbody', {}, ...fichas.map((f) => h('tr', {}, h('td', {}, f.nome), h('td', {}, f.tambem!)))));
    })(),
    h('h2', { class: 'mt-secao' }, `${produtos.length + 2}. Segurança: o básico`),
    h('ul', { class: 'man-checklist' }, ...SEGURANCA.map((t) => h('li', {}, h('span', { class: 'man-check', 'aria-hidden': 'true' }), t))),
  );
  return doc;
}

/** Abre a impressão do navegador com o manual didático */
export function imprimirManualPecas(cfg: RackConfig, produtos: Produto[], imagens: Map<Produto, ImagensProduto>): void {
  document.querySelectorAll('body > .rc-relatorio').forEach((x) => x.remove());
  const doc = montarManualPecas(cfg, produtos, imagens);
  document.body.append(doc);
  document.body.classList.add('rc-imprimindo');
  const limpar = () => {
    document.body.classList.remove('rc-imprimindo');
    doc.remove();
    window.removeEventListener('afterprint', limpar);
  };
  window.addEventListener('afterprint', limpar);
  imprimirQuandoCarregar(doc);
}
