// Janela "Catálogo de peças": para cada produto, as peças que ele usa, com a imagem 3D (a peça em destaque na
// estrutura), o que é, para que serve, onde vai, como se monta e o que conferir, e quanto o projeto aberto usa.

import type { ClassePeca } from './bim.ts';
import { pecasDoProjeto } from './bimProdutos.ts';
import { type FichaPeca, PRODUTO_DIDATICO, fichasDoProduto } from './bancoPecas.ts';
import { PRODUTOS, type Produto, type RackConfig } from './modelo.ts';
import { h } from './painel.ts';

export interface ApiCatalogoPecas {
  atual: () => RackConfig;
  /** Imagens das classes com o produto montado (vazio sem 3D) */
  imagens: (cfg: RackConfig, classes: ClassePeca[]) => Map<ClassePeca, string>;
  /** Abre o manual didático do produto (imprimir / PDF) */
  manual: (produto: Produto) => void;
}

/** Projeto com o produto trocado (as outras configurações do projeto ficam) */
export function comProduto(cfg: RackConfig, p: Produto): RackConfig {
  const c = structuredClone(cfg);
  c.produto = p;
  return c;
}

/** Quanto o projeto usa de cada classe: quantidade e perfis */
export function usoNoProjeto(cfg: RackConfig): Map<ClassePeca, { quantidade: number; perfis: string[] }> {
  const r = new Map<ClassePeca, { quantidade: number; perfis: string[] }>();
  for (const p of pecasDoProjeto(cfg)) {
    const u = r.get(p.classe) ?? { quantidade: 0, perfis: [] };
    u.quantidade++;
    if (p.perfil && !u.perfis.includes(p.perfil)) u.perfis.push(p.perfil);
    r.set(p.classe, u);
  }
  return r;
}

/** Cartão de uma peça (tela e manual) */
export function cartaoPeca(f: FichaPeca, imagem: string | undefined, uso?: { quantidade: number; perfis: string[] }): HTMLElement {
  const linha = (rotulo: string, texto: string) => h('p', {}, h('b', {}, `${rotulo} `), texto);
  return h(
    'article',
    { class: 'rc-peca' },
    imagem ? h('img', { class: 'rc-peca-img', src: imagem, alt: `${f.nome} em destaque na estrutura` }) : h('div', { class: 'rc-peca-img sem' }, f.classe ? 'não usada neste projeto' : 'não aparece no 3D'),
    h(
      'div',
      { class: 'rc-peca-txt' },
      h('h3', {}, f.nome),
      f.tambem ? h('p', { class: 'rc-peca-tambem' }, `Também chamada de: ${f.tambem}`) : null,
      linha('O que é:', f.oQueE),
      linha('Para que serve:', f.funcao),
      linha('Onde vai:', f.ondeVai),
      linha('Como se monta:', f.comoMonta),
      linha('O que conferir:', f.cuidados),
      uso ? h('p', { class: 'rc-peca-uso' }, `Neste projeto: ${uso.quantidade.toLocaleString('pt-BR')} un.${uso.perfis.length ? ` · ${uso.perfis.slice(0, 4).join(', ')}${uso.perfis.length > 4 ? '…' : ''}` : ''}`) : null,
    ),
  );
}

export function abrirCatalogoPecas(raiz: HTMLElement, api: ApiCatalogoPecas): void {
  const cfg = api.atual();
  let produto: Produto = cfg.produto;
  const corpo = h('div', { class: 'rc-pecas-corpo' });
  const chips = h('div', { class: 'rc-inicio-prod-lista', role: 'tablist' });

  const desenhar = (): void => {
    chips.replaceChildren(
      ...PRODUTOS.map(([id, nome]) =>
        h('button', { type: 'button', role: 'tab', class: `rc-inicio-prod${id === produto ? ' ativo' : ''}`, 'aria-selected': String(id === produto), onclick: () => ((produto = id as Produto), desenhar()) }, nome),
      ),
    );
    const d = PRODUTO_DIDATICO[produto];
    const fichas = fichasDoProduto(produto);
    const base = comProduto(cfg, produto);
    const uso = usoNoProjeto(base);
    const lista = h('div', { class: 'rc-pecas-lista' }, h('p', { class: 'rc-dica-txt' }, 'Gerando as imagens…'));
    corpo.replaceChildren(
      h('section', { class: 'rc-pecas-produto' }, h('h3', {}, d.nome), h('p', {}, d.texto), h('p', { class: 'rc-dica-txt' }, d.acesso), h('button', { type: 'button', class: 'rc-btn', onclick: () => api.manual(produto) }, '📘 Manual didático deste produto (imprimir / PDF)')),
      lista,
    );
    // as imagens saem da vista 3D: deixa a janela aparecer antes
    setTimeout(() => {
      const imgs = api.imagens(base, fichas.map((f) => f.classe).filter((c): c is ClassePeca => !!c));
      lista.replaceChildren(...fichas.map((f) => cartaoPeca(f, f.classe ? imgs.get(f.classe) : undefined, f.classe ? uso.get(f.classe) : undefined)));
    }, 30);
  };

  const dlg = h(
    'dialog',
    { class: 'rc-dialogo rc-dialogo-grande rc-catalogo-pecas' },
    h(
      'div',
      { class: 'rc-calc' },
      h('header', {}, h('h2', {}, 'Catálogo de peças'), h('span', { class: 'rc-espaco' }), h('button', { type: 'button', class: 'rc-icone neutro', 'aria-label': 'Fechar', onclick: () => dlg.close() }, '✕')),
      h('p', { class: 'rc-dica-txt' }, 'Cada peça dos produtos: o que é, para que serve, onde vai e o que conferir. A imagem mostra a peça em destaque (rosa) na estrutura do projeto aberto. Material de referência para treinamento; perfis e medidas de cada obra vêm do projeto.'),
      chips,
      corpo,
    ),
  );
  dlg.addEventListener('close', () => dlg.remove());
  raiz.append(dlg);
  dlg.showModal();
  desenhar();
}
