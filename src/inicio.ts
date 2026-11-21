// Tela de início: "o que você quer fazer agora?". Escolhe o produto (cartões com o 3D de verdade de cada
// estrutura, gerado pelo próprio motor), o jeito de trabalhar (fluxo com só as etapas daquele trabalho),
// abre a central de aprendizado e reabre projetos salvos. Aparece no primeiro acesso e no botão "Início".

import type { ModoAssistente } from './painel.ts';
import { PRODUTOS, type Produto } from './modelo.ts';
import { h } from './painel.ts';
import { listarProjetos } from './projetos.ts';
import { numerosProduto } from './produtos.ts';
import { icone, type NomeIcone } from './icones.ts';

export const CHAVE_MOSTRAR_INICIO = 'rack-configurator:inicio';

export interface ApiInicio {
  /** Nome do projeto aberto agora */
  projetoAtual: string;
  /** Começa um fluxo; `novo` = antes cria um projeto em branco */
  fluxo(modo: ModoAssistente, novo: boolean): void;
  /** Abre um projeto salvo (pelo id) */
  abrirSalvo(id: string): void;
  /** Lista completa dos projetos salvos (com comparar, renomear, excluir) */
  verTodos(): void;
  /** Importar um arquivo .json */
  importar(): void;
  persistir: boolean;
  /** Produto do projeto aberto */
  produto: Produto;
  /** Troca o produto e começa pelas etapas dele */
  escolherProduto(p: Produto): void;
  /** Compara os produtos para um espaço livre */
  comparar?: () => void;
  /** Avisado quando a janela fecha */
  aoFechar?: () => void;
  /** Imagem 3D de apresentação do produto (sem 3D: undefined) */
  vitrine?: (p: Produto) => string | undefined;
  /** Versão do configurador: as imagens guardadas no navegador valem só para ela */
  versao?: string;
  /** Central de aprendizado e atalhos dela (manuais, banco de produtos, catálogo) */
  aprender?: {
    central: () => void;
    banco: () => void;
    catalogo: () => void;
    manual: () => void;
  };
}

const FLUXOS: [ModoAssistente, NomeIcone, string, string][] = [
  ['rapido', 'raio', 'Projeto rápido', '4 perguntas: galpão, carga, operação e pronto. Planta, 3D e proposta para mostrar ao cliente.'],
  ['checklist', 'prancheta', 'Levantamento e checklist', 'Dados do cliente, galpão, palete e informações comerciais até gerar o checklist (.docx).'],
  ['dimensionar', 'esquadro', 'Dimensionar a estrutura', 'Módulo, colunas, níveis e cargas, com a verificação e os quantitativos.'],
  ['completo', 'camadas', 'Completo', 'Todas as etapas técnicas, na ordem, sem atalhos.'],
];

export const NOME_FLUXO: Record<ModoAssistente, string> = {
  rapido: 'Projeto rápido',
  checklist: 'Levantamento e checklist',
  dimensionar: 'Dimensionar a estrutura',
  completo: 'Completo',
};

/** Imagens dos produtos já geradas (a tela abre de novo sem refazer o 3D); guardadas também no navegador */
const vitrines = new Map<Produto, string | null>();
const CHAVE_VITRINES = 'rack-configurador:vitrines';
let vitrinesLidas = false;
function lerVitrines(versao: string): void {
  if (vitrinesLidas) return;
  vitrinesLidas = true;
  try {
    const g = JSON.parse(localStorage.getItem(CHAVE_VITRINES) ?? 'null') as { versao?: string; imagens?: Record<string, string> } | null;
    if (g?.versao === versao && g.imagens) for (const [p, src] of Object.entries(g.imagens)) if (typeof src === 'string' && src.startsWith('data:image/')) vitrines.set(p as Produto, src);
  } catch {
    /* sem imagens guardadas */
  }
}
function gravarVitrines(versao: string): void {
  const imagens: Record<string, string> = {};
  for (const [p, src] of vitrines) if (src) imagens[p] = src;
  try {
    localStorage.setItem(CHAVE_VITRINES, JSON.stringify({ versao, imagens }));
  } catch {
    /* navegador cheio: as imagens valem só nesta visita */
  }
}

const quando = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
};

