// Janela "Catálogo de peças": para cada produto, as peças que ele usa, com a imagem 3D (a peça em destaque na
// estrutura), o que é, para que serve, onde vai, como se monta e o que conferir, e quanto o projeto aberto usa.

import type { ClassePeca } from './bim.ts';
import { pecasDoProjeto } from './bimProdutos.ts';
import { BANCO_PECAS, type FichaPeca, PRODUTO_DIDATICO, fichasDoProduto } from './bancoPecas.ts';
import { PRODUTOS, ajustarModulo, trocarPiso, type Produto, type RackConfig } from './modelo.ts';
import { baixar, nomeArquivo } from './documentos.ts';
import { h } from './painel.ts';
import { icone } from './icones.ts';

/** As três vistas de uma peça: sozinha, na sequência da montagem e no produto inteiro (com um anel) */
export interface VistasPeca {
  isolada?: string;
  sequencia?: string;
  produto?: string;
}

export interface ApiCatalogoPecas {
  /** As três vistas de cada classe (quando há 3D); sem isso, só a imagem de `imagens` */
  vistas?: (cfg: RackConfig, classes: ClassePeca[]) => Map<ClassePeca, VistasPeca>;
  atual: () => RackConfig;
  /** Imagens das classes com o produto montado (vazio sem 3D) */
  imagens: (cfg: RackConfig, classes: ClassePeca[]) => Map<ClassePeca, string>;
  /** Abre o manual didático do produto (imprimir / PDF) */
  manual: (produto: Produto) => void;
  /** Abre a página da peça no banco de produtos */
  banco?: (f: FichaPeca) => void;
}

/**
 * Cópia do projeto só para as imagens: liga os acessórios opcionais que costumam estar desligados (limitador
 * de fundo, piso no primeiro módulo, tela no segundo), para essas peças também aparecerem no 3D do catálogo.
 * As quantidades do projeto continuam vindo do projeto de verdade.
 */
