// Tela de início: "o que você quer fazer agora?". Cada cartão abre um fluxo com só as etapas daquele
// trabalho (projeto rápido, levantamento até o checklist, dimensionamento da estrutura, tudo) e a lista
// dos projetos salvos abre um deles direto para editar. Aparece no primeiro acesso e no botão "⌂ Início".

import type { ModoAssistente } from './painel.ts';
import { PRODUTOS, type Produto } from './modelo.ts';
import { h } from './painel.ts';
import { listarProjetos } from './projetos.ts';
import { numerosProduto } from './produtos.ts';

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
  /** Central de aprendizado e atalhos dela (manuais, banco de produtos, catálogo) */
  aprender?: {
    central: () => void;
    banco: () => void;
    catalogo: () => void;
    manual: () => void;
  };
}

/** Desenhos simples de cada produto (traço na cor do texto, destaque na cor do produto) */
const ICONE_PRODUTO: Record<Produto, string> = {
  portaPaletes:
    '<path d="M8 6v30M18 6v30M46 6v30M56 6v30" class="ri-col"/><path d="M8 14h48M8 24h48M8 34h48" class="ri-long"/><rect x="21" y="16" width="9" height="7" class="ri-cx"/><rect x="33" y="16" width="9" height="7" class="ri-cx"/><rect x="21" y="26" width="9" height="7" class="ri-cx"/><rect x="33" y="6" width="9" height="7" class="ri-cx"/>',
  driveIn:
    '<path d="M6 36V8M58 36V8M6 8h52" class="ri-col"/><path d="M14 36V12M50 36V12" class="ri-col ri-fraco"/><path d="M6 20h8M50 20h8M6 30h8M50 30h8" class="ri-long"/><path d="M22 30h20M22 20h20" class="ri-long ri-fraco"/><path d="M26 36l6-5 6 5" class="ri-seta"/>',
  dinamico:
    '<path d="M8 8v28M56 8v28" class="ri-col"/><path d="M8 14l48 6M8 26l48 6" class="ri-long"/><circle cx="16" cy="16" r="1.6" class="ri-rolo"/><circle cx="28" cy="17.5" r="1.6" class="ri-rolo"/><circle cx="40" cy="19" r="1.6" class="ri-rolo"/><rect x="14" y="5" width="8" height="8" transform="rotate(7 18 9)" class="ri-cx"/><rect x="38" y="20" width="8" height="8" transform="rotate(7 42 24)" class="ri-cx"/><path d="M30 6h14l-4-3M44 6l-4 3" class="ri-seta"/>',
  pushBack:
    '<path d="M8 8v28M56 8v28" class="ri-col"/><path d="M8 20l48-6M8 32l48-6" class="ri-long"/><rect x="12" y="11" width="9" height="7" transform="rotate(-7 16 14)" class="ri-cx"/><rect x="24" y="9.5" width="9" height="7" transform="rotate(-7 28 13)" class="ri-cx"/><rect x="36" y="8" width="9" height="7" transform="rotate(-7 40 11)" class="ri-cx"/><path d="M36 38H22l4-3M22 38l4 3" class="ri-seta"/>',
  autoportante:
    '<path d="M4 14L32 3l28 11" class="ri-long"/><path d="M8 13v24M22 8v29M42 8v29M56 13v24" class="ri-col"/><path d="M8 22h14M8 31h14M42 22h14M42 31h14" class="ri-long ri-fraco"/><rect x="11" y="24" width="8" height="6" class="ri-cx"/><rect x="45" y="15" width="8" height="6" class="ri-cx"/>',
  mezanino:
    '<path d="M6 18h52" class="ri-long ri-grosso"/><path d="M10 18v19M32 18v19M54 18v19" class="ri-col"/><path d="M6 10v8M58 10v8M6 10h18M40 10h18" class="ri-col ri-fraco"/><path d="M36 37l14-17M38 34h4M41 30h4M44 27h4M47 23h4" class="ri-long ri-fraco"/><rect x="14" y="11" width="8" height="7" class="ri-cx"/>',
};

/** Cor de cada fluxo (o círculo do ícone e a barra do cartão) */
const COR_FLUXO: Record<ModoAssistente, string> = { rapido: '#f26a1b', checklist: '#3b82f6', dimensionar: '#10b981', completo: '#a855f7' };

const FLUXOS: [ModoAssistente, string, string, string][] = [
  ['rapido', '🚀', 'Projeto rápido', '4 perguntas: galpão, carga, operação e pronto. Planta, 3D e proposta para mostrar ao cliente.'],
  ['checklist', '📋', 'Levantamento e checklist', 'Dados do cliente, galpão, palete e informações comerciais até gerar o checklist (.docx).'],
  ['dimensionar', '📐', 'Dimensionar a estrutura', 'Módulo, colunas, níveis e cargas, com a verificação e os quantitativos.'],
  ['completo', '⚙', 'Completo', 'Todas as etapas técnicas, na ordem, sem atalhos.'],
];

