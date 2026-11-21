// Revisões do projeto (Rev. 0, 1, 2…): uma cópia do projeto guardada com data e descrição, dentro do
// próprio projeto (vai junto no arquivo e nos projetos salvos). Dá para comparar a atual com uma revisão
// (o que mudou, em texto) e voltar a uma revisão. A parte pura (salvar, comparar) não usa DOM.

import { quantitativos, verificar } from './calculo.ts';
import { codigoColuna, codigoLongarina } from './catalogo.ts';
import type { RackConfig } from './modelo.ts';
import { h } from './painel.ts';
import { tiposDeModulo } from './tiposModulo.ts';
import { numerosProduto, resumoProduto } from './produtos.ts';

export interface Revisao {
  numero: number;
  /** Data e hora (ISO) */
  data: string;
  descricao: string;
  /** Cópia do projeto (sem as revisões) */
  projeto: unknown;
}

/** Limite de revisões guardadas (as mais antigas saem) */
export const MAX_REVISOES = 20;

/** Projeto sem a lista de revisões (o que vai dentro de cada revisão). */
export function semRevisoes(cfg: RackConfig): Omit<RackConfig, 'revisoes'> {
  const { revisoes: _r, ...resto } = JSON.parse(JSON.stringify(cfg)) as RackConfig;
  return resto;
}

/** Guarda a revisão atual com a descrição; o número é o seguinte ao último (a primeira é a 0). */
export function salvarRevisao(cfg: RackConfig, descricao: string, agora = new Date()): Revisao {
  const numero = cfg.revisoes.length ? Math.max(...cfg.revisoes.map((r) => r.numero)) + 1 : 0;
  cfg.projeto.revisao = String(numero);
  const r: Revisao = { numero, data: agora.toISOString(), descricao: descricao.trim() || (numero === 0 ? 'Emissão inicial' : `Revisão ${numero}`), projeto: semRevisoes(cfg) };
  cfg.revisoes = [...cfg.revisoes, r].slice(-MAX_REVISOES);
  return r;
}

const n = (v: number, casas = 0) => v.toLocaleString('pt-BR', { maximumFractionDigits: casas, minimumFractionDigits: casas });

/**
 * O que mudou de `antes` para `depois`, em frases curtas (para o cliente e para a obra):
 * layout, medidas, perfis, níveis, tipos de módulo e as quantidades de peças.
 */
