// Etapas do assistente: cada etapa pergunta um grupo de informações ao usuário
// e está associada a um enquadramento de câmera na cena 3D.

import { prazoMontagem } from './bimProdutos.ts';
import { acessorios, capacidadeColuna, capacidadeLongarina, dimensionarAutomatico, geometria, orcamento, orcamentoDe, pesoColunaM, pesoLongarinaM, posicoesPaletes, quantitativos, sugerirLongarina, temTunel, vaoCritico, verificar, verificarColuna, verificarPlano, type ItemQuantitativo } from './calculo.ts';
import { ACOS, PERFIS_COLUNA, PERFIS_LONGARINA, SAPATAS, TRAVESSAS, codigoColuna, codigoLongarina, origemCatalogo, perfilColuna, perfilLongarina } from './catalogo.ts';
import { dadosChecklist } from './documentos.ts';
import type { NomePose } from './cena3d.ts';
import { aplicarModeloGalpao, cenario } from './cenario.ts';
import type { CargaPosicao } from './modelo.ts';
import { ITENS_PRECO, LIMITES, MODELOS_GALPAO, TIPOS_CARGA, especialDe, novoId, type Bloco, type ModeloGalpao, type RackConfig, type TipoBloco } from './modelo.ts';

export interface Ctx {
  readonly cfg: RackConfig;
  readonly planoSelId: string | null;
  /** Aviso rápido no rodapé ("Desfazer (Ctrl+Z)." no texto vira botão) */
  avisar?(texto: string): void;
  /** Aplica uma alteração na configuração. `redesenhar` reconstrói o painel da etapa. */
  alterar(fn: (c: RackConfig) => void, redesenhar?: boolean): void;
  selecionarPlano(id: string): void;
  exportar(): void;
  importar(): void;
  gerarChecklist(): void;
  gerarDimensionamento(): void;
  abrirCalculador(): void;
  /** Montagem em 3D (a estrutura se montando sozinha) */
  montagem3d?(): void;
  /** Calculador de módulos que, ao aplicar, passa o modo rápido a usar os blocos calculados */
  abrirCalculadorRapido?(): void;
  imprimirRelatorio(): void;
  abrirMenuModulo(bloco: number, mod: number): void;
  /** Conjunto de níveis em edição na etapa "Planos" (null = níveis padrão) */
  readonly conjuntoEdicao: string | null;
  editarConjunto(id: string | null): void;
  /** Volta layout, dimensões, perfis, níveis e palete ao padrão; mantém projeto, checklist e cores. */
  zerarEstrutura(): void;
  reiniciar(): void;
  /** Imagens ilustrando cada tipo de carga (vazio se não houver 3D) */
  miniaturasCarga(tipos: CargaPosicao[]): Map<CargaPosicao, string>;
  /** Vai para a etapa seguinte */
  avancar(): void;
  /** Vai à etapa pelo id (se ela existir no fluxo em uso) */
  irParaEtapaId(id: string): void;
  /** Ações da vista 3D e da proposta, usadas pelo modo rápido */
  simular(): void;
  andar(): void;
  abrirProposta(): void;
  /** Entra no modo Dirigir (empilhadeira) */
  dirigir(): void;
  /** Refaz blocos e módulos para a estrutura caber no galpão (src/montagem.ts); false se nada couber */
  encaixarNoGalpao(c: RackConfig): boolean;
  /** Modo do assistente: poucas perguntas (rápido) ou todas as etapas técnicas (completo) */
  readonly modo: ModoAssistente;
  mudarModo(modo: ModoAssistente): void;
}

/** rápido (4 perguntas), completo (todas as etapas) ou um fluxo com só as etapas de um trabalho */
export type ModoAssistente = 'rapido' | 'completo' | 'checklist' | 'dimensionar';

export interface EtapaRender {
  el: HTMLElement;
  atualizar?: () => void;
}

export interface Etapa {
  id: NomePose;
  titulo: string;
  pergunta: string;
  render(ctx: Ctx): EtapaRender;
  /** Executado quando o usuário segue desta etapa para uma posterior */
  aoAvancar?: (ctx: Ctx) => void;
}

// ---------------------------------------------------------------- utilitários de DOM

type Filho = Node | string | null | undefined | false;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, unknown> = {},
  ...filhos: Filho[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'class') el.className = String(v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const f of filhos) if (f) el.append(f);
  return el;
}

export function campo(rotulo: string, controle: HTMLElement, un?: string): HTMLElement {
  return h('label', { class: 'rc-campo' }, h('span', { class: 'rc-rotulo' }, rotulo), h('span', { class: 'rc-controle' }, controle, un ? h('em', {}, un) : null));
}

export function campoNumero(
  rotulo: string,
  valor: number,
  [min, max]: readonly [number, number],
  aoMudar: (v: number, final: boolean) => void,
  o: { un?: string; passo?: number } = {},
): HTMLElement {
  const inp = h('input', { type: 'number', value: valor, min, max, step: o.passo ?? 1 });
  inp.addEventListener('input', () => {
    const v = parseFloat(inp.value);
    const valido = Number.isFinite(v) && v >= min && v <= max;
    inp.classList.toggle('invalido', !valido);
    if (valido) aoMudar(v, false);
  });
  inp.addEventListener('change', () => {
    let v = parseFloat(inp.value);
    if (!Number.isFinite(v)) v = valor;
    v = Math.min(max, Math.max(min, v));
    inp.value = String(v);
    inp.classList.remove('invalido');
    aoMudar(v, true);
  });
  return campo(rotulo, inp, o.un);
}

export function campoSelect<T extends string | number>(
  rotulo: string,
  opcoes: [T, string][],
  valor: T,
  aoMudar: (v: T) => void,
): HTMLElement {
  const sel = h('select', {});
  for (const [v, t] of opcoes) sel.append(h('option', { value: v, selected: v === valor }, t));
  sel.addEventListener('change', () => aoMudar(opcoes[sel.selectedIndex][0]));
  return campo(rotulo, sel);
}

export function campoTexto(rotulo: string, valor: string, aoMudar: (v: string) => void, dica = ''): HTMLElement {
  const inp = h('input', { type: 'text', value: valor, placeholder: dica, maxlength: 120 });
  inp.addEventListener('input', () => aoMudar(inp.value));
  return campo(rotulo, inp);
}

function campoData(rotulo: string, valor: string, aoMudar: (v: string) => void): HTMLElement {
  const inp = h('input', { type: 'date', value: valor });
  inp.addEventListener('input', () => {
    if (inp.value) aoMudar(inp.value);
  });
  return campo(rotulo, inp);
}

export function campoArea(rotulo: string, valor: string, aoMudar: (v: string) => void, dica = ''): HTMLElement {
  const ta = h('textarea', { rows: 3, placeholder: dica, maxlength: 2000 });
  ta.value = valor;
  ta.addEventListener('input', () => aoMudar(ta.value));
  return campo(rotulo, ta);
}

function campoCor(rotulo: string, valor: string, aoMudar: (v: string) => void): HTMLElement {
  const inp = h('input', { type: 'color', value: valor });
  const cod = h('code', {}, valor);
  inp.addEventListener('input', () => {
    cod.textContent = inp.value;
    aoMudar(inp.value);
  });
  return h('label', { class: 'rc-campo rc-campo-cor' }, h('span', { class: 'rc-rotulo' }, rotulo), h('span', { class: 'rc-controle' }, inp, cod));
}

export function campoCheck(rotulo: string, valor: boolean, aoMudar: (v: boolean) => void): HTMLElement {
  const inp = h('input', { type: 'checkbox', checked: valor });
  inp.addEventListener('change', () => aoMudar(inp.checked));
  return h('label', { class: 'rc-check' }, inp, h('span', {}, rotulo));
}

export function segmentado<T extends string>(opcoes: [T, string][], valor: T, aoMudar: (v: T) => void): HTMLElement {
  return h(
    'div',
    { class: 'rc-seg', role: 'group' },
    ...opcoes.map(([v, t]) =>
      h('button', { type: 'button', class: v === valor ? 'ativo' : '', 'aria-pressed': v === valor ? 'true' : 'false', onclick: () => aoMudar(v) }, t),
    ),
  );
}

