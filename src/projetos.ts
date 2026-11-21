// Vários projetos salvos no navegador (localStorage). Não há servidor: a lista é de cada navegador.

import { numerosProduto } from './produtos.ts';
import { cenario } from './cenario.ts';
import { baseadoEmPortaPaletes, normalizar, type RackConfig } from './modelo.ts';
import { h } from './painel.ts';

export interface ProjetoSalvo {
  id: string;
  nome: string;
  cliente: string;
  /** Data e hora da última gravação (ISO) */
  atualizado: string;
  cfg: RackConfig;
  /** Miniatura do 3D (JPEG pequeno, data URL), gravada ao salvar com Ctrl+S */
  miniatura?: string;
}

type Armazem = Pick<Storage, 'getItem' | 'setItem'>;
const CHAVE_LISTA = 'rack-configurador:projetos';
const MAX_PROJETOS = 60;
const novoId = () => 'pr' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

export function listarProjetos(armazem: Armazem = localStorage): ProjetoSalvo[] {
  try {
    const bruto = JSON.parse(armazem.getItem(CHAVE_LISTA) ?? '[]');
    if (!Array.isArray(bruto)) return [];
    return bruto
      .filter((p) => p && typeof p.id === 'string' && p.cfg)
      .map((p) => ({ id: p.id, nome: String(p.nome ?? ''), cliente: String(p.cliente ?? ''), atualizado: String(p.atualizado ?? ''), cfg: normalizar(p.cfg), ...(typeof p.miniatura === 'string' && p.miniatura.startsWith('data:image/') ? { miniatura: p.miniatura } : {}) }));
  } catch {
    return [];
  }
}

function gravar(lista: ProjetoSalvo[], armazem: Armazem): boolean {
  try {
    armazem.setItem(CHAVE_LISTA, JSON.stringify(lista.slice(0, MAX_PROJETOS)));
    return true;
  } catch {
    return false; // armazenamento cheio ou bloqueado
  }
}

/** Grava o projeto na lista: atualiza o de mesmo id ou cria um novo. Devolve o id, ou null se não foi possível gravar. */
export function guardarProjeto(cfg: RackConfig, id: string | null, armazem: Armazem = localStorage, miniatura?: string): string | null {
  const lista = listarProjetos(armazem);
  const registro: ProjetoSalvo = { id: id ?? novoId(), nome: cfg.projeto.nome, cliente: cfg.projeto.cliente, atualizado: new Date().toISOString(), cfg: JSON.parse(JSON.stringify(cfg)) };
  const i = lista.findIndex((p) => p.id === registro.id);
  // a miniatura nova (Ctrl+S) troca a antiga; nas gravações automáticas a antiga fica
  const mini = miniatura ?? (i >= 0 ? lista[i].miniatura : undefined);
  if (mini) registro.miniatura = mini;
  if (i >= 0) lista[i] = registro;
  else lista.unshift(registro);
  return gravar(lista, armazem) ? registro.id : null;
}

export function excluirProjeto(id: string, armazem: Armazem = localStorage): void {
  gravar(
    listarProjetos(armazem).filter((p) => p.id !== id),
    armazem,
  );
}

/** Uma linha da comparação: nome do indicador e o valor de cada projeto (texto) */
export interface LinhaComparacao {
  rotulo: string;
  valores: string[];
  /** Índice do melhor projeto nesta linha (null = não se aplica ou empate) */
  melhor: number | null;
}

const num = (v: number, casas = 0) => v.toLocaleString('pt-BR', { maximumFractionDigits: casas, minimumFractionDigits: casas });
const reais = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