export const NOME_FLUXO: Record<ModoAssistente, string> = {
  rapido: 'Projeto rápido',
  checklist: 'Levantamento e checklist',
  dimensionar: 'Dimensionar a estrutura',
  completo: 'Completo',
};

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
              {
                type: 'button',
                onclick: () => {
                  dlg.close();
                  api.abrirSalvo(p.id);
                },
              },
              p.miniatura ? h('img', { class: 'rc-inicio-mini', src: p.miniatura, alt: '' }) : h('i', { class: 'rc-inicio-mini sem' }, '▦'),
              h(
                'span',
                { class: 'rc-inicio-salvo-txt' },
                h('b', {}, p.nome || 'Sem nome'),
                h('small', {}, (() => {
                  const nm = numerosProduto(p.cfg);
                  return [nm.nome, nm.posicoes ? `${nm.posicoes.toLocaleString('pt-BR')} posições` : nm.resumo, p.cliente].filter(Boolean).join(' · ');
                })()),
              ),
              h('span', {}, quando(p.atualizado)),
            ),
          ),
        ),
      )
    : h('p', { class: 'rc-dica-txt' }, 'Nenhum projeto salvo ainda. Em "Projeto → Projetos salvos…" você guarda o projeto aberto para reabrir depois.');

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
          { class: 'rc-inicio-produtos' },
          h('h3', {}, h('span', { class: 'ri-num' }, '1'), 'Escolha o produto'),
          h(
            'div',
            { class: 'ri-prods' },
            ...PRODUTOS.map(([id, nome, pronto]) =>
              h(
                'button',
                {
                  type: 'button',
                  class: `ri-prod${id === api.produto ? ' ativo' : ''}`,
                  disabled: !pronto,
                  'aria-pressed': id === api.produto ? 'true' : 'false',
                  title: pronto ? '' : 'Em breve',
                  onclick: () => {
                    if (!pronto) return;
                    dlg.close();
                    api.escolherProduto(id as Produto);
                  },
                },
                (() => {
                  const ic = h('span', { class: 'ri-prod-ico', 'aria-hidden': 'true' });
                  ic.innerHTML = `<svg viewBox="0 0 64 40">${ICONE_PRODUTO[id as Produto]}</svg>`;
                  return ic;
                })(),
                h('b', {}, nome),
                id === api.produto ? h('small', { class: 'ri-prod-tag' }, 'aberto') : null,
                pronto ? null : h('small', {}, 'em breve'),
              ),
            ),
          ),
          api.comparar &&
            h(
              'button',
              {
                type: 'button',
                class: 'rc-link rc-inicio-comparar',
                onclick: () => {
                  dlg.close();
                  api.comparar!();
                },
              },
              'Não sabe qual? Compare os produtos para um espaço…',
            ),
        ),
        h('h3', {}, h('span', { class: 'ri-num' }, '2'), 'Como você quer trabalhar'),
        h(
          'div',
          { class: 'rc-inicio-fluxos' },
          ...FLUXOS.map(([modo, icone, titulo, texto]) =>
            h(
              'button',
              {
                type: 'button',
                class: 'rc-inicio-fluxo',
                style: `--cor-fluxo: ${COR_FLUXO[modo]}`,
                onclick: () => {
                  dlg.close();
                  api.fluxo(modo, novo.checked);
                },
              },
              h('i', { 'aria-hidden': 'true' }, icone),
              h('b', {}, titulo),
              h('span', {}, texto),
            ),
          ),
        ),
        h('label', { class: 'rc-check rc-inicio-novo' }, novo, h('span', {}, `Começar um projeto em branco (sem marcar, continua em "${api.projetoAtual}")`)),
        api.aprender &&
          h(
            'section',
            { class: 'ri-aprender' },
            h(
              'div',
              { class: 'ri-aprender-txt' },
              h('h3', {}, '🎓 Aprender sobre os produtos'),
              h('p', {}, 'Manuais, banco de produtos com desenhos, peso e capacidade, catálogo de peças, glossário e segurança, num lugar só.'),
              h(
                'button',
                {
                  type: 'button',
                  class: 'rc-btn primario',
                  onclick: () => {
                    dlg.close();
                    api.aprender!.central();
                  },
                },
                'Abrir a Central de aprendizado',
              ),
            ),
            h(
              'div',
              { class: 'ri-aprender-atalhos' },
              ...(
                [
                  ['📚', 'Banco de produtos', 'desenhos, peso e capacidade', api.aprender.banco],
                  ['🔩', 'Catálogo de peças', 'onde cada peça vai', api.aprender.catalogo],
                  ['📘', 'Manual didático', 'do produto aberto', api.aprender.manual],
                ] as [string, string, string, () => void][]
              ).map(([ico, titulo, sub, fn]) =>
                h(
                  'button',
                  {
                    type: 'button',
                    class: 'ri-atalho',
                    onclick: () => {
                      dlg.close();
                      fn();
                    },
                  },
                  h('i', { 'aria-hidden': 'true' }, ico),
                  h('b', {}, titulo),
                  h('small', {}, sub),
                ),
              ),
            ),
          ),
        h(
          'section',
          {},
          h('h3', {}, h('span', { class: 'ri-num' }, '↺'), 'Reabrir um projeto para editar'),
          lista,
          h(
            'div',
            { class: 'rc-acoes' },
            api.persistir &&
              h(
                'button',
                {
                  type: 'button',
                  class: 'rc-btn',
                  onclick: () => {
                    dlg.close();
                    api.verTodos();
                  },
                },
                'Todos os projetos salvos…',
              ),
            h(
              'button',
              {
                type: 'button',
                class: 'rc-btn',
                onclick: () => {
                  dlg.close();
                  api.importar();
                },
              },
              'Abrir arquivo .json…',
            ),
          ),
        ),
      ),
      h('footer', {}, h('label', { class: 'rc-check' }, chkMostrar, h('span', {}, 'Mostrar ao abrir')), h('span', { class: 'rc-espaco' }), h('button', { type: 'button', class: 'rc-btn', onclick: () => dlg.close() }, 'Continuar de onde parei')),
    ),
  );
  dlg.addEventListener('close', () => {
    dlg.remove();
    api.aoFechar?.();
  });
  raiz.append(dlg);
  dlg.showModal();
}

/** A tela de início deve abrir sozinha ao carregar? */
export function mostrarInicioAoAbrir(): boolean {
  try {
    return localStorage.getItem(CHAVE_MOSTRAR_INICIO) !== '0';
  } catch {
    return false;
  }
}