export function medidor(): { el: HTMLElement; definir(frac: number): void } {
  const barra = h('i', {});
  const txt = h('b', {});
  const el = h('span', { class: 'rc-medidor' }, h('span', { class: 'rc-medidor-trilho' }, barra), txt);
  return {
    el,
    definir(frac) {
      barra.style.width = `${Math.min(100, frac * 100)}%`;
      el.dataset.estado = frac > 1 ? 'erro' : frac > 0.9 ? 'alerta' : 'ok';
      txt.textContent = `${(frac * 100).toFixed(0)}%`;
    },
  };
}

const dec = (v: number, casas = 2) => v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });

interface LinhaComparativo {
  celulas: string[];
  /** A capacidade desta opção atende a carga em análise? */
  atende: boolean;
  selecionada: boolean;
  escolher: () => void;
}

/** Tabela de opções de perfil × chapa; cada linha é clicável e mostra se atende a carga. */
function comparativo(cabecalho: string[], linhas: LinhaComparativo[]): HTMLElement {
  return h(
    'table',
    { class: 'rc-tabela rc-comparativo' },
    h('thead', {}, h('tr', {}, ...cabecalho.map((t, i) => h('th', { class: i >= 2 ? 'num' : '' }, t)), h('th', {}, ''))),
    h(
      'tbody',
      {},
      ...linhas.map((l) =>
        h(
          'tr',
          {
            class: `${l.selecionada ? 'sel' : ''} ${l.atende ? '' : 'nao-atende'}`,
            tabindex: 0,
            role: 'button',
            'aria-pressed': l.selecionada ? 'true' : 'false',
            onclick: l.escolher,
            onkeydown: (ev: KeyboardEvent) => {
              if (ev.key === 'Enter' || ev.key === ' ') {
                ev.preventDefault();
                l.escolher();
              }
            },
          },
          ...l.celulas.map((t, i) => h('td', { class: i >= 2 ? 'num' : '' }, t)),
          h('td', { class: 'marca', title: l.atende ? 'Atende' : 'Não atende' }, l.atende ? '✔' : '✖'),
        ),
      ),
    ),
  );
}