/** Compara projetos lado a lado: capacidade, aço, valor e o custo por posição (sem DOM). */
export function compararProjetos(cfgs: RackConfig[]): LinhaComparacao[] {
  const d = cfgs.map((c) => {
    // números comuns a qualquer produto (drive-in, mezanino… têm os seus)
    const nums = numerosProduto(c);
    const q = { posicoesPalete: nums.posicoes, cargaTotal: nums.cargaTotal, pesoAco: nums.pesoAco, fileiras: 0, modulosTotal: 0 };
    const total = nums.total;
    const cen = baseadoEmPortaPaletes(c) && c.cenario.galpao ? cenario(c) : null;
    return {
      q,
      nums,
      total,
      niveis: baseadoEmPortaPaletes(c) ? c.planos.length + (c.palete.usarPiso ? 1 : 0) : 0,
      ok: nums.ok,
      galpao: cen ? `${num(cen.medidas.x / 1000, 0)} × ${num(cen.medidas.z / 1000, 0)} m` : '—',
      area: cen ? (cen.medidas.x * cen.medidas.z) / 1e6 : 0,
    };
  });
  // melhor: maior (ou menor) valor, se não houver empate no topo
  const melhor = (vals: number[], maior: boolean): number | null => {
    const validos = vals.map((v, i) => [v, i] as const).filter(([v]) => Number.isFinite(v) && v > 0);
    if (validos.length < 2) return null;
    validos.sort((a, b) => (maior ? b[0] - a[0] : a[0] - b[0]));
    return validos[0][0] === validos[1][0] ? null : validos[0][1];
  };
  const linha = (rotulo: string, vals: number[], fmt: (v: number) => string, maior: boolean | null): LinhaComparacao => ({
    rotulo,
    valores: vals.map((v) => (Number.isFinite(v) && v > 0 ? fmt(v) : '—')),
    melhor: maior === null ? null : melhor(vals, maior),
  });
  return [
    { rotulo: 'Produto', valores: d.map((x) => x.nums.nome), melhor: null },
    linha('Posições-palete', d.map((x) => x.q.posicoesPalete), (v) => num(v), true),
    linha('Níveis (com o piso)', d.map((x) => x.niveis), (v) => num(v), null),
    { rotulo: 'Arranjo', valores: d.map((x) => x.nums.resumo), melhor: null },
    linha('Capacidade total (t)', d.map((x) => x.q.cargaTotal / 1000), (v) => num(v), true),
    linha('Aço estimado (kg)', d.map((x) => x.q.pesoAco), (v) => num(v), false),
    linha('Aço por posição (kg)', d.map((x) => x.q.pesoAco / Math.max(1, x.q.posicoesPalete)), (v) => num(v, 1), false),
    linha('Valor total', d.map((x) => x.total), reais, false),
    linha('Valor por posição', d.map((x) => (x.total ? x.total / Math.max(1, x.q.posicoesPalete) : 0)), reais, false),
    { rotulo: 'Galpão', valores: d.map((x) => x.galpao), melhor: null },
    linha('Posições por 100 m² de galpão', d.map((x) => (x.area ? (x.q.posicoesPalete / x.area) * 100 : 0)), (v) => num(v), true),
    { rotulo: 'Estrutura', valores: d.map((x) => (x.ok ? '✓ atende' : '⚠ revisar')), melhor: null },
  ];
}

export interface ApiProjetos {
  atual(): RackConfig;
  idAtual(): string | null;
  /** Abre um projeto da lista como projeto de trabalho */
  abrir(cfg: RackConfig, id: string): void;
  /** O projeto de trabalho passou a ser (ou deixou de ser) um item da lista */
  vincular(id: string | null): void;
  avisar(texto: string): void;
}

