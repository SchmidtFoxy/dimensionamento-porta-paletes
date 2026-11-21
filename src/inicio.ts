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
}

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
    { class: 'rc-dialogo rc-dialogo-medio rc-inicio' },
    h(
      'div',
      { class: 'rc-calc' },
      h('header', {}, h('h2', {}, 'O que você quer fazer?'), h('span', { class: 'rc-espaco' }), h('button', { type: 'button', class: 'rc-icone neutro', 'aria-label': 'Fechar', onclick: () => dlg.close() }, '✕')),
      h(
        'div',
        { class: 'rc-inicio-corpo' },
        h(
          'section',
          { class: 'rc-inicio-produtos' },
          h('h3', {}, 'Produto'),
          h(
            'div',
            { class: 'rc-inicio-prod-lista' },
            ...PRODUTOS.map(([id, nome, pronto]) =>
              h(
                'button',
                {
                  type: 'button',
                  class: `rc-inicio-prod${id === api.produto ? ' ativo' : ''}`,
                  disabled: !pronto,
                  'aria-pressed': id === api.produto ? 'true' : 'false',
                  title: pronto ? '' : 'Em breve',
                  onclick: () => {
                    if (!pronto) return;
                    dlg.close();
                    api.escolherProduto(id as Produto);
                  },
                },
                nome,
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
        h(
          'div',
          { class: 'rc-inicio-fluxos' },
          ...FLUXOS.map(([modo, icone, titulo, texto]) =>
            h(
              'button',
              {
                type: 'button',
                class: 'rc-inicio-fluxo',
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
        h(
          'section',
          {},
          h('h3', {}, 'Reabrir um projeto para editar'),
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