export const grade = (...filhos: Filho[]) => h('div', { class: 'rc-grade' }, ...filhos);
export const secao = (titulo: string, ...filhos: Filho[]) => h('section', { class: 'rc-secao' }, h('h3', {}, titulo), ...filhos);
const m = (mm: number) => (mm / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' m';
const kg = (v: number) => v.toLocaleString('pt-BR') + ' kg';

// ---------------------------------------------------------------- etapas

const etapaLayout: Etapa = {
  id: 'layout',
  titulo: 'Projeto e layout',
  pergunta: 'Quais blocos de estrutura o projeto terá? Cada bloco pode ser simples ou duplo.',
  render(ctx) {
    const { cfg } = ctx;
    const resumo = h('p', { class: 'rc-nota' });
    const atualizar = () => {
      const g = geometria(ctx.cfg);
      const q = quantitativos(ctx.cfg);
      resumo.textContent = `${ctx.cfg.layout.blocos.length} bloco(s) · ${q.fileiras} fileira(s) · ${q.modulosTotal} módulos · ocupa ${m(g.comprimento)} × ${m(g.larguraTotal)}`;
    };
    atualizar();

    const n = cfg.layout.blocos.length;
    const mover = (i: number, d: number) =>
      ctx.alterar((c) => {
        const b = c.layout.blocos;
        [b[i], b[i + d]] = [b[i + d], b[i]];
      }, true);
    const cartoes = cfg.layout.blocos.map((b, i) => {
      const mudar = (fn: (x: Bloco) => void, redesenhar = false) =>
        ctx.alterar((c) => {
          const x = c.layout.blocos.find((q) => q.id === b.id);
          if (x) fn(x);
        }, redesenhar);
      return h(
        'div',
        { class: 'rc-bloco' },
        h(
          'header',
          {},
          h('strong', {}, `Bloco ${i + 1}`),
          h('span', { class: 'rc-espaco' }),
          h('button', { type: 'button', class: 'rc-icone neutro', title: 'Mover para o fundo', 'aria-label': `Mover bloco ${i + 1} para o fundo`, disabled: i === 0, onclick: () => mover(i, -1) }, '▲'),
          h('button', { type: 'button', class: 'rc-icone neutro', title: 'Mover para a frente', 'aria-label': `Mover bloco ${i + 1} para a frente`, disabled: i === n - 1, onclick: () => mover(i, 1) }, '▼'),
          h(
            'button',
            {
              type: 'button',
              class: 'rc-icone',
              title: 'Remover bloco',
              'aria-label': `Remover bloco ${i + 1}`,
              disabled: n <= 1,
              onclick: () => ctx.alterar((c) => (c.layout.blocos = c.layout.blocos.filter((q) => q.id !== b.id)), true),
            },
            '✕',
          ),
        ),
        h(
          'div',
          { class: 'rc-bloco-linha' },
          segmentado<TipoBloco>(
            [
              ['simples', 'Simples'],
              ['dupla', 'Duplo'],
            ],
            b.tipo,
            (v) => mudar((x) => (x.tipo = v), true),
          ),
          campoNumero('Módulos', b.modulos, LIMITES.modulos, (v, final) => mudar((x) => (x.modulos = Math.round(v)), final)),
        ),
        cfg.conjuntos.length > 0 &&
          campoSelect(
            'Níveis deste bloco',
            [['', 'Padrão do projeto'], ...cfg.conjuntos.map((k) => [k.id, k.nome] as [string, string])],
            b.conjuntoId ?? '',
            (v) => mudar((x) => (x.conjuntoId = v || null)),
          ),
        i < n - 1 &&
          campoNumero('Corredor depois deste bloco', b.corredorApos ?? cfg.layout.corredor, LIMITES.corredor, (v) => mudar((x) => (x.corredorApos = v)), { un: 'mm', passo: 50 }),
        h(
          'div',
          { class: 'rc-tira', role: 'group', 'aria-label': `Módulos do bloco ${i + 1}` },
          ...Array.from({ length: b.modulos }, (_, k) => {
            const e = especialDe(b, k);
            const nome = e?.tipo === 'tunel' ? 'túnel' : e ? (e.semCarga ? `especial, vão livre de ${e.vao} mm` : `especial, vão de ${e.vao} mm`) : 'normal';
            return h(
              'button',
              { type: 'button', class: `rc-quad ${e?.tipo ?? ''}`, title: `Módulo ${k + 1}: ${nome}`, 'aria-label': `Módulo ${k + 1}, ${nome}: mudar tipo`, onclick: () => ctx.abrirMenuModulo(i, k) },
              e?.tipo === 'tunel' ? 'T' : e ? 'E' : String(k + 1),
            );
          }),
        ),
      );
    });

    const el = h(
      'div',
      {},
      secao(
        'Projeto',
        campoTexto('Nome do projeto', cfg.projeto.nome, (v) => ctx.alterar((c) => (c.projeto.nome = v))),
        campoTexto('Cliente', cfg.projeto.cliente, (v) => ctx.alterar((c) => (c.projeto.cliente = v)), 'nome que sai no checklist'),
        grade(
          campoData('Data', cfg.projeto.data, (v) => ctx.alterar((c) => (c.projeto.data = v))),
          campoTexto('Revisão', cfg.projeto.revisao, (v) => ctx.alterar((c) => (c.projeto.revisao = v)), 'opcional'),
        ),
      ),
      secao(
        'Blocos (do fundo para a frente)',
        h('div', { class: 'rc-planos' }, ...cartoes),
        h(
          'div',
          { class: 'rc-acoes' },
          h(
            'button',
            {
              type: 'button',
              class: 'rc-btn',
              disabled: n >= LIMITES.maxBlocos,
              onclick: () =>
                ctx.alterar((c) => {
                  const ult = c.layout.blocos[c.layout.blocos.length - 1];
                  c.layout.blocos.push({ ...ult, id: novoId(), especiais: [] });
                }, true),
            },
            '+ Adicionar bloco',
          ),
          h('button', { type: 'button', class: 'rc-btn primario', onclick: () => ctx.abrirCalculador(), title: 'Calcula quantos módulos cabem na área do cliente' }, 'Calcular pelo galpão / planta'),
          h('button', { type: 'button', class: 'rc-btn', onclick: () => ctx.zerarEstrutura(), title: 'Volta layout, dimensões, perfis, níveis e palete ao padrão. Mantém nome, cliente, checklist e cores.' }, 'Zerar estrutura'),
        ),
        h('p', { class: 'rc-dica-txt' }, 'Clique em um módulo (aqui ou na planta baixa) para torná-lo túnel ou especial.'),
        resumo,
      ),
      secao(
        'Espaçamentos',
        grade(
          campoNumero('Corredor padrão', cfg.layout.corredor, LIMITES.corredor, (v) => ctx.alterar((c) => (c.layout.corredor = v), true), { un: 'mm', passo: 50 }),
          cfg.layout.blocos.some((b) => b.tipo === 'dupla') &&
            campoNumero('Espaçador entre fileiras', cfg.layout.espacador, LIMITES.espacador, (v) => ctx.alterar((c) => (c.layout.espacador = v)), { un: 'mm', passo: 10 }),
          campoNumero('Altura livre do túnel', cfg.layout.alturaTunel, LIMITES.alturaTunel, (v) => ctx.alterar((c) => (c.layout.alturaTunel = v)), { un: 'mm', passo: 50 }),
        ),
      ),
    );
    return { el, atualizar };
  },
};

/** Só os dados do projeto (usada no fluxo de levantamento e checklist, sem a edição dos blocos). */
export const etapaProjeto: Etapa = {
  id: 'projeto',
  titulo: 'Projeto',
  pergunta: 'Para quem é o projeto? Esses dados saem no checklist e nos documentos.',
  render(ctx) {
    const { cfg } = ctx;
    const el = h(
      'div',
      {},
      secao(
        'Projeto',
        campoTexto('Nome do projeto', cfg.projeto.nome, (v) => ctx.alterar((c) => (c.projeto.nome = v))),
        campoTexto('Cliente', cfg.projeto.cliente, (v) => ctx.alterar((c) => (c.projeto.cliente = v)), 'nome que sai no checklist'),
        grade(
          campoData('Data', cfg.projeto.data, (v) => ctx.alterar((c) => (c.projeto.data = v))),
          campoTexto('Revisão', cfg.projeto.revisao, (v) => ctx.alterar((c) => (c.projeto.revisao = v)), 'opcional'),
        ),
      ),
      h('p', { class: 'rc-dica-txt' }, 'A estrutura (blocos, módulos e níveis) fica para o fluxo "Dimensionar a estrutura". Aqui o foco é o levantamento: galpão, palete e as informações comerciais.'),
    );
    return { el, atualizar: () => {} };
  },
};

const etapaDimensoes: Etapa = {
  id: 'dimensoes',
  titulo: 'Dimensões do módulo',
  pergunta: 'Quais são a altura, a profundidade e a largura do vão?',
  render(ctx) {
    const { cfg } = ctx;
    const resumo = h('p', { class: 'rc-nota' });
    const atualizar = () => {
      const g = geometria(ctx.cfg);
      resumo.textContent = `Comprimento da fileira: ${m(g.comprimento)} · passo entre quadros: ${g.passo} mm`;
    };
    atualizar();
    const el = h(
      'div',
      {},
      secao(
        'Módulo',
        grade(
          campoNumero('Altura da coluna', cfg.dimensoes.altura, LIMITES.altura, (v) => ctx.alterar((c) => (c.dimensoes.altura = v)), { un: 'mm', passo: 50 }),
          campoNumero('Profundidade do quadro', cfg.dimensoes.profundidade, LIMITES.profundidade, (v) => ctx.alterar((c) => (c.dimensoes.profundidade = v)), { un: 'mm', passo: 50 }),
          campoNumero('Largura do vão (longarina)', cfg.dimensoes.vao, LIMITES.vao, (v) => ctx.alterar((c) => (c.dimensoes.vao = v)), { un: 'mm', passo: 50 }),
          campoNumero('Pé-direito disponível', cfg.checklist.peDireito, LIMITES.peDireito, (v) => ctx.alterar((c) => (c.checklist.peDireito = v)), { un: 'mm', passo: 50 }),
        ),
        resumo,
        h('p', { class: 'rc-dica-txt' }, 'As cotas em amarelo na cena acompanham os valores digitados.'),
      ),
    );
    return { el, atualizar };
  },
};

const etapaColunas: Etapa = {
  id: 'colunas',
  titulo: 'Colunas e chapas',
  pergunta: 'Qual perfil, chapa e aço serão usados nas colunas?',
  render(ctx) {
    const { cfg } = ctx;
    const pc = perfilColuna(cfg.coluna.perfilId);
    const med = medidor();
    const info = h('p', { class: 'rc-nota' });
    const travInfo = h('p', { class: 'rc-nota' });
    const elComparativo = h('div', {});
    const desenharComparativo = (cargaKg: number) => {
      const atual = ctx.cfg.coluna;
      elComparativo.replaceChildren(
        comparativo(
          ['Coluna', 'Face × aba', 'Chapa', 'kg/m', 'Capac. (kg)'],
          PERFIS_COLUNA.flatMap((p) =>
            p.espessuras.map((t) => {
              const cap = capacidadeColuna(ctx.cfg, p.id, t);
              return {
                celulas: [p.nome, `${p.b} × ${p.d}`, dec(t), dec(pesoColunaM(p, t), 1), cap.toLocaleString('pt-BR')],
                atende: cap >= cargaKg,
                selecionada: p.id === atual.perfilId && t === atual.espessura,
                escolher: () =>
                  ctx.alterar((c) => {
                    c.coluna.perfilId = p.id;
                    c.coluna.espessura = t;
                  }, true),
              };
            }),
          ),
        ),
      );
    };
    const atualizar = () => {
      const r = verificarColuna(ctx.cfg);
      desenharComparativo(r.cargaKg);
      const e = ctx.cfg.estrutura;
      const vale = e.distanciadoresAltura < 5 ? e.travamentoNdaMenor5 : e.travamentoNdaMaior5;
      travInfo.textContent = `Com ${e.distanciadoresAltura} distanciador(es) na altura (nda ${e.distanciadoresAltura < 5 ? '< 5' : '≥ 5'}), valem ${vale} travamento(s) na altura.`;
      med.definir(r.aproveitamento);
      info.textContent = `Carga por coluna: ${kg(Math.round(r.cargaKg))} · capacidade estimada: ${kg(r.capacidadeKg)} · maior trecho livre: ${r.trechoLivre} mm`;
    };
    atualizar();
    const el = h(
      'div',
      {},
      secao(
        'Coluna',
        grade(
          campoSelect(
            'Perfil',
            PERFIS_COLUNA.map((p) => [p.id, `Coluna ${p.nome} — ${p.b} × ${p.d} mm`] as [string, string]),
            cfg.coluna.perfilId,
            (v) =>
              ctx.alterar((c) => {
                c.coluna.perfilId = v;
                const esps = perfilColuna(v).espessuras;
                if (!esps.includes(c.coluna.espessura)) c.coluna.espessura = esps[0];
              }, true),
          ),
          campoSelect(
            'Chapa (espessura)',
            pc.espessuras.map((t) => [t, `${t.toFixed(2)} mm`] as [number, string]),
            cfg.coluna.espessura,
            (v) => ctx.alterar((c) => (c.coluna.espessura = v)),
          ),
          campoSelect(
            'Aço',
            ACOS.map((a) => [a.id, a.nome] as [string, string]),
            cfg.coluna.acoId,
            (v) => ctx.alterar((c) => (c.coluna.acoId = v)),
          ),
          campoNumero('Passo do travamento', cfg.coluna.passoTravamento, LIMITES.passoTravamento, (v) => ctx.alterar((c) => (c.coluna.passoTravamento = v)), { un: 'mm', passo: 50 }),
        ),
      ),
      secao(
        'Aproveitamento da coluna',
        med.el,
        info,
        h(
          'div',
          { class: 'rc-acoes' },
          h('button', { type: 'button', class: 'rc-btn primario', title: 'Escolhe a coluna e as longarinas mais leves do catálogo que atendem as cargas', onclick: () =>
            ctx.alterar((c) => {
              if (!dimensionarAutomatico(c)) alert('Nenhuma opção do catálogo atende todas as cargas. Ficaram as opções mais resistentes; veja os itens reprovados no resumo.');
            }, true) }, 'Dimensionar automaticamente'),
        ),
      ),
      secao(
        'Comparar colunas',
        h('p', { class: 'rc-dica-txt' }, 'Capacidade estimada por coluna com o aço, os níveis e o travamento atuais. Clique em uma linha para escolher.'),
        elComparativo,
      ),
      secao(
        'Quadro (ficha de dimensionamento)',
        grade(
          campoSelect(
            'Perfil da sapata',
            [...new Set([...SAPATAS, cfg.estrutura.sapata])].map((x) => [x, x] as [string, string]),
            cfg.estrutura.sapata,
            (v) => ctx.alterar((c) => (c.estrutura.sapata = v)),
          ),
          campoSelect(
            'Perfil da travessa',
            [...new Set([...TRAVESSAS, cfg.estrutura.travessa])].map((x) => [x, x] as [string, string]),
            cfg.estrutura.travessa,
            (v) => ctx.alterar((c) => (c.estrutura.travessa = v)),
          ),
          campoNumero('Distanciadores na altura (nda)', cfg.estrutura.distanciadoresAltura, LIMITES.distanciadores, (v) => ctx.alterar((c) => (c.estrutura.distanciadoresAltura = Math.round(v)))),
          h('span', {}),
          campoNumero('Travamentos na altura se nda < 5', cfg.estrutura.travamentoNdaMenor5, LIMITES.qtdTravamento, (v) => ctx.alterar((c) => (c.estrutura.travamentoNdaMenor5 = Math.round(v)))),
          campoNumero('Travamentos na altura se nda ≥ 5', cfg.estrutura.travamentoNdaMaior5, LIMITES.qtdTravamento, (v) => ctx.alterar((c) => (c.estrutura.travamentoNdaMaior5 = Math.round(v)))),
        ),
        travInfo,
        campoCheck('Travamento superior (sobre os corredores)', cfg.estrutura.travSuperior, (v) => ctx.alterar((c) => (c.estrutura.travSuperior = v), true)),
        cfg.estrutura.travSuperior &&
          grade(
            campoNumero('Só com colunas a partir de', cfg.estrutura.travSuperiorAlturaMin, [0, 20000], (v, final) => ctx.alterar((c) => (c.estrutura.travSuperiorAlturaMin = Math.round(v)), final), { un: 'mm', passo: 500 }),
            campoNumero('Um a cada', cfg.estrutura.travSuperiorACada, [1, 20], (v, final) => ctx.alterar((c) => (c.estrutura.travSuperiorACada = Math.round(v)), final), { un: 'quadros' }),
          ),
        cfg.estrutura.travSuperior && h('p', { class: 'rc-dica-txt' }, `${acessorios(cfg).travSuperiores.length} travamento(s) superior(es) no projeto. As pontas dos blocos sempre levam. Para pôr ou tirar num lugar específico, clique no módulo (Estrutura e acessórios).`),
        campoCheck('Limitador de fundo', cfg.estrutura.limitadorFundo, (v) => ctx.alterar((c) => (c.estrutura.limitadorFundo = v))),
      ),
    );
    return { el, atualizar };
  },
};

const etapaPlanos: Etapa = {
  id: 'planos',
  titulo: 'Planos de carga',
  pergunta: 'Quais são os níveis, a carga de cada um e a longarina de cada plano?',
  render(ctx) {
    const { cfg } = ctx;
    // a etapa edita os níveis padrão ou um conjunto alternativo (escolhido no seletor do topo)
    const idConj = cfg.conjuntos.some((k) => k.id === ctx.conjuntoEdicao) ? ctx.conjuntoEdicao : null;
    const nv = (c: RackConfig) => c.conjuntos.find((k) => k.id === idConj)?.planos ?? c.planos;
    const definirNv = (c: RackConfig, novos: RackConfig['planos']) => {
      const k = c.conjuntos.find((q) => q.id === idConj);
      if (k) k.planos = novos;
      else c.planos = novos;
    };
    const modsUsam = idConj ? cfg.layout.blocos.flatMap((b, i) => b.especiais.filter((e) => e.conjuntoId === idConj).map((e) => `B${i + 1}·M${e.indice + 1}`)) : [];
    const usam = cfg.layout.blocos.map((b, i) => ((b.conjuntoId ?? null) === idConj ? i + 1 : 0)).filter(Boolean);
    const secaoConjunto = secao(
      'Conjunto de níveis',
      campoSelect(
        'Editando',
        [['', 'Padrão do projeto'], ...cfg.conjuntos.map((k) => [k.id, k.nome] as [string, string])],
        idConj ?? '',
        (v) => ctx.editarConjunto(v || null),
      ),
      idConj && campoTexto('Nome do conjunto', cfg.conjuntos.find((k) => k.id === idConj)!.nome, (v) => ctx.alterar((c) => (c.conjuntos.find((k) => k.id === idConj)!.nome = v || 'Conjunto'))),
      h('p', { class: 'rc-dica-txt' }, usam.length ? `Usado pelo(s) bloco(s) ${usam.join(', ')}. Cada bloco escolhe o conjunto na etapa 1.` : modsUsam.length ? `Níveis próprios do(s) módulo(s) ${modsUsam.join(', ')} (menu do módulo, tipo Especial).` : 'Nenhum bloco usa este conjunto. Escolha-o no bloco, na etapa 1.'),
      h(
        'div',
        { class: 'rc-acoes' },
        h(
          'button',
          {
            type: 'button',
            class: 'rc-btn',
            disabled: cfg.conjuntos.length >= LIMITES.maxConjuntos,
            title: 'Cria um conjunto copiando os níveis que estão na tela',
            onclick: () => {
              const id = novoId();
              ctx.alterar((c) => c.conjuntos.push({ id, nome: `Conjunto ${c.conjuntos.length + 1}`, planos: nv(c).map((q) => ({ ...q, id: novoId() })) }));
              ctx.editarConjunto(id);
            },
          },
          '+ Novo conjunto (cópia deste)',
        ),
        idConj &&
          h(
            'button',
            {
              type: 'button',
              class: 'rc-btn',
              onclick: () => {
                ctx.alterar((c) => {
                  c.conjuntos = c.conjuntos.filter((k) => k.id !== idConj);
                  for (const b of c.layout.blocos) {
                    if (b.conjuntoId === idConj) b.conjuntoId = null;
                    for (const e of b.especiais) if (e.conjuntoId === idConj) e.conjuntoId = null;
                  }
                });
                ctx.editarConjunto(null);
              },
            },
            'Excluir conjunto',
          ),
      ),
    );
    const lista = h('div', { class: 'rc-planos' });
    const atualizadores: (() => void)[] = [];

    // do nível mais alto para o mais baixo, como se vê na estrutura
    [...nv(cfg)].reverse().forEach((p) => {
      const i = nv(cfg).indexOf(p);
      const med = medidor();
      const cap = h('small', {});
      const pl = perfilLongarina(p.longarinaId);
      const mudar = (fn: (x: RackConfig['planos'][number]) => void, redesenhar = false) =>
        ctx.alterar((c) => {
          const x = nv(c).find((q) => q.id === p.id);
          if (x) fn(x);
          if (redesenhar) nv(c).sort((a, b) => a.altura - b.altura);
        }, redesenhar);

      const cartao = h(
        'div',
        { class: 'rc-plano', tabindex: 0 },
        h(
          'header',
          {},
          h('strong', {}, `Nível ${i + 1}`),
          med.el,
          h(
            'button',
            {
              type: 'button',
              class: 'rc-icone',
              title: 'Remover nível',
              'aria-label': `Remover nível ${i + 1}`,
              disabled: nv(cfg).length <= 1,
              onclick: (ev: Event) => {
                ev.stopPropagation();
                ctx.alterar((c) => definirNv(c, nv(c).filter((q) => q.id !== p.id)), true);
              },
            },
            '✕',
          ),
        ),
        grade(
          campoNumero(
            'Altura (topo da longarina)',
            p.altura,
            LIMITES.planoAltura,
            (v, final) => {
              // só reordena (e redesenha a lista) quando o nível muda de posição
              const alturas = nv(ctx.cfg).map((q) => (q.id === p.id ? v : q.altura));
              const foraDeOrdem = alturas.some((a, k) => k > 0 && a < alturas[k - 1]);
              mudar((x) => (x.altura = v), final && foraDeOrdem);
            },
            { un: 'mm', passo: 50 },
          ),
          campoNumero('Carga do nível', p.carga, LIMITES.carga, (v) => mudar((x) => (x.carga = v)), { un: 'kg', passo: 50 }),
          campoSelect(
            'Longarina',
            PERFIS_LONGARINA.map((l) => [l.id, l.nome] as [string, string]),
            p.longarinaId,
            (v) =>
              mudar((x) => {
                x.longarinaId = v;
                const esps = perfilLongarina(v).espessuras;
                if (!esps.includes(x.espessura)) x.espessura = esps[0];
              }, true),
          ),
          campoSelect(
            'Chapa',
            pl.espessuras.map((t) => [t, `${t.toFixed(2)} mm`] as [number, string]),
            p.espessura,
            (v) => mudar((x) => (x.espessura = v)),
          ),
        ),
        campoCheck('Nível de picking', p.picking, (v) => mudar((x) => (x.picking = v))),
        cap,
      );
      cartao.addEventListener('focusin', () => ctx.selecionarPlano(p.id));
      cartao.addEventListener('click', () => ctx.selecionarPlano(p.id));
      atualizadores.push(() => {
        const atual = nv(ctx.cfg).find((q) => q.id === p.id);
        if (!atual) return;
        const r = verificarPlano(ctx.cfg, atual);
        med.definir(r.aproveitamento);
        cap.textContent = `Capacidade ≈ ${kg(r.capacidade)} por par · flecha ${r.flecha.toFixed(1)} mm (limite ${r.flechaLimite.toFixed(1)} mm) · ${kg(Math.round(atual.carga / ctx.cfg.palete.porNivel))} por palete`;
        cartao.classList.toggle('sel', ctx.planoSelId === p.id);
      });
      lista.append(cartao);
    });

    const elComparativo = h('div', {});
    const tituloComparativo = h('p', { class: 'rc-dica-txt' });
    atualizadores.push(() => {
      const c = ctx.cfg;
      const sel = nv(c).find((p) => p.id === ctx.planoSelId) ?? nv(c)[0];
      const n = nv(c).indexOf(sel) + 1;
      tituloComparativo.textContent = `Capacidade estimada por par no vão de ${vaoCritico(c)} mm. Clique em uma linha para aplicar ao nível ${n} (carga de ${kg(sel.carga)}).`;
      elComparativo.replaceChildren(
        comparativo(
          ['Longarina', 'Alt. × larg.', 'Chapa', 'kg/m', 'Capac. (kg)'],
          PERFIS_LONGARINA.flatMap((pl) =>
            pl.espessuras.map((t) => {
              const cap = capacidadeLongarina(c, pl, t);
              return {
                celulas: [pl.nome, `${pl.h} × ${pl.b}`, dec(t), dec(pesoLongarinaM(pl, t), 1), cap.toLocaleString('pt-BR')],
                atende: cap >= sel.carga,
                selecionada: pl.id === sel.longarinaId && t === sel.espessura,
                escolher: () =>
                  ctx.alterar((x) => {
                    const alvo = nv(x).find((p) => p.id === sel.id);
                    if (alvo) Object.assign(alvo, { longarinaId: pl.id, espessura: t });
                  }, true),
              };
            }),
          ),
        ),
      );
    });

    const atualizar = () => atualizadores.forEach((f) => f());
    atualizar();

    const adicionar = () =>
      ctx.alterar((c) => {
        const ult = nv(c)[nv(c).length - 1];
        const topo = c.dimensoes.altura;
        let altura = ult.altura + 1400;
        if (altura > topo) altura = Math.round((ult.altura + topo) / 2 / 50) * 50;
        const novo = { ...ult, id: novoId(), altura };
        nv(c).push(novo);
        nv(c).sort((a, b) => a.altura - b.altura);
      }, true);

    const distribuir = () =>
      ctx.alterar((c) => {
        const topo = c.dimensoes.altura - 300;
        const nPl = nv(c).length;
        nv(c).forEach((p, i) => (p.altura = Math.round(((i + 1) * topo) / nPl / 50) * 50));
      }, true);

    const sugerir = () =>
      ctx.alterar((c) => {
        for (const p of nv(c)) Object.assign(p, sugerirLongarina(c, p.carga));
      }, true);

    const el = h(
      'div',
      {},
      secaoConjunto,
      secao(
        'Longarinas',
        campoSelect(
          'Aço das longarinas',
          ACOS.map((a) => [a.id, a.nome] as [string, string]),
          cfg.longarinaAcoId,
          (v) => ctx.alterar((c) => (c.longarinaAcoId = v)),
        ),
        h(
          'div',
          { class: 'rc-acoes' },
          h('button', { type: 'button', class: 'rc-btn', onclick: adicionar, disabled: nv(cfg).length >= LIMITES.maxPlanos }, '+ Adicionar nível'),
          h('button', { type: 'button', class: 'rc-btn', onclick: distribuir, title: 'Espaça os níveis igualmente até 300 mm abaixo do topo' }, 'Distribuir alturas'),
          h('button', { type: 'button', class: 'rc-btn', onclick: sugerir, title: 'Escolhe a longarina mais leve que atende a carga de cada nível' }, 'Sugerir longarinas'),
        ),
      ),
      h('p', { class: 'rc-dica-txt' }, 'Clique em um nível para a câmera ir até ele.'),
      lista,
      secao('Comparar longarinas', tituloComparativo, elComparativo),
    );
    return { el, atualizar };
  },
};

const etapaPaletes: Etapa = {
  id: 'paletes',
  titulo: 'Paletes e carga',
  pergunta: 'Qual palete será armazenado e quantos cabem por nível?',
  render(ctx) {
    const { cfg } = ctx;
    const info = h('p', { class: 'rc-nota' });
    const atualizar = () => {
      const { folga } = posicoesPaletes(ctx.cfg);
      const q = quantitativos(ctx.cfg);
      info.textContent = `Folga lateral: ${Math.round(folga)} mm · posições-palete: ${q.posicoesPalete} · carga total: ${(q.cargaTotal / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} t`;
    };
    atualizar();
    const el = h(
      'div',
      {},
      secao(
        'Palete',
        grade(
          campoNumero('Largura (frente)', cfg.palete.largura, LIMITES.paleteLargura, (v) => ctx.alterar((c) => (c.palete.largura = v)), { un: 'mm', passo: 50 }),
          campoNumero('Profundidade', cfg.palete.profundidade, LIMITES.paleteProfundidade, (v) => ctx.alterar((c) => (c.palete.profundidade = v)), { un: 'mm', passo: 50 }),
          campoNumero('Altura com carga', cfg.palete.alturaCarga, LIMITES.alturaCarga, (v) => ctx.alterar((c) => (c.palete.alturaCarga = v)), { un: 'mm', passo: 50 }),
          campoNumero('Paletes por nível', cfg.palete.porNivel, LIMITES.porNivel, (v) => ctx.alterar((c) => (c.palete.porNivel = Math.round(v)))),
        ),
        campoCheck('Armazenar também no piso', cfg.palete.usarPiso, (v) => ctx.alterar((c) => (c.palete.usarPiso = v))),
        campoCheck('Mostrar paletes nas vistas', cfg.palete.mostrar, (v) => ctx.alterar((c) => (c.palete.mostrar = v))),
        info,
      ),
      secao(
        'Aparência no 3D',
        grade(
          campoSelect('Tipo de carga', TIPOS_CARGA.map(([k, t]) => [k, t] as [typeof k, string]), cfg.palete.tipoCarga, (v) => ctx.alterar((c) => (c.palete.tipoCarga = v))),
          campoNumero('Ocupação', cfg.palete.ocupacao, LIMITES.ocupacao, (v) => ctx.alterar((c) => (c.palete.ocupacao = Math.round(v))), { un: '%', passo: 5 }),
        ),
        h('p', { class: 'rc-dica-txt' }, 'Só muda o desenho: o cálculo e os quantitativos consideram todas as posições. Para trocar a carga de um módulo ou nível, clique nele na vista 3D.'),
        cfg.palete.trocas.length > 0 &&
          h(
            'p',
            { class: 'rc-nota' },
            `${cfg.palete.trocas.length} troca(s) de carga feitas nos módulos (essas posições aparecem sempre cheias). `,
            h('button', { type: 'button', class: 'rc-link', onclick: () => ctx.alterar((c) => (c.palete.trocas = []), true) }, 'Desfazer todas'),
          ),
      ),
      secao(
        'Carga',
        campoCheck('A carga ultrapassa o palete', cfg.palete.cargaUltrapassa, (v) => ctx.alterar((c) => (c.palete.cargaUltrapassa = v), true)),
        cfg.palete.cargaUltrapassa &&
          campoTexto('Dimensões da carga', cfg.palete.cargaUltrapassaDescricao, (v) => ctx.alterar((c) => (c.palete.cargaUltrapassaDescricao = v)), 'ex.: 1,10 × 1,30 m'),
      ),
    );
    return { el, atualizar };
  },
};

const PALETAS: { nome: string; coluna: string; longarina: string; travamento: string }[] = [
  { nome: 'Azul e laranja', coluna: '#1f4fa3', longarina: '#f26a1b', travamento: '#8d99ab' },
  { nome: 'Cinza e amarelo', coluna: '#6b7684', longarina: '#f2c21b', travamento: '#9aa4b3' },
  { nome: 'Verde e laranja', coluna: '#1f7a4d', longarina: '#f28a1b', travamento: '#8d99ab' },
  { nome: 'Galvanizado', coluna: '#aab4c2', longarina: '#d9552b', travamento: '#b8c0cc' },
  { nome: 'Grafite e vermelho', coluna: '#2e343e', longarina: '#d62f2f', travamento: '#6b7684' },
];

const etapaCores: Etapa = {
  id: 'cores',
  titulo: 'Cores',
  pergunta: 'Quais serão as cores das colunas e das longarinas?',
  render(ctx) {
    const { cfg } = ctx;
    const el = h(
      'div',
      {},
      secao(
        'Pintura',
        campoCor('Colunas', cfg.cores.coluna, (v) => ctx.alterar((c) => (c.cores.coluna = v))),
        campoCor('Longarinas', cfg.cores.longarina, (v) => ctx.alterar((c) => (c.cores.longarina = v))),
        campoCor('Travamentos', cfg.cores.travamento, (v) => ctx.alterar((c) => (c.cores.travamento = v))),
        campoCor('Carga (visualização)', cfg.cores.carga, (v) => ctx.alterar((c) => (c.cores.carga = v))),
      ),
      secao(
        'Combinações prontas',
        h(
          'div',
          { class: 'rc-paletas' },
          ...PALETAS.map((p) =>
            h(
              'button',
              {
                type: 'button',
                class: 'rc-paleta',
                onclick: () =>
                  ctx.alterar((c) => {
                    c.cores.coluna = p.coluna;
                    c.cores.longarina = p.longarina;
                    c.cores.travamento = p.travamento;
                  }, true),
              },
              h('i', { style: `background:${p.coluna}` }),
              h('i', { style: `background:${p.longarina}` }),
              h('span', {}, p.nome),
            ),
          ),
        ),
      ),
    );
    return { el };
  },
};

const etapaGalpao: Etapa = {
  id: 'galpao',
  titulo: 'Galpão',
  pergunta: 'Em que galpão a estrutura vai ficar?',
  render(ctx) {
    const { cfg } = ctx;
    const info = h('p', { class: 'rc-nota' });
    // conflito: a estrutura (com picking e docas) não cabe nas medidas informadas
    const conflito = h(
      'div',
      { class: 'rc-conflito', hidden: true },
      h('p', {}),
      h(
        'button',
        {
          type: 'button',
          class: 'rc-btn primario',
          title: 'Refaz blocos e módulos para caber nas medidas do galpão; vão, níveis e perfis continuam iguais',
          onclick: () =>
            ctx.alterar((c) => {
              if (!ctx.encaixarNoGalpao(c)) alert('Não cabe nenhum bloco nessas medidas: aumente o galpão ou diminua o picking e a área das docas.');
            }, true),
        },
        'Encaixar a estrutura no galpão',
      ),
    );
    const atualizar = () => {
      const c = ctx.cfg;
      conflito.hidden = true;
      if (!c.cenario.galpao) {
        info.textContent = 'Galpão desligado: a vista 3D mostra só a estrutura.';
        return;
      }
      const cen = cenario(c);
      info.textContent = `Galpão de ${m(cen.medidas.x)} × ${m(cen.medidas.z)} · pé-direito ${m(c.checklist.peDireito)} · ${cen.docas.length} doca(s) · ${cen.pilares.length} pilares`;
      if (cen.ampliado) {
        conflito.hidden = false;
        conflito.querySelector('p')!.textContent =
          `A estrutura, o picking e as docas não cabem em ${m(c.galpao.comprimento)} × ${m(c.galpao.largura)}: o galpão foi desenhado com ${m(cen.medidas.x)} × ${m(cen.medidas.z)}. Prefere ajustar a estrutura ao galpão?`;
      }
    };
    atualizar();
    /** Qualquer ajuste manual deixa de ser "modelo pronto" */
    const mudar = (fn: (c: RackConfig) => void, redesenhar = false) =>
      ctx.alterar((c) => {
        fn(c);
        c.cenario.modelo = 'personalizado';
      }, redesenhar);
    const ce = cfg.cenario;
    const el = h(
      'div',
      {},
      conflito,
      secao(
        'Modelos prontos',
        h(
          'div',
          { class: 'rc-modelos' },
          ...(Object.entries(MODELOS_GALPAO) as [ModeloGalpao, (typeof MODELOS_GALPAO)[ModeloGalpao]][]).map(([id, md]) =>
            h(
              'button',
              { type: 'button', class: `rc-modelo${ce.modelo === id ? ' ativo' : ''}`, onclick: () => ctx.alterar((c) => aplicarModeloGalpao(c, id), true) },
              h('b', {}, md.nome),
              h('span', {}, `${md.comprimento / 1000} × ${md.largura / 1000} m · ${md.docas} docas`),
            ),
          ),
        ),
      ),
      secao(
        'Prédio',
        campoCheck('Mostrar o galpão na vista 3D', ce.galpao, (v) => mudar((c) => (c.cenario.galpao = v), true)),
        grade(
          campoNumero('Comprimento', cfg.galpao.comprimento, LIMITES.galpao, (v) => mudar((c) => (c.galpao.comprimento = Math.round(v))), { un: 'mm', passo: 1000 }),
          campoNumero('Largura', cfg.galpao.largura, LIMITES.galpao, (v) => mudar((c) => (c.galpao.largura = Math.round(v))), { un: 'mm', passo: 1000 }),
          campoNumero('Pé-direito', cfg.checklist.peDireito, LIMITES.peDireito, (v) => mudar((c) => (c.checklist.peDireito = Math.round(v))), { un: 'mm', passo: 500 }),
          campoNumero('Distância entre pilares', ce.vaoPilares, LIMITES.vaoPilares, (v) => mudar((c) => (c.cenario.vaoPilares = Math.round(v))), { un: 'mm', passo: 1000 }),
        ),
        campoSelect(
          'Fileiras ao longo',
          [
            ['auto', 'Automático (onde couber melhor)'],
            ['comprimento', 'do comprimento'],
            ['largura', 'da largura'],
          ],
          cfg.galpao.orientacao,
          (v) => mudar((c) => (c.galpao.orientacao = v)),
        ),
        campoCheck('Mostrar a estrutura do telhado', ce.telhado, (v) => mudar((c) => (c.cenario.telhado = v))),
        info,
        h('p', { class: 'rc-dica-txt' }, 'Medidas e pé-direito são os mesmos do calculador de módulos e do checklist. Distância entre pilares 0 = sem pilares.'),
      ),
      secao(
        'Docas',
        segmentado(
          [
            ['frente', 'Na frente (lado dos corredores)'],
            ['fundo', 'No fundo'],
          ],
          ce.ladoDocas,
          (v) => mudar((c) => (c.cenario.ladoDocas = v), true),
        ),
        grade(
          campoNumero('Quantidade de docas', ce.docas, LIMITES.docas, (v) => mudar((c) => (c.cenario.docas = Math.round(v)))),
          campoNumero('Profundidade da área de docas', ce.areaDocas, LIMITES.areaDocas, (v) => mudar((c) => (c.cenario.areaDocas = Math.round(v))), { un: 'mm', passo: 1000 }),
          campoNumero('Recebimento (resto: expedição)', ce.divisaoDocas, LIMITES.divisaoDocas, (v) => mudar((c) => (c.cenario.divisaoDocas = Math.round(v))), { un: '%', passo: 5 }),
        ),
        ce.folgaFundo + ce.folgaEsquerda + ce.folgaDireita > 0 &&
          h(
            'div',
            { class: 'rc-acoes' },
            h('span', { class: 'rc-dica-txt rc-espaco' }, 'A área da estrutura foi marcada na planta (modo rápido): sobra espaço livre em volta dela.'),
            h('button', { type: 'button', class: 'rc-btn', onclick: () => mudar((c) => Object.assign(c.cenario, { folgaFundo: 0, folgaEsquerda: 0, folgaDireita: 0 }), true) }, 'Ocupar todo o espaço'),
          ),
      ),
      secao(
        'Picking',
        campoCheck('Área de picking ao lado da estrutura', ce.picking, (v) => mudar((c) => (c.cenario.picking = v), true)),
        ce.picking && campoNumero('Largura do picking', ce.larguraPicking, LIMITES.larguraPicking, (v) => mudar((c) => (c.cenario.larguraPicking = Math.round(v))), { un: 'mm', passo: 1000 }),
      ),
      h('p', { class: 'rc-dica-txt' }, 'Na vista 3D, "Planta" mostra o galpão de cima e "Andar" entra no galpão (W A S D no computador, joystick no celular). Afastar a câmera também vira a vista para planta.'),
    );
    return { el, atualizar };
  },
};

const etapaChecklist: Etapa = {
  id: 'checklist',
  titulo: 'Checklist',
  pergunta: 'Informações comerciais que completam o checklist do projeto.',
  render(ctx) {
    const { cfg } = ctx;
    const ck = cfg.checklist;
    const auto = h('p', { class: 'rc-nota' });
    const atualizar = () => {
      const d = dadosChecklist(ctx.cfg).campos;
      auto.textContent = `Preenchido pelo projeto: pallet ${d.palLargura} × ${d.palProfundidade} × ${d.palAltura} m, ${d.palPeso} kg · níveis ${d.niveis} · pé-direito ${d.peDireito} m · corredor ${d.corredor} m`;
    };
    atualizar();
    const el = h(
      'div',
      {},
      secao('Do projeto', auto),
      secao(
        'Planta baixa',
        campoCheck('Há arquivo de planta baixa (preferência DWG)', ck.plantaBaixa, (v) => ctx.alterar((c) => (c.checklist.plantaBaixa = v), true)),
        !ck.plantaBaixa && campoArea('Esboço ou breve descrição', ck.plantaDescricao, (v) => ctx.alterar((c) => (c.checklist.plantaDescricao = v))),
      ),
      secao(
        'Itens',
        campoCheck('Protetor + guard rail', ck.protetorGuardRail, (v) => ctx.alterar((c) => (c.checklist.protetorGuardRail = v))),
        campoCheck('Necessário túnel', ck.tunel, (v) => ctx.alterar((c) => (c.checklist.tunel = v))),
        temTunel(cfg) && h('p', { class: 'rc-dica-txt' }, 'Há módulo túnel no projeto: o checklist sai com túnel marcado como Sim.'),
      ),
      secao(
        'Acabamento',
        segmentado(
          [
            ['pintado', 'Pintado'],
            ['galvanizado', 'Galvanizado'],
          ],
          ck.acabamento,
          (v) => ctx.alterar((c) => (c.checklist.acabamento = v), true),
        ),
      ),
      secao(
        'Fechamento em tela',
        segmentado(
          [
            ['nao', 'Não'],
            ['nylon', 'Tela de nylon'],
            ['metalica', 'Tela metálica'],
          ],
          ck.tela,
          (v) => ctx.alterar((c) => (c.checklist.tela = v), true),
        ),
        ck.tela !== 'nao' && campoNumero('Quantidade total', ck.telaM2, LIMITES.telaM2, (v) => ctx.alterar((c) => (c.checklist.telaM2 = v)), { un: 'm²' }),
        ck.tela !== 'nao' &&
          h(
            'div',
            { class: 'rc-acoes' },
            h('button', { type: 'button', class: 'rc-btn', onclick: () => ctx.alterar((c) => (c.checklist.telaM2 = acessorios(c).telaM2), true) }, `Usar estimativa: ${acessorios(cfg).telaM2} m² (fundo dos blocos das pontas)`),
          ),
      ),
      secao(
        'Textos livres',
        campoArea('Acessórios necessários', ck.acessorios, (v) => ctx.alterar((c) => (c.checklist.acessorios = v))),
        campoArea('Outras informações necessárias', ck.outras, (v) => ctx.alterar((c) => (c.checklist.outras = v))),
      ),
      h('div', { class: 'rc-acoes' }, h('button', { type: 'button', class: 'rc-btn primario', onclick: () => ctx.gerarChecklist() }, 'Gerar checklist (.docx)')),
    );
    return { el, atualizar };
  },
};

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** Orçamento do resumo: preços unitários editáveis e total por item. */
/**
 * Orçamento: preços unitários e o total. `itensDe` dá os itens de outro produto (drive-in, mezanino…);
 * nesse caso só aparecem os preços que esses itens usam.
 */
export function secaoOrcamento(ctx: Ctx, itensDe?: (c: RackConfig) => ItemQuantitativo[]): HTMLElement {
  const corpo = h('tbody', {});
  const total = h('p', { class: 'rc-nota' });
  const desenhar = () => {
    const o = itensDe ? orcamentoDe(ctx.cfg, itensDe(ctx.cfg)) : orcamento(ctx.cfg);
    corpo.replaceChildren(
      ...o.linhas
        .filter((l) => l.total > 0)
        .map((l) => h('tr', {}, h('td', {}, l.item), h('td', { class: 'num' }, `${l.base.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ${l.unidade}`), h('td', { class: 'num' }, brl(l.unitario)), h('td', { class: 'num' }, brl(l.total)))),
    );
    total.textContent = o.total > 0 ? `Total estimado: ${brl(o.total)}` : 'Informe os preços unitários para ver o orçamento. Itens com preço zero ficam de fora.';
    const p = prazoMontagem(ctx.cfg);
    montagem.textContent = `Montagem de referência: ≈ ${p.dias} dia(s) úteis com ${p.equipe} montadores (≈ ${Math.round(p.horas).toLocaleString('pt-BR')} h × pessoa). A equipe se ajusta na proposta.`;
  };
  const montagem = h('p', { class: 'rc-dica-txt' });
  desenhar();
  const precos = h(
    'details',
    { class: 'rc-precos' },
    h('summary', {}, 'Preços unitários (R$)'),
    grade(
      ...ITENS_PRECO.filter(([chave]) => !itensDe || itensDe(ctx.cfg).some((i) => i.chave === chave)).map(([chave, rotulo]) =>
        campoNumero(
          rotulo,
          ctx.cfg.precos[chave],
          [0, 1e7],
          (valor) => {
            ctx.alterar((c) => (c.precos[chave] = valor));
            desenhar();
          },
          { un: 'R$', passo: 0.01 },
        ),
      ),
    ),
  );
  return secao(
    'Orçamento',
    precos,
    h('table', { class: 'rc-tabela' }, h('thead', {}, h('tr', {}, h('th', {}, 'Item'), h('th', { class: 'num' }, 'Base'), h('th', { class: 'num' }, 'Unitário'), h('th', { class: 'num' }, 'Total'))), corpo),
    total,
    montagem,
  );
}

const etapaResumo: Etapa = {
  id: 'resumo',
  titulo: 'Resumo',
  pergunta: 'Confira a verificação, os quantitativos e exporte o projeto.',
  render(ctx) {
    const { cfg } = ctx;
    const v = verificar(cfg);
    const q = quantitativos(cfg);

    const linhaPlano = (i: number) => {
      const p = cfg.planos[i];
      const r = v.planos[i];
      const med = medidor();
      med.definir(r.aproveitamento);
      return h(
        'tr',
        {},
        h('td', {}, `N${i + 1}`),
        h('td', {}, `${p.altura}`),
        h('td', {}, `${p.carga}`),
        h('td', {}, codigoLongarina(p.longarinaId, p.espessura)),
        h('td', {}, med.el),
      );
    };
    const medCol = medidor();
    medCol.definir(v.coluna.aproveitamento);

    const el = h(
      'div',
      {},
      h(
        'div',
        { class: `rc-veredito ${v.ok ? 'ok' : 'erro'}` },
        v.ok ? '✔ Pré-dimensionamento atendido' : '✖ Há itens reprovados no pré-dimensionamento',
      ),
      v.avisos.length
        ? listaAvisos(ctx, v.avisos)
        : null,
      secao(
        'Totais',
        h(
          'div',
          { class: 'rc-totais' },
          h('div', {}, h('b', {}, String(q.modulosTotal)), 'módulos'),
          h('div', {}, h('b', {}, String(q.posicoesPalete)), 'posições-palete'),
          h('div', {}, h('b', {}, (q.cargaTotal / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' t'), 'carga total'),
          h('div', {}, h('b', {}, q.pesoAco.toLocaleString('pt-BR') + ' kg'), 'aço (colunas + longarinas)'),
        ),
      ),
      secao(
        'Planos',
        h(
          'table',
          { class: 'rc-tabela' },
          h('thead', {}, h('tr', {}, h('th', {}, 'Nível'), h('th', {}, 'Altura (mm)'), h('th', {}, 'Carga (kg)'), h('th', {}, 'Longarina'), h('th', {}, 'Aprov.'))),
          h('tbody', {}, ...cfg.planos.map((_, i) => linhaPlano(cfg.planos.length - 1 - i))),
        ),
      ),
      secao(
        'Coluna',
        h('p', { class: 'rc-nota' }, `${codigoColuna(cfg.coluna.perfilId, cfg.coluna.espessura)} · ${cfg.coluna.acoId} — ${kg(Math.round(v.coluna.cargaKg))} de ${kg(v.coluna.capacidadeKg)}`),
        medCol.el,
      ),
      secao(
        'Quantitativos',
        h(
          'table',
          { class: 'rc-tabela' },
          h('thead', {}, h('tr', {}, h('th', {}, 'Item'), h('th', {}, 'Especificação'), h('th', { class: 'num' }, 'Qtd.'))),
          h('tbody', {}, ...q.itens.map((it) => h('tr', {}, h('td', {}, it.item), h('td', {}, it.descricao), h('td', { class: 'num' }, String(it.quantidade))))),
        ),
      ),
      secaoOrcamento(ctx),
      h(
        'div',
        { class: 'rc-acoes' },
        h('button', { type: 'button', class: 'rc-btn', title: 'Escolhe a coluna e as longarinas mais leves do catálogo que atendem as cargas', onclick: () =>
            ctx.alterar((c) => {
              if (!dimensionarAutomatico(c)) alert('Nenhuma opção do catálogo atende todas as cargas. Ficaram as opções mais resistentes; veja os itens reprovados no resumo.');
            }, true) }, 'Dimensionar automaticamente'),
      ),
      secao(
        'Documentos',
        h(
          'div',
          { class: 'rc-acoes' },
          h('button', { type: 'button', class: 'rc-btn primario', onclick: () => ctx.gerarChecklist() }, 'Gerar checklist (.docx)'),
          h('button', { type: 'button', class: 'rc-btn primario', onclick: () => ctx.gerarDimensionamento() }, 'Gerar dimensionamento (.xlsx)'),
          h('button', { type: 'button', class: 'rc-btn', onclick: () => ctx.imprimirRelatorio() }, 'Relatório (imprimir / PDF)'),
        ),
      ),
      h(
        'div',
        { class: 'rc-acoes' },
        h('button', { type: 'button', class: 'rc-btn', onclick: () => ctx.exportar() }, 'Exportar JSON'),
        h('button', { type: 'button', class: 'rc-btn', onclick: () => ctx.importar() }, 'Importar JSON'),
        h('button', { type: 'button', class: 'rc-btn', onclick: () => ctx.reiniciar() }, 'Reiniciar'),
      ),
      h(
        'p',
        { class: 'rc-aviso-legal' },
        `Pré-dimensionamento simplificado. Catálogo de perfis: ${origemCatalogo()}. Não substitui o cálculo conforme NBR 15524 / NBR 14762 nem a validação de um engenheiro responsável.`,
      ),
    );
    return { el };
  },
};

export const ETAPAS: Etapa[] = [etapaLayout, etapaDimensoes, etapaColunas, etapaPlanos, etapaPaletes, etapaCores, etapaGalpao, etapaChecklist, etapaResumo];

/** Medidas digitadas no "Encaixar no espaço" (lembradas enquanto a página está aberta) */
const espacoDisponivel = { largura: 20000, profundidade: 10000 };
/** Resultado do último encaixe (o painel é redesenhado depois dele) */
let ultimoEncaixe = '';

/**
 * "Encaixar no espaço disponível": largura e profundidade (m) e um botão que chama \`aplicar\` (mm) dentro de
 * ctx.alterar. \`aplicar\` devolve o texto do resultado, ou null se nada couber.
 */
export function secaoEncaixe(ctx: Ctx, dica: string, aplicar: (c: RackConfig, largura: number, profundidade: number) => string | null): HTMLElement {
  const res = h('p', { class: 'rc-nota' }, ultimoEncaixe);
  ultimoEncaixe = '';
  const campoM = (rotulo: string, chave: 'largura' | 'profundidade') =>
    campoNumero(rotulo, espacoDisponivel[chave] / 1000, [1, 500], (v) => (espacoDisponivel[chave] = Math.round(v * 1000)), { un: 'm', passo: 0.1 });
  return secao(
    'Encaixar no espaço disponível',
    h('p', { class: 'rc-dica-txt' }, dica),
    grade(campoM('Largura disponível', 'largura'), campoM('Profundidade disponível', 'profundidade')),
    h(
      'div',
      { class: 'rc-acoes' },
      h(
        'button',
        {
          type: 'button',
          class: 'rc-btn primario',
          onclick: () => {
            let texto: string | null = null;
            ultimoEncaixe = '';
            ctx.alterar((c) => (texto = aplicar(c, espacoDisponivel.largura, espacoDisponivel.profundidade)));
            ultimoEncaixe = texto ? `✔ ${texto}` : 'Não cabe nem um módulo nesse espaço: confira as medidas.';
            ctx.alterar(() => {}, true); // redesenha o painel com o resultado
          },
        },
        'Encaixar',
      ),
    ),
    res,
  );
}

/** Etapa (id) onde se corrige um aviso, pelo assunto do texto; null se não houver uma clara. */
export function etapaDoAviso(texto: string, produto: RackConfig['produto']): string | null {
  const t = texto.toLowerCase();
  if (/pré-dimensionamento simplificado|projeto executivo/.test(t)) return null;
  if (produto === 'mezanino') {
    if (/escada|guarda-corpo|portão/.test(t)) return 'paletes';
    if (/viga|pilar|piso|vão|altura livre/.test(t)) return 'colunas';
    return 'layout';
  }
  if (produto === 'driveIn' || produto === 'dinamico' || produto === 'pushBack') {
    if (/trilho|coluna|longarina|contraventamento|vigas de topo/.test(t)) return 'colunas';
    if (/nível|níveis|piso na saída|topo das colunas|pé-direito/.test(t)) return 'planos';
    return 'layout';
  }
  // porta-paletes / autoportante
  if (/autoportante|cobertura|vento/.test(t)) return 'galpao';
  if (/coluna|montante/.test(t)) return 'colunas';
  if (/longarina|nível|níveis|folga vertical|sobrepostos/.test(t)) return 'planos';
  if (/palete|balanço|folga lateral/.test(t)) return 'paletes';
  if (/espaçador|corredor|túnel|bloco|módulo/.test(t)) return 'layout';
  if (/pé-direito/.test(t)) return 'checklist';
  return null;
}

/** Lista de avisos em que cada um leva à etapa que o corrige (quando ela existe no fluxo em uso). */
export function listaAvisos(ctx: Ctx, avisos: { nivel: string; texto: string }[]): HTMLElement {
  return h(
    'ul',
    { class: 'rc-avisos' },
    ...avisos.map((a) => {
      const id = etapaDoAviso(a.texto, ctx.cfg.produto);
      return h(
        'li',
        { class: a.nivel },
        a.texto,
        id ? h('button', { type: 'button', class: 'rc-link rc-aviso-ir', onclick: () => ctx.irParaEtapaId(id) }, ' ir para a etapa →') : null,
      );
    }),
  );
}