export function abrirInicio(raiz: HTMLElement, api: ApiInicio): void {
  const novo = h('input', { type: 'checkbox' });
  let mostrar = true;
  try {
    mostrar = localStorage.getItem(CHAVE_MOSTRAR_INICIO) !== '0';
  } catch {
    /* sem preferência */
  }
  const chkMostrar = h('input', { type: 'checkbox', checked: mostrar });
  chkMostrar.addEventListener('change', () => {
    try {
      localStorage.setItem(CHAVE_MOSTRAR_INICIO, chkMostrar.checked ? '1' : '0');
    } catch {
      /* sem armazenamento */
    }
  });
  const ir = (fn: () => void) => () => {
    dlg.close();
    fn();
  };

  // ---- produtos: cartão com o 3D do produto (gerado aos poucos, depois que a janela aparece)
  if (api.versao) lerVitrines(api.versao);
  const fila: (() => void)[] = [];
  const cartoesProduto = PRODUTOS.map(([id, nome, pronto]) => {
    const p = id as Produto;
    const foto = h('div', { class: 'ri-foto' });
    const pintar = (src: string | null | undefined) => foto.replaceChildren(src ? h('img', { src, alt: '' }) : h('div', { class: 'ri-foto-vazia' }));
    if (vitrines.has(p)) pintar(vitrines.get(p));
    else if (api.vitrine) {
      foto.classList.add('carregando');
      fila.push(() => {
        const src = api.vitrine!(p) ?? null;
        vitrines.set(p, src);
        if (api.versao && src && fila.length === 0) gravarVitrines(api.versao);
        foto.classList.remove('carregando');
        pintar(src);
      });
    } else pintar(null);
    return h(
      'button',
      {
        type: 'button',
        class: `ri-prod${p === api.produto ? ' ativo' : ''}`,
        disabled: !pronto,
        'aria-pressed': p === api.produto ? 'true' : 'false',
        onclick: ir(() => api.escolherProduto(p)),
      },
      foto,
      h('span', { class: 'ri-prod-nome' }, h('b', {}, nome), p === api.produto ? h('small', {}, 'projeto aberto') : pronto ? null : h('small', {}, 'em breve')),
    );
  });

  const salvos = api.persistir ? listarProjetos().sort((a, b) => b.atualizado.localeCompare(a.atualizado)) : [];
  const lista = salvos.length
    ? h(
        'ul',
        { class: 'rc-inicio-salvos' },
        ...salvos.slice(0, 6).map((p) =>
          h(
            'li',
            {},
            h(
              'button',
              { type: 'button', onclick: ir(() => api.abrirSalvo(p.id)) },
              p.miniatura ? h('img', { class: 'rc-inicio-mini', src: p.miniatura, alt: '' }) : h('i', { class: 'rc-inicio-mini sem' }, icone('pasta')),
              h(
                'span',
                { class: 'rc-inicio-salvo-txt' },
                h('b', {}, p.nome || 'Sem nome'),
                h('small', {}, (() => {
                  const nm = numerosProduto(p.cfg);
                  return [nm.nome, nm.posicoes ? `${nm.posicoes.toLocaleString('pt-BR')} posições` : nm.resumo, p.cliente].filter(Boolean).join(' · ');
                })()),
                h('small', { class: 'ri-quando' }, quando(p.atualizado)),
              ),
            ),
          ),
        ),
      )
    : h('p', { class: 'rc-dica-txt' }, 'Nenhum projeto salvo ainda. Em "Projeto → Projetos salvos…" você guarda o projeto aberto para reabrir depois.');

  const titulo = (n: string, texto: string, extra?: HTMLElement | null) => h('div', { class: 'ri-titulo' }, h('span', { class: 'ri-num' }, n), h('h3', {}, texto), h('span', { class: 'rc-espaco' }), extra ?? null);

  const dlg = h(
    'dialog',
    { class: 'rc-dialogo rc-dialogo-medio rc-inicio ri-grafico' },
    h(
      'div',
      { class: 'rc-calc' },
      h(
        'header',
        { class: 'ri-hero' },
        h('div', {}, h('h2', {}, 'O que você quer fazer?'), h('p', {}, 'Projeto aberto: ', h('b', {}, api.projetoAtual), ` · ${PRODUTOS.find(([id]) => id === api.produto)?.[1] ?? ''}`)),
        h('span', { class: 'rc-espaco' }),
        h('button', { type: 'button', class: 'rc-icone neutro', 'aria-label': 'Fechar', onclick: () => dlg.close() }, '✕'),
      ),
      h(
        'div',
        { class: 'rc-inicio-corpo' },
        h(
          'section',
          {},
          titulo('01', 'Produto', api.comparar ? h('button', { type: 'button', class: 'ri-link', onclick: ir(api.comparar) }, icone('comparar'), 'Não sabe qual? Compare para um espaço') : null),
          h('div', { class: 'ri-prods' }, ...cartoesProduto),
        ),
        h(
          'section',
          {},
          titulo('02', 'Como você quer trabalhar'),
          h(
            'div',
            { class: 'rc-inicio-fluxos' },
            ...FLUXOS.map(([modo, ic, nome, texto]) =>
              h('button', { type: 'button', class: 'rc-inicio-fluxo', onclick: ir(() => api.fluxo(modo, novo.checked)) }, icone(ic, 'ri-fluxo-ic'), h('b', {}, nome), h('span', {}, texto)),
            ),
          ),
          h('label', { class: 'rc-check rc-inicio-novo' }, novo, h('span', {}, `Começar um projeto em branco (sem marcar, continua em "${api.projetoAtual}")`)),
        ),
        api.aprender &&
          h(
            'section',
            { class: 'ri-aprender' },
            h(
              'div',
              { class: 'ri-aprender-txt' },
              icone('capelo', 'ri-aprender-ic'),
              h('h3', {}, 'Aprender sobre os produtos'),
              h('p', {}, 'Manuais, banco de produtos com desenhos, peso e capacidade, catálogo de peças, glossário e segurança, num lugar só.'),
              h('button', { type: 'button', class: 'rc-btn primario ri-btn-seta', onclick: ir(api.aprender.central) }, 'Central de aprendizado', icone('seta')),
            ),
            h(
              'div',
              { class: 'ri-aprender-atalhos' },
              ...(
                [
                  ['livro', 'Banco de produtos', 'Desenhos, peso e capacidade de cada peça', api.aprender.banco],
                  ['porca', 'Catálogo de peças', 'Onde cada peça vai e quanto o projeto usa', api.aprender.catalogo],
                  ['documento', 'Manual didático', 'Do produto aberto, para imprimir', api.aprender.manual],
                ] as [NomeIcone, string, string, () => void][]
              ).map(([ic, nome, sub, fn]) => h('button', { type: 'button', class: 'ri-atalho', onclick: ir(fn) }, icone(ic), h('b', {}, nome), h('small', {}, sub))),
            ),
          ),
        h(
          'section',
          {},
          titulo('', 'Reabrir um projeto'),
          lista,
          h(
            'div',
            { class: 'rc-acoes' },
            api.persistir && h('button', { type: 'button', class: 'rc-btn ri-btn-ic', onclick: ir(api.verTodos) }, icone('pasta'), 'Todos os projetos salvos'),
            h('button', { type: 'button', class: 'rc-btn ri-btn-ic', onclick: ir(api.importar) }, icone('abrir'), 'Abrir arquivo .json'),
          ),
        ),
      ),
      h('footer', {}, h('label', { class: 'rc-check' }, chkMostrar, h('span', {}, 'Mostrar ao abrir')), h('span', { class: 'rc-espaco' }), h('button', { type: 'button', class: 'rc-btn', onclick: () => dlg.close() }, 'Continuar de onde parei')),
    ),
  );
  // o "reabrir" usa o ícone de histórico no lugar do número
  dlg.querySelectorAll('.ri-num:empty').forEach((el) => el.replaceChildren(icone('historico')));
  dlg.addEventListener('close', () => {
    fila.length = 0;
    dlg.remove();
    api.aoFechar?.();
  });
  raiz.append(dlg);
  dlg.showModal();
  const proxima = () => {
    const f = fila.shift();
    if (!f || !dlg.isConnected) return;
    f();
    setTimeout(proxima, 16);
  };
  setTimeout(proxima, 120);
}

/** A tela de início deve abrir sozinha ao carregar? */
export function mostrarInicioAoAbrir(): boolean {
  try {
    return localStorage.getItem(CHAVE_MOSTRAR_INICIO) !== '0';
  } catch {
    return false;
  }
}