export function paraImagens(cfg: RackConfig): RackConfig {
  if (cfg.produto !== 'portaPaletes' && cfg.produto !== 'autoportante') return cfg;
  const c = structuredClone(cfg);
  c.estrutura.limitadorFundo = true;
  const b = c.layout.blocos[0];
  if (b) {
    if (!c.pisosNivel.length) trocarPiso(c, 'modulo', b.id, 0, '', 'aramado');
    if (!c.ajustes.some((a) => a.tela)) ajustarModulo(c, b.id, Math.min(1, b.modulos - 1), (a) => (a.tela = 'nylon'));
  }
  return c;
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

/** Texto sem acento e em minúsculas, para a busca */
export const semAcento = (t: string): string => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** A ficha bate com a busca (nome, outros nomes e textos) */
export const fichaBate = (f: FichaPeca, busca: string): boolean => !busca.trim() || semAcento([f.nome, f.tambem ?? '', f.oQueE, f.funcao, f.ondeVai].join(' ')).includes(semAcento(busca.trim()));

/**
 * Planilha do banco de peças (CSV, abre no Excel): cada peça com os outros nomes, onde é usada, os textos e
 * quantas unidades o projeto aberto teria em cada produto (as outras configurações do projeto ficam).
 */
export function bancoPecasCsv(cfg: RackConfig): string {
  const campo = (v: string | number) => {
    const t = String(v);
    return /[;"\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const produtos = PRODUTOS.map(([id]) => id as Produto);
  const usos = new Map(produtos.map((p) => [p, usoNoProjeto(comProduto(cfg, p))]));
  const linhas = [
    ['Peça', 'Também chamada de', 'Usada em', 'O que é', 'Para que serve', 'Onde vai', 'Como se monta', 'O que conferir', ...produtos.map((p) => `Neste projeto como ${PRODUTO_DIDATICO[p].nome} (un.)`)].map(campo).join(';'),
  ];
  for (const f of BANCO_PECAS)
    linhas.push(
      [
        f.nome,
        f.tambem ?? '',
        f.produtos.map((p) => PRODUTO_DIDATICO[p].nome).join(', '),
        f.oQueE,
        f.funcao,
        f.ondeVai,
        f.comoMonta,
        f.cuidados,
        ...produtos.map((p) => (f.classe && f.produtos.includes(p) ? (usos.get(p)!.get(f.classe)?.quantidade ?? 0) : '')),
      ]
        .map(campo)
        .join(';'),
    );
  return '﻿' + linhas.join('\r\n') + '\r\n';
}

/** Cartão de uma peça (tela e manual); `irPara` deixa clicar no produto da lista "Usada em" */
/** Imagem da peça com as abas Peça · Na montagem · No produto */
export function galeria(f: FichaPeca, v: VistasPeca, inicio: keyof VistasPeca = 'isolada'): HTMLElement {
  const abas: [keyof VistasPeca, string, string][] = (
    [
      ['isolada', 'Peça', 'A peça sozinha'],
      ['sequencia', 'Montagem', 'Na montagem: com as peças que vêm antes dela, na ordem da montagem'],
      ['produto', 'Produto', 'No produto: o produto inteiro, com um anel onde ela fica'],
    ] as [keyof VistasPeca, string, string][]
  ).filter(([k]) => v[k]);
  const i0 = Math.max(0, abas.findIndex(([k]) => k === inicio));
  const img = h('img', { class: 'rc-peca-img', src: v[abas[i0][0]]!, alt: `${f.nome}: ${abas[i0][2].toLowerCase()}` }) as HTMLImageElement;
  const botoes = abas.map(([k, nome, dica], i) =>
    h(
      'button',
      {
        type: 'button',
        class: `rc-peca-aba${i === i0 ? ' ativo' : ''}`,
        'aria-pressed': String(i === i0),
        title: dica,
        onclick: (ev: Event) => {
          img.src = v[k]!;
          img.alt = `${f.nome}: ${dica.toLowerCase()}`;
          for (const b of botoes) {
            b.classList.toggle('ativo', b === ev.currentTarget);
            b.setAttribute('aria-pressed', String(b === ev.currentTarget));
          }
        },
      },
      nome,
    ),
  );
  return h('div', { class: 'rc-peca-galeria' }, img, abas.length > 1 ? h('div', { class: 'rc-peca-abas', role: 'group', 'aria-label': 'Vista da peça' }, ...botoes) : null);
}

export function cartaoPeca(f: FichaPeca, imagem: string | VistasPeca | undefined, uso?: { quantidade: number; perfis: string[] }, irPara?: (p: Produto) => void, banco?: (f: FichaPeca) => void): HTMLElement {
  const linha = (rotulo: string, texto: string) => h('p', {}, h('b', {}, `${rotulo} `), texto);
  return h(
    'article',
    { class: 'rc-peca' },
    typeof imagem === 'object' && (imagem.isolada || imagem.sequencia || imagem.produto)
      ? galeria(f, imagem)
      : typeof imagem === 'string'
        ? h('img', { class: 'rc-peca-img', src: imagem, alt: `${f.nome} em destaque na estrutura` })
        : h('div', { class: 'rc-peca-img sem' }, f.classe ? 'não usada neste projeto' : 'não aparece no 3D'),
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
      h(
        'div',
        { class: 'rc-peca-onde' },
        h('span', { class: 'rc-peca-onde-rot' }, 'Usada em'),
        ...f.produtos.map((p) =>
          irPara
            ? h('button', { type: 'button', class: 'rc-chip-prod', title: `Ver a peça no ${PRODUTO_DIDATICO[p].nome}`, onclick: () => irPara(p) }, PRODUTO_DIDATICO[p].nome)
            : h('span', { class: 'rc-chip-prod' }, PRODUTO_DIDATICO[p].nome),
        ),
      ),
      banco ? h('button', { type: 'button', class: 'rc-btn rc-peca-banco', onclick: () => banco(f), title: 'Abre a página da peça no banco de produtos' }, icone('livro'), 'Desenhos, peso e capacidade') : null,
      uso ? h('p', { class: 'rc-peca-uso' }, `Neste projeto: ${uso.quantidade.toLocaleString('pt-BR')} un.${uso.perfis.length ? ` · ${uso.perfis.slice(0, 4).join(', ')}${uso.perfis.length > 4 ? '…' : ''}` : ''}`) : null,
    ),
  );
}

export function abrirCatalogoPecas(raiz: HTMLElement, api: ApiCatalogoPecas, inicio?: Produto | 'todas'): void {
  const cfg = api.atual();
  let produto: Produto | 'todas' = inicio ?? cfg.produto;
  let busca = '';
  const corpo = h('div', { class: 'rc-pecas-corpo' });
  const chips = h('div', { class: 'rc-inicio-prod-lista', role: 'tablist' });
  const campoBusca = h('input', { type: 'search', class: 'rc-pecas-busca', placeholder: 'Buscar peça (ex.: montante, trava, roletes)…', 'aria-label': 'Buscar peça' }) as HTMLInputElement;
  let imgsCache = new Map<string, Map<ClassePeca, string | VistasPeca>>();
  const irPara = (p: Produto) => {
    produto = p;
    desenhar();
  };
  campoBusca.addEventListener('input', () => {
    busca = campoBusca.value;
    filtrar();
  });
  /** Esconde os cartões que não batem com a busca, sem refazer as imagens */
  const filtrar = (): void => {
    for (const el of corpo.querySelectorAll<HTMLElement>('[data-ficha]')) {
      const f = BANCO_PECAS[Number(el.dataset.ficha)];
      el.hidden = !fichaBate(f, busca);
    }
    const vazio = corpo.querySelector<HTMLElement>('.rc-pecas-vazio');
    if (vazio) vazio.hidden = !!corpo.querySelector('[data-ficha]:not([hidden])');
  };

  const desenhar = (): void => {
    chips.replaceChildren(
      ...[...PRODUTOS.map(([id, nome]) => [id, nome] as [string, string]), ['todas', 'Todas as peças'] as [string, string]].map(([id, nome]) =>
        h('button', { type: 'button', role: 'tab', class: `rc-inicio-prod${id === produto ? ' ativo' : ''}`, 'aria-selected': String(id === produto), onclick: () => ((produto = id as Produto | 'todas'), desenhar()) }, nome),
      ),
    );
    const vazio = h('p', { class: 'rc-dica-txt rc-pecas-vazio', hidden: true }, 'Nenhuma peça com esse nome. Tente outro termo (a busca vê também os outros nomes da peça).');
    if (produto === 'todas') {
      // todas as peças, de todos os produtos: onde cada uma é usada; as imagens 3D vêm depois, produto a produto
      const lista = h('div', { class: 'rc-pecas-lista rc-pecas-todas' }, ...BANCO_PECAS.map((f, i) => {
        const c = cartaoPeca(f, undefined, undefined, irPara, api.banco);
        c.dataset.ficha = String(i);
        if (f.classe && api.vistas) c.querySelector('.rc-peca-img')?.replaceChildren('gerando a imagem…');
        else c.querySelector('.rc-peca-img')?.remove();
        return c;
      }));
      if (api.vistas)
        setTimeout(() => {
          if (produto !== 'todas') return;
          let vistas = imgsCache.get('todas') as Map<ClassePeca, string | VistasPeca> | undefined;
          if (!vistas) {
            const novas = new Map<ClassePeca, string | VistasPeca>();
            vistas = novas;
            // cada peça no produto do projeto, quando é dele; senão no primeiro que a usa
            const ordem = [cfg.produto, ...PRODUTOS.map(([id]) => id as Produto).filter((p) => p !== cfg.produto)];
            for (const p of ordem) {
              const classes = [...new Set(BANCO_PECAS.filter((f) => f.classe && f.produtos.includes(p) && !novas.has(f.classe)).map((f) => f.classe as ClassePeca))];
              if (!classes.length) continue;
              for (const [k, v] of api.vistas!(paraImagens(comProduto(cfg, p)), classes)) novas.set(k, v);
            }
            imgsCache.set('todas', vistas);
          }
          for (const el of lista.querySelectorAll<HTMLElement>('[data-ficha]')) {
            const f = BANCO_PECAS[Number(el.dataset.ficha)];
            const v = f.classe ? vistas.get(f.classe) : undefined;
            const velho = el.querySelector('.rc-peca-img');
            if (!velho) continue;
            if (v && typeof v === 'object' && (v.isolada || v.sequencia || v.produto)) velho.replaceWith(galeria(f, v));
            else velho.remove();
          }
        }, 30);
      corpo.replaceChildren(
        h(
          'div',
          { class: 'rc-pecas-produto' },
          h('p', { class: 'rc-dica-txt' }, `${BANCO_PECAS.length} peças. Clique num produto em "Usada em" para ver a peça na estrutura dele.`),
          h('button', { type: 'button', class: 'rc-btn', onclick: () => baixar(new TextEncoder().encode(bancoPecasCsv(cfg)), nomeArquivo(cfg, 'Banco de pecas', 'csv'), 'text/csv;charset=utf-8') }, '⬇ Planilha do banco de peças (CSV)'),
        ),
        lista,
        vazio,
      );
      filtrar();
      return;
    }
    const d = PRODUTO_DIDATICO[produto];
    const fichas = fichasDoProduto(produto);
    const base = comProduto(cfg, produto);
    const uso = usoNoProjeto(base);
    const lista = h('div', { class: 'rc-pecas-lista' }, h('p', { class: 'rc-dica-txt' }, 'Gerando as imagens…'));
    const atual = produto;
    corpo.replaceChildren(
      h('section', { class: 'rc-pecas-produto' }, h('h3', {}, d.nome), h('p', {}, d.texto), h('p', { class: 'rc-dica-txt' }, d.acesso), h('button', { type: 'button', class: 'rc-btn', onclick: () => api.manual(atual) }, icone('documento'), 'Manual didático deste produto (imprimir / PDF)')),
      lista,
      vazio,
    );
    // as imagens saem da vista 3D (guardadas por produto enquanto a janela está aberta): deixa a janela aparecer antes
    setTimeout(() => {
      if (produto !== atual) return;
      const classes = fichas.map((f) => f.classe).filter((c): c is ClassePeca => !!c);
      const imgs: Map<ClassePeca, string | VistasPeca> = imgsCache.get(atual) ?? (api.vistas ? api.vistas(paraImagens(base), classes) : api.imagens(paraImagens(base), classes));
      imgsCache.set(atual, imgs);
      lista.replaceChildren(
        ...fichas.map((f) => {
          const c = cartaoPeca(f, f.classe ? imgs.get(f.classe) : undefined, f.classe ? uso.get(f.classe) : undefined, irPara, api.banco);
          c.dataset.ficha = String(BANCO_PECAS.indexOf(f));
          return c;
        }),
      );
      filtrar();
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
      campoBusca,
      corpo,
    ),
  );
  dlg.addEventListener('close', () => {
    imgsCache = new Map();
    dlg.remove();
  });
  raiz.append(dlg);
  dlg.showModal();
  desenhar();
}