export function diferencas(antes: RackConfig, depois: RackConfig): string[] {
  const ra = resumoProduto(antes);
  const rb = resumoProduto(depois);
  if (ra || rb) return diferencasProduto(antes, depois);
  const d: string[] = [];
  const mudou = (rotulo: string, a: string | number, b: string | number, un = '') => {
    if (a !== b) d.push(`${rotulo}: ${typeof a === 'number' ? n(a) : a}${un} → ${typeof b === 'number' ? n(b) : b}${un}`);
  };
  const qa = quantitativos(antes);
  const qb = quantitativos(depois);
  mudou('Blocos', antes.layout.blocos.length, depois.layout.blocos.length);
  mudou('Módulos', qa.modulosTotal, qb.modulosTotal);
  mudou('Posições-palete', qa.posicoesPalete, qb.posicoesPalete);
  mudou('Altura das colunas', antes.dimensoes.altura, depois.dimensoes.altura, ' mm');
  mudou('Vão', antes.dimensoes.vao, depois.dimensoes.vao, ' mm');
  mudou('Profundidade', antes.dimensoes.profundidade, depois.dimensoes.profundidade, ' mm');
  mudou('Corredor', antes.layout.corredor, depois.layout.corredor, ' mm');
  mudou('Coluna', codigoColuna(antes.coluna.perfilId, antes.coluna.espessura), codigoColuna(depois.coluna.perfilId, depois.coluna.espessura));
  const niveis = (c: RackConfig) => c.planos.map((p) => `${p.altura}/${p.carga}/${codigoLongarina(p.longarinaId, p.espessura)}`).join(' ');
  if (niveis(antes) !== niveis(depois)) {
    mudou('Níveis', antes.planos.length, depois.planos.length);
    const cargaA = Math.max(0, ...antes.planos.map((p) => p.carga));
    const cargaB = Math.max(0, ...depois.planos.map((p) => p.carga));
    mudou('Maior carga por nível', cargaA, cargaB, ' kg');
    if (antes.planos.length === depois.planos.length && cargaA === cargaB) d.push('Alturas ou longarinas dos níveis mudaram');
  }
  // tipos de módulo: quantidades por código e tipos novos / que saíram
  const ta = new Map(tiposDeModulo(antes).tipos.map((t) => [t.codigo, t.quantidade]));
  const tb = new Map(tiposDeModulo(depois).tipos.map((t) => [t.codigo, t.quantidade]));
  for (const [cod, qtd] of tb) if (!ta.has(cod)) d.push(`Tipo novo ${cod}: ${n(qtd)} módulo(s)`);
  for (const [cod] of ta) if (!tb.has(cod)) d.push(`Tipo ${cod} saiu`);
  for (const [cod, qtd] of tb) if (ta.has(cod) && ta.get(cod) !== qtd) d.push(`${cod}: ${n(ta.get(cod)!)} → ${n(qtd)} módulo(s)`);
  // peças (quantitativos): item + especificação
  const chave = (i: { item: string; descricao: string }) => `${i.item} · ${i.descricao}`.replace(/ · $/, '');
  const pa = new Map(qa.itens.map((i) => [chave(i), i]));
  const pb = new Map(qb.itens.map((i) => [chave(i), i]));
  for (const [k, i] of pb) {
    const a = pa.get(k);
    if (!a) d.push(`+ ${k}: ${n(i.quantidade, 1)} ${i.unidade}`);
    else if (a.quantidade !== i.quantidade) d.push(`${k}: ${n(a.quantidade, 1)} → ${n(i.quantidade, 1)} ${i.unidade}`);
  }
  for (const [k, i] of pa) if (!pb.has(k)) d.push(`− ${k} (${n(i.quantidade, 1)} ${i.unidade})`);
  const okA = verificar(antes).ok;
  const okB = verificar(depois).ok;
  if (okA !== okB) d.push(okB ? 'Verificação: passou a atender' : 'Verificação: passou a ter itens reprovados');
  return d;
}

/** Diferenças quando algum dos dois não é porta-paletes: produto, escopo, peças e verificação. */
function diferencasProduto(antes: RackConfig, depois: RackConfig): string[] {
  const d: string[] = [];
  const na = numerosProduto(antes);
  const nb = numerosProduto(depois);
  if (na.nome !== nb.nome) d.push(`Produto: ${na.nome} → ${nb.nome}`);
  const ea = new Map(resumoProduto(antes)?.escopo ?? []);
  for (const [k, v] of resumoProduto(depois)?.escopo ?? []) if (ea.has(k) && ea.get(k) !== v) d.push(`${k}: ${ea.get(k)} → ${v}`);
  const itens = (c: RackConfig) => resumoProduto(c)?.itens ?? quantitativos(c).itens;
  const chave = (i: { item: string; descricao: string }) => `${i.item} · ${i.descricao}`.replace(/ · $/, '');
  const pa = new Map(itens(antes).map((i) => [chave(i), i]));
  const pb = new Map(itens(depois).map((i) => [chave(i), i]));
  for (const [k, i] of pb) {
    const a = pa.get(k);
    if (!a) d.push(`+ ${k}: ${n(i.quantidade, 1)} ${i.unidade}`);
    else if (a.quantidade !== i.quantidade) d.push(`${k}: ${n(a.quantidade, 1)} → ${n(i.quantidade, 1)} ${i.unidade}`);
  }
  for (const [k, i] of pa) if (!pb.has(k)) d.push(`− ${k} (${n(i.quantidade, 1)} ${i.unidade})`);
  if (na.ok !== nb.ok) d.push(nb.ok ? 'Verificação: passou a atender' : 'Verificação: passou a ter itens reprovados');
  return d;
}

// ---------------------------------------------------------------- janela

export interface ApiRevisoes {
  /** Projeto atual (cópia) */
  atual(): RackConfig;
  /** Lê um projeto guardado numa revisão (saneado) */
  ler(projeto: unknown): RackConfig;
  /** Grava a revisão no projeto (com desfazer) */
  salvar(descricao: string): void;
  /** Volta o projeto à revisão (mantém a lista de revisões; com desfazer) */
  voltar(r: Revisao): void;
  avisar(texto: string): void;
}