/** Janela "Projetos salvos": salvar o atual, abrir, duplicar e excluir. */
export function abrirProjetos(raiz: HTMLElement, api: ApiProjetos): void {
  const corpo = h('div', { class: 'rc-proj-lista' });
  const dlg = h(
    'dialog',
    { class: 'rc-dialogo rc-dialogo-medio' },
    h(
      'div',
      { class: 'rc-calc' },
      h('header', {}, h('h2', {}, 'Projetos salvos neste navegador'), h('span', { class: 'rc-espaco' }), h('button', { type: 'button', class: 'rc-icone neutro', 'aria-label': 'Fechar', onclick: () => dlg.close() }, '✕')),
      corpo,
      h(
        'footer',
        {},
        h('span', { class: 'rc-dica-txt rc-espaco' }, 'A lista fica só neste navegador. Para levar a outra máquina, use Exportar JSON ou o link.'),
        h(
          'button',
          {
            type: 'button',
            class: 'rc-btn',
            onclick: () => {
              const id = guardarProjeto(api.atual(), null);
              if (id) api.vincular(id);
              desenhar();
            },
          },
          'Salvar como novo',
        ),
        h(
          'button',
          {
            type: 'button',
            class: 'rc-btn primario',
            onclick: () => {
              const id = guardarProjeto(api.atual(), api.idAtual());
              if (id) {
                api.vincular(id);
                api.avisar('Projeto salvo na lista. As próximas alterações são gravadas nele automaticamente.');
              } else alert('Não foi possível salvar: o armazenamento do navegador está cheio ou bloqueado.');
              desenhar();
            },
          },
          'Salvar projeto atual',
        ),
      ),
    ),
  );

  /** Projetos marcados para comparar */
  const marcados = new Set<string>();
  let comparando = false;

  function tabelaComparacao(lista: ProjetoSalvo[]): HTMLElement {
    const escolhidos = lista.filter((p) => marcados.has(p.id));
    const linhas = compararProjetos(escolhidos.map((p) => p.cfg));
    return h(
      'div',
      { class: 'rc-comparar' },
      h(
        'div',
        { class: 'rc-acoes' },
        h('button', { type: 'button', class: 'rc-btn', onclick: () => ((comparando = false), desenhar()) }, '← Voltar à lista'),
        h('span', { class: 'rc-dica-txt' }, 'Em destaque, o melhor de cada linha.'),
      ),
      h(
        'div',
        { class: 'rc-tabela-rolagem' },
        h(
          'table',
          { class: 'rc-tabela rc-tabela-comparar' },
          h('thead', {}, h('tr', {}, h('th', {}, ''), ...escolhidos.map((p) => h('th', {}, p.nome || 'Sem nome', p.cliente ? h('small', {}, p.cliente) : null)))),
          h('tbody', {}, ...linhas.map((l) => h('tr', {}, h('th', {}, l.rotulo), ...l.valores.map((v, i) => h('td', { class: l.melhor === i ? 'melhor' : '' }, v))))),
        ),
      ),
    );
  }

  function desenhar(): void {
    const lista = listarProjetos();
    if (!lista.length) {
      corpo.replaceChildren(h('p', { class: 'rc-nota' }, 'Nenhum projeto salvo ainda. Use "Salvar projeto atual" para guardar o que está aberto.'));
      return;
    }
    for (const id of [...marcados]) if (!lista.some((p) => p.id === id)) marcados.delete(id);
    if (comparando && marcados.size >= 2) {
      corpo.replaceChildren(tabelaComparacao(lista));
      return;
    }
    comparando = false;
    const barra = h(
      'div',
      { class: 'rc-acoes rc-comparar-barra' },
      h('span', { class: 'rc-dica-txt rc-espaco' }, marcados.size >= 2 ? `${marcados.size} projetos marcados` : 'Marque 2 ou mais projetos para comparar lado a lado (posições, aço, valor).'),
      h('button', { type: 'button', class: 'rc-btn primario', disabled: marcados.size < 2, onclick: () => ((comparando = true), desenhar()) }, 'Comparar'),
    );
    corpo.replaceChildren(
      ...(lista.length >= 2 ? [barra] : []),
      ...lista.map((p) => {
        const atual = p.id === api.idAtual();
        const quando = p.atualizado ? new Date(p.atualizado).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '';
        return h(
          'div',
          { class: `rc-proj ${atual ? 'atual' : ''}` },
          lista.length >= 2 &&
            h('input', {
              type: 'checkbox',
              class: 'rc-proj-marca',
              checked: marcados.has(p.id),
              'aria-label': `Comparar ${p.nome || 'projeto'}`,
              onchange: (ev: Event) => {
                if ((ev.target as HTMLInputElement).checked) marcados.add(p.id);
                else marcados.delete(p.id);
                desenhar();
              },
            }),
          h('div', { class: 'rc-proj-info' }, h('strong', {}, p.nome || 'Sem nome'), h('small', {}, [p.cliente, quando, atual ? 'aberto agora' : ''].filter(Boolean).join(' · '))),
          h(
            'button',
            {
              type: 'button',
              class: 'rc-btn',
              disabled: atual,
              onclick: () => {
                api.abrir(p.cfg, p.id);
                dlg.close();
              },
            },
            'Abrir',
          ),
          h(
            'button',
            {
              type: 'button',
              class: 'rc-btn',
              onclick: () => {
                const copia: RackConfig = JSON.parse(JSON.stringify(p.cfg));
                copia.projeto.nome = `${p.nome} (cópia)`;
                guardarProjeto(copia, null);
                desenhar();
              },
            },
            'Duplicar',
          ),
          h(
            'button',
            {
              type: 'button',
              class: 'rc-icone',
              title: 'Excluir da lista',
              'aria-label': `Excluir ${p.nome}`,
              onclick: () => {
                if (!confirm(`Excluir "${p.nome}" da lista? Isso não pode ser desfeito.`)) return;
                excluirProjeto(p.id);
                if (atual) api.vincular(null);
                desenhar();
              },
            },
            '✕',
          ),
        );
      }),
    );
  }

  dlg.addEventListener('close', () => dlg.remove());
  raiz.append(dlg);
  desenhar();
  dlg.showModal();
}