export function abrirRevisoes(raiz: HTMLElement, api: ApiRevisoes): void {
  const corpo = h('div', { class: 'rc-rev-corpo' });
  const inpDesc = h('input', { type: 'text', maxlength: 120, placeholder: 'ex.: cliente pediu mais um nível no bloco 2' });
  const btnSalvar = h('button', { type: 'button', class: 'rc-btn primario' }, 'Salvar revisão');
  const dataBr = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

  const desenhar = (comparando: Revisao | null = null): void => {
    const cfg = api.atual();
    const revs = [...cfg.revisoes].reverse();
    const proxima = cfg.revisoes.length ? Math.max(...cfg.revisoes.map((r) => r.numero)) + 1 : 0;
    btnSalvar.textContent = `Salvar como Rev. ${proxima}`;
    const lista = revs.length
      ? h(
          'ul',
          { class: 'rc-rev-lista' },
          ...revs.map((r) => {
            const proj = api.ler(r.projeto);
            const nums = numerosProduto(proj);
            return h(
              'li',
              { class: comparando === r ? 'ativo' : '' },
              h('div', {}, h('b', {}, `Rev. ${r.numero}`), h('span', {}, ` ${dataBr(r.data)} · ${nums.nome} · ${nums.posicoes ? `${n(nums.posicoes)} posições` : nums.resumo}`), h('p', {}, r.descricao)),
              h(
                'div',
                { class: 'rc-acoes' },
                h('button', { type: 'button', class: 'rc-btn', onclick: () => desenhar(comparando === r ? null : r) }, comparando === r ? 'Fechar comparação' : 'Comparar com o atual'),
                h(
                  'button',
                  {
                    type: 'button',
                    class: 'rc-btn',
                    onclick: () => {
                      if (!confirm(`Voltar o projeto à Rev. ${r.numero}? O estado atual fica no desfazer (Ctrl+Z).`)) return;
                      api.voltar(r);
                      api.avisar(`Projeto voltou à Rev. ${r.numero}. Desfazer (Ctrl+Z) traz o anterior.`);
                      desenhar();
                    },
                  },
                  'Voltar a esta',
                ),
              ),
            );
          }),
        )
      : h('p', { class: 'rc-dica-txt' }, 'Nenhuma revisão ainda. Salve a primeira (Rev. 0) quando enviar o projeto ao cliente; depois, a cada mudança combinada, salve a seguinte.');
    let comparacao: HTMLElement | null = null;
    if (comparando) {
      const difs = diferencas(api.ler(comparando.projeto), cfg);
      comparacao = h(
        'section',
        { class: 'rc-rev-dif' },
        h('h3', {}, `O que mudou da Rev. ${comparando.numero} para o projeto atual`),
        difs.length ? h('ul', {}, ...difs.map((x) => h('li', {}, x))) : h('p', {}, 'Nada mudou na estrutura, nos tipos de módulo nem nas peças.'),
      );
    }
    corpo.replaceChildren(
      h('div', { class: 'rc-rev-nova' }, h('label', { class: 'rc-campo' }, h('span', { class: 'rc-rotulo' }, 'Descrição da revisão'), h('span', { class: 'rc-controle' }, inpDesc)), btnSalvar),
      comparacao ?? '',
      lista,
    );
  };
  btnSalvar.addEventListener('click', () => {
    api.salvar(inpDesc.value);
    inpDesc.value = '';
    api.avisar('Revisão salva. O número da revisão do projeto foi atualizado (sai no relatório, na proposta e nos manuais).');
    desenhar();
  });

  const dlg = h(
    'dialog',
    { class: 'rc-dialogo rc-dialogo-medio rc-revisoes' },
    h(
      'div',
      { class: 'rc-calc' },
      h('header', {}, h('h2', {}, 'Revisões do projeto'), h('span', { class: 'rc-espaco' }), h('button', { type: 'button', class: 'rc-icone neutro', 'aria-label': 'Fechar', onclick: () => dlg.close() }, '✕')),
      corpo,
    ),
  );
  dlg.addEventListener('close', () => dlg.remove());
  raiz.append(dlg);
  desenhar();
  dlg.showModal();
}
