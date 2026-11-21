// Menu flutuante de um módulo: tipo (normal, túnel ou especial) e a carga de cada nível.
// É aberto ao clicar em um módulo na vista 3D, na planta baixa, na vista frontal ou na tira de módulos do painel.

import { geometria, niveisDoModulo, planosBaseDoVao, planosDoVao } from './calculo.ts';
import { enderecamento } from './enderecos.ts';
import {
  ALCANCES_CARGA,
  LIMITES,
  TIPOS_CARGA,
  type AlcanceCarga,
  type CargaPosicao,
  definirTipoModulo,
  especialDe,
  type ModuloEspecial,
  type TipoModulo,
  trocaDaPosicao,
  trocarCarga,
  novoId,
  type Plano,
  type RackConfig,
  ajustarModulo,
  ajusteDe,
  type AjusteModulo,
  PISOS_NIVEL,
  type PisoNivel,
  pisoDaPosicao,
  trocarPiso,
} from './modelo.ts';
import { PERFIS_LONGARINA, perfilLongarina } from './catalogo.ts';
import { resumoTipo, tiposDeModulo } from './tiposModulo.ts';
import { converterParaTipo, modulosDoTipo, type ResultadoTroca } from './trocaTipo.ts';
import { campo, campoCheck, campoNumero, campoTexto, h, segmentado, type Ctx } from './painel.ts';

export interface OpcoesMenuModulo {
  /** Nível clicado ('piso' ou id do nível); null = o primeiro do módulo */
  nivel: string | null;
  /** Avisado quando o nível em edição muda (para destacar no 3D) */
  aoMudarNivel: (nivel: string | null) => void;
  /** Imagens ilustrando cada carga (vazio se não houver 3D) */
  miniaturas: (tipos: CargaPosicao[]) => Map<CargaPosicao, string>;
  /** Passa a editar vários módulos de uma vez (atalhos "bloco inteiro" e "esta posição em todos") */
  selecionar?: (lista: ModuloSelecionado[]) => void;
}

/** Todos os módulos dos blocos citados */
export function modulosDosBlocos(cfg: RackConfig, blocos: number[]): ModuloSelecionado[] {
  return [...new Set(blocos)].flatMap((b) => Array.from({ length: cfg.layout.blocos[b]?.modulos ?? 0 }, (_, mod) => ({ bloco: b, mod })));
}

/** A mesma posição (número do módulo) em todos os blocos que a têm */
export function mesmasPosicoes(cfg: RackConfig, mods: number[]): ModuloSelecionado[] {
  return [...new Set(mods)].flatMap((mod) => cfg.layout.blocos.flatMap((b, bloco) => (mod < b.modulos ? [{ bloco, mod }] : [])));
}

/**
 * "Virar o tipo": escolhe outro código (ex.: A03) e os módulos passam a ser dele (tipo, vão, altura,
 * acessórios e pisos copiados de um módulo A03). Mostra o código atual e avisa quando o bloco tem outros
 * níveis e o resultado fica parecido, mas não igual.
 */
function secaoVirarTipo(ctx: Ctx, mods: ModuloSelecionado[], redesenhar: () => void, titulo = 'Virar outro tipo'): HTMLElement | null {
  const cfg = ctx.cfg;
  const tipos = tiposDeModulo(cfg);
  const atuais = [...new Set(mods.map((m) => tipos.codigoDe(m.bloco, m.mod)))].filter(Boolean);
  const outros = tipos.tipos.filter((t) => !(atuais.length === 1 && atuais[0] === t.codigo));
  if (!outros.length) return null;
  const sel = h(
    'select',
    { 'aria-label': 'Tipo para o qual os módulos vão virar' },
    h('option', { value: '' }, 'escolha o tipo…'),
    ...outros.map((t) => h('option', { value: t.codigo }, `${t.codigo} — ${resumoTipo(t)} (${t.quantidade} un.)`)),
  );
  const btn = h('button', { type: 'button', class: 'rc-btn primario', disabled: true }, mods.length > 1 ? `Trocar ${mods.length}` : 'Trocar');
  sel.addEventListener('change', () => (btn.disabled = !sel.value));
  btn.addEventListener('click', () => {
    const codigo = sel.value;
    if (!codigo) return;
    let r: ResultadoTroca = { mudados: 0, iguais: 0, diferentes: [] };
    ctx.alterar((c) => (r = converterParaTipo(c, mods, codigo)), true);
    const partes = [`${plural(r.mudados, 'módulo virou', 'módulos viraram')} ${codigo}`];
    if (r.iguais) partes.push(`${plural(r.iguais, 'já era', 'já eram')}`);
    if (r.diferentes.length) partes.push(`${plural(r.diferentes.length, 'ficou parecido', 'ficaram parecidos')}: o bloco tem outros níveis`);
    ctx.avisar?.(`${partes.join(' · ')}. Os códigos podem ser renumerados (o tipo mais comum fica com 01). Desfazer (Ctrl+Z).`);
    redesenhar();
  });
  return h(
    'section',
    { class: 'rc-virar-tipo' },
    h('h4', {}, titulo, ' ', ...atuais.slice(0, 6).map((c) => h('span', { class: 'rc-cod-mod' }, c)), atuais.length ? ' → ?' : ''),
    h('div', { class: 'rc-virar-linha' }, sel, btn),
  );
}

export interface AcoesMenuTipo {
  fechar: () => void;
  /** Mostra só este tipo na vista frontal / lateral */
  ver: (codigo: string) => void;
  /** Seleciona os módulos (abre o menu de vários) */
  selecionar: (lista: ModuloSelecionado[]) => void;
  /** Destacar, mostrar só eles e levar a câmera até eles na vista 3D (sem 3D: não aparece) */
  foco?: {
    estado: () => { codigos: string[]; isolar: boolean } | null;
    definir: (codigos: string[] | null, isolar: boolean) => void;
    /** Câmera até os módulos (todos ou o de número `indice`); devolve quantos há */
    ir: (codigos: string[], indice: number | null) => number;
  };
}

/** Passo do "ir um por um" lembrado entre aberturas do menu, por tipo */
const passoTipo = new Map<string, number>();

function secaoTipo3d(codigo: string, foco: NonNullable<AcoesMenuTipo['foco']>, redesenhar: () => void, total: number): HTMLElement {
  const e = foco.estado();
  const ativo = !!e && e.codigos.includes(codigo);
  const isolado = ativo && e!.isolar;
  const i = passoTipo.get(codigo) ?? -1;
  const ir = (n: number | null) => {
    if (!ativo) foco.definir([codigo], false);
    if (n !== null) passoTipo.set(codigo, n);
    foco.ir([codigo], n);
    redesenhar();
  };
  return h(
    'section',
    { class: 'rc-tipo-3d' },
    h('h4', {}, 'No 3D'),
    h(
      'div',
      { class: 'rc-tipo-3d-botoes' },
      h('button', { type: 'button', class: `rc-btn${ativo && !isolado ? ' primario' : ''}`, 'aria-pressed': String(ativo && !isolado), onclick: () => (foco.definir(ativo && !isolado ? null : [codigo], false), redesenhar()) }, '✨ Destacar'),
      h('button', { type: 'button', class: `rc-btn${isolado ? ' primario' : ''}`, 'aria-pressed': String(isolado), onclick: () => (foco.definir(isolado ? null : [codigo], !isolado), redesenhar()), title: 'Esconde o resto da estrutura, as cargas e os acessórios dos outros módulos' }, '👁 Só eles'),
      h('button', { type: 'button', class: 'rc-btn', onclick: () => ir(null), title: 'Câmera até todos os módulos deste tipo' }, '🎯 Levar até eles'),
    ),
    total > 1
      ? h(
          'div',
          { class: 'rc-tipo-3d-passo' },
          h('span', {}, 'Um por um:'),
          h('button', { type: 'button', class: 'rc-icone neutro', 'aria-label': 'Módulo anterior deste tipo', onclick: () => ir(i <= 0 ? total - 1 : i - 1) }, '◀'),
          h('span', { class: 'rc-tipo-3d-n' }, i >= 0 ? `${(i % total) + 1} / ${total}` : `— / ${total}`),
          h('button', { type: 'button', class: 'rc-icone neutro', 'aria-label': 'Próximo módulo deste tipo', onclick: () => ir(i < 0 ? 0 : (i + 1) % total) }, '▶'),
        )
      : null,
  );
}

/** Menu de um tipo de módulo (clicado nos desenhos dos tipos lado a lado) */
export function criarMenuTipo(ctx: Ctx, codigo: string, acoes: AcoesMenuTipo): HTMLElement {
  const el = h('div', { class: 'rc-menu-mod rc-menu-tipo', role: 'dialog', 'aria-label': `Tipo ${codigo}` });
  const desenhar = (): void => {
    const t = tiposDeModulo(ctx.cfg).tipos.find((x) => x.codigo === codigo);
    const mods = modulosDoTipo(ctx.cfg, codigo);
    if (!t || !mods.length) {
      acoes.fechar();
      return;
    }
    el.replaceChildren(
      h('header', {}, h('strong', {}, 'Tipo de módulo'), h('span', { class: 'rc-cod-mod' }, codigo), h('span', { class: 'rc-espaco' }), h('button', { type: 'button', class: 'rc-icone neutro', 'aria-label': 'Fechar', onclick: acoes.fechar }, '✕')),
      h('p', { class: 'rc-dica-txt' }, `${resumoTipo(t)}. ${plural(mods.length, 'módulo', 'módulos')} na planta (${t.quantidade} contando as duas costas dos blocos duplos), no(s) bloco(s) ${t.blocos.map((b) => b + 1).join(', ')}.`),
      h(
        'div',
        { class: 'rc-tipo-acoes' },
        h('button', { type: 'button', class: 'rc-btn', onclick: () => acoes.ver(codigo) }, `📐 Ver só o ${codigo} nas vistas frontal e lateral`),
        h('button', { type: 'button', class: 'rc-btn', onclick: () => acoes.selecionar(mods), title: 'Marca todos os módulos deste tipo; o menu de vários muda tipo, vão, níveis e acessórios de todos' }, `☐ Selecionar ${mods.length === 1 ? 'o módulo' : `os ${mods.length} módulos`} ${codigo} (editar juntos)`),
      ),
      ...(acoes.foco ? [secaoTipo3d(codigo, acoes.foco, desenhar, mods.length)] : []),
      secaoVirarTipo(ctx, mods, () => acoes.fechar(), 'Trocar todos para outro tipo:') ?? h('p', { class: 'rc-dica-txt' }, 'Só existe este tipo no projeto.'),
    );
  };
  desenhar();
  return el;
}

/** Para onde espalhar a partir de um ou mais módulos */
export type DestinoEspalhar = 'bloco' | 'posicao' | 'tipo' | 'blocos';

const mesmoModulo = (a: ModuloSelecionado, b: ModuloSelecionado) => a.bloco === b.bloco && a.mod === b.mod;

/** Módulos que um destino atinge, sem repetir e sem os da base. `blocos` vale para o destino 'blocos'. */
export function alvosEspalhar(cfg: RackConfig, base: ModuloSelecionado[], destino: DestinoEspalhar, blocos: number[] = []): ModuloSelecionado[] {
  let r: ModuloSelecionado[];
  if (destino === 'bloco') r = modulosDosBlocos(cfg, base.map((x) => x.bloco));
  else if (destino === 'posicao') r = mesmasPosicoes(cfg, base.map((x) => x.mod));
  else if (destino === 'tipo') {
    const t = tiposDeModulo(cfg);
    const codigos = new Set(base.map((x) => t.codigoDe(x.bloco, x.mod)));
    r = modulosDosBlocos(cfg, cfg.layout.blocos.map((_, i) => i)).filter((x) => codigos.has(t.codigoDe(x.bloco, x.mod)));
  } else r = [...new Set(blocos)].flatMap((b) => base.flatMap((x) => (x.mod < (cfg.layout.blocos[b]?.modulos ?? 0) ? [{ bloco: b, mod: x.mod }] : [])));
  const out: ModuloSelecionado[] = [];
  for (const x of r) if (!base.some((y) => mesmoModulo(x, y)) && !out.some((y) => mesmoModulo(x, y))) out.push(x);
  return out;
}

/** Tipo do módulo como texto comparável (normal, túnel ou especial com vão, vão livre e níveis) */
const assinaturaTipo = (cfg: RackConfig, m: ModuloSelecionado): string => {
  const e = especialDe(cfg.layout.blocos[m.bloco], m.mod);
  return e ? JSON.stringify([e.tipo, e.tipo === 'especial' ? [e.vao, e.semCarga, e.conjuntoId] : null]) : 'normal';
};

/** Copia o tipo do módulo de origem (normal, túnel ou especial, com vão, níveis e motivo) para os alvos; devolve quantos mudaram */
export function copiarTipoPara(cfg: RackConfig, origem: ModuloSelecionado, alvos: ModuloSelecionado[]): number {
  const o = especialDe(cfg.layout.blocos[origem.bloco], origem.mod);
  const ref = assinaturaTipo(cfg, origem);
  let n = 0;
  for (const a of alvos) {
    const b = cfg.layout.blocos[a.bloco];
    if (!b || a.mod >= b.modulos || assinaturaTipo(cfg, a) === ref) continue;
    b.especiais = b.especiais.filter((e) => e.indice !== a.mod);
    if (o) b.especiais = [...b.especiais, { ...o, indice: a.mod }].sort((p, q) => p.indice - q.indice);
    n++;
  }
  return n;
}

/** Modo lembrado entre aberturas: aplicar o tipo nos outros ou só selecioná-los para editar junto */
let modoEspalhar: 'copiar' | 'selecionar' = 'copiar';
/** Escolha de blocos aberta e blocos marcados */
let escolhendoBlocos = false;
let blocosEscolhidos = new Set<number>();

const NOME_TIPO: Record<TipoModulo, string> = { normal: 'Normal', tunel: 'Túnel', especial: 'Especial' };
const plural = (n: number, um: string, varios: string) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;

/**
 * "Espalhar para outros módulos": cartões com o bloco inteiro, a mesma posição em todos os blocos (o
 * corredor de um túnel, por exemplo), o mesmo tipo no projeto e blocos escolhidos, cada um dizendo quantos
 * módulos atinge. Num módulo só dá para aplicar o tipo dele direto nos outros ou selecioná-los para editar
 * junto; com vários selecionados, amplia a seleção.
 */
function secaoEspalhar(ctx: Ctx, base: ModuloSelecionado[], redesenhar: () => void, selecionar?: (lista: ModuloSelecionado[]) => void): HTMLElement | null {
  const cfg = ctx.cfg;
  const sozinho = base.length === 1;
  if (!sozinho && !selecionar) return null;
  const modo: 'copiar' | 'selecionar' = !sozinho ? 'selecionar' : !selecionar ? 'copiar' : modoEspalhar;
  const origem = base[0];
  const e = sozinho ? especialDe(cfg.layout.blocos[origem.bloco], origem.mod) : undefined;
  const nomeTipo = sozinho ? (e?.tipo === 'especial' ? `Especial (vão ${e.vao.toLocaleString('pt-BR')} mm${e.semCarga ? ', livre' : ''})` : NOME_TIPO[e?.tipo ?? 'normal']) : '';
  const nBlocos = cfg.layout.blocos.length;
  // o bloco de origem não se escolhe (já está nele)
  for (const b of [...blocosEscolhidos]) if (b >= nBlocos || base.some((x) => x.bloco === b)) blocosEscolhidos.delete(b);

  /** Alvos que de fato mudam: no modo copiar, os que ainda não têm esse tipo */
  const efetivos = (alvos: ModuloSelecionado[]) => (modo === 'copiar' ? alvos.filter((a) => assinaturaTipo(cfg, a) !== assinaturaTipo(cfg, origem)) : alvos);
  const agir = (alvos: ModuloSelecionado[]) => {
    if (modo === 'selecionar') {
      selecionar?.([...base, ...alvos]);
      return;
    }
    let n = 0;
    ctx.alterar((c) => (n = copiarTipoPara(c, origem, alvos)), true);
    blocosEscolhidos = new Set();
    ctx.avisar?.(`${nomeTipo} aplicado em ${plural(n, 'módulo', 'módulos')}. Desfazer (Ctrl+Z).`);
    redesenhar();
  };
  const sub = (alvos: ModuloSelecionado[], onde: string) => {
    const n = efetivos(alvos).length;
    if (n) return `${onde} · ${modo === 'copiar' ? '' : '+'}${plural(n, 'módulo', 'módulos')}`;
    return alvos.length ? `${onde} · já ${alvos.length === 1 ? 'está' : 'estão'} assim` : `${onde} · nenhum outro`;
  };
  const opcao = (ico: string, titulo: string, alvos: ModuloSelecionado[], onde: string, dica: string) =>
    h(
      'button',
      { type: 'button', class: 'rc-espalhar-op', disabled: !efetivos(alvos).length, title: dica, onclick: () => agir(efetivos(alvos)) },
      h('i', { 'aria-hidden': 'true' }, ico),
      h('span', {}, h('b', {}, titulo), h('small', {}, sub(alvos, onde))),
    );

  const posicoes = [...new Set(base.map((x) => x.mod + 1))].join(', ');
  const codigos = tiposDeModulo(cfg);
  const cods = [...new Set(base.map((x) => codigos.codigoDe(x.bloco, x.mod)))].filter(Boolean).join(', ');
  const alvosEscolhidos = alvosEspalhar(cfg, base, 'blocos', [...blocosEscolhidos]);

  const escolha = escolhendoBlocos && nBlocos > 1
    ? h(
        'div',
        { class: 'rc-espalhar-blocos' },
        h('span', { class: 'rc-rotulo' }, `Módulo ${posicoes} nos blocos:`),
        h(
          'div',
          { class: 'rc-espalhar-chips' },
          ...cfg.layout.blocos.map((b, i) => {
            const proprio = base.some((x) => x.bloco === i);
            const marcado = proprio || blocosEscolhidos.has(i);
            return h(
              'button',
              {
                type: 'button',
                class: `rc-chip-bloco${marcado ? ' ativo' : ''}`,
                'aria-pressed': marcado ? 'true' : 'false',
                disabled: proprio || base.every((x) => x.mod >= b.modulos),
                title: proprio ? 'Bloco de origem' : base.every((x) => x.mod >= b.modulos) ? 'Este bloco não tem essa posição' : `Bloco ${i + 1} (${b.modulos} módulos)`,
                onclick: () => {
                  if (blocosEscolhidos.has(i)) blocosEscolhidos.delete(i);
                  else blocosEscolhidos.add(i);
                  redesenhar();
                },
              },
              `B${i + 1}`,
            );
          }),
        ),
        h(
          'div',
          { class: 'rc-acoes' },
          h('button', { type: 'button', class: 'rc-link', onclick: () => ((blocosEscolhidos = new Set(cfg.layout.blocos.map((_, i) => i))), redesenhar()) }, 'todos'),
          h('button', { type: 'button', class: 'rc-link', onclick: () => ((blocosEscolhidos = new Set()), redesenhar()) }, 'nenhum'),
          h('span', { class: 'rc-espaco' }),
          h(
            'button',
            { type: 'button', class: 'rc-btn primario', disabled: !efetivos(alvosEscolhidos).length, onclick: () => agir(efetivos(alvosEscolhidos)) },
            efetivos(alvosEscolhidos).length ? `${modo === 'copiar' ? 'Aplicar' : 'Selecionar'} em ${plural(efetivos(alvosEscolhidos).length, 'módulo', 'módulos')}` : 'Marque os blocos',
          ),
        ),
      )
    : null;

  return h(
    'section',
    { class: 'rc-espalhar' },
    h('h4', {}, sozinho ? 'Espalhar para outros módulos' : 'Ampliar a seleção'),
    sozinho &&
      selecionar &&
      segmentado<'copiar' | 'selecionar'>(
        [
          ['copiar', `Aplicar "${NOME_TIPO[e?.tipo ?? 'normal']}" neles`],
          ['selecionar', 'Selecionar para editar junto'],
        ],
        modo,
        (v) => {
          modoEspalhar = v;
          redesenhar();
        },
      ),
    h(
      'div',
      { class: 'rc-espalhar-ops' },
      nBlocos > 1 && opcao('⇕', 'Esta posição em todos os blocos', alvosEspalhar(cfg, base, 'posicao'), `módulo ${posicoes} de cada bloco`, 'O módulo desta posição em todos os blocos: uma "coluna" da planta, como o corredor de passagem de um túnel'),
      opcao('▦', 'O bloco inteiro', alvosEspalhar(cfg, base, 'bloco'), `bloco ${[...new Set(base.map((x) => x.bloco + 1))].join(', ')}`, 'Todos os módulos do bloco'),
      modo === 'selecionar' && cods && opcao('◈', `Mesmo tipo (${cods})`, alvosEspalhar(cfg, base, 'tipo'), 'no projeto todo', 'Todos os módulos com o mesmo código da aba Módulos'),
      nBlocos > 1 &&
        h(
          'button',
          { type: 'button', class: `rc-espalhar-op${escolhendoBlocos ? ' ativo' : ''}`, 'aria-expanded': escolhendoBlocos ? 'true' : 'false', onclick: () => ((escolhendoBlocos = !escolhendoBlocos), redesenhar()) },
          h('i', { 'aria-hidden': 'true' }, '☑'),
          h('span', {}, h('b', {}, 'Escolher os blocos…'), h('small', {}, blocosEscolhidos.size ? `${plural(blocosEscolhidos.size, 'bloco marcado', 'blocos marcados')}` : 'só alguns blocos')),
        ),
    ),
    escolha,
    h('p', { class: 'rc-dica-txt' }, modo === 'copiar' ? `Leva o tipo deste módulo (${nomeTipo}) aos outros. Acessórios e cargas não mudam.` : 'Junta os módulos na seleção: o que mudar depois vale para todos.'),
  );
}

/**
 * Opções do túnel: altura livre (direto ou "até abaixo do nível X"), o que fica e o que sai, e a proteção
 * recomendada (protetor nas colunas e bandeja no primeiro nível por cima da passagem).
 */
function secaoTunel(ctx: Ctx, mods: ModuloSelecionado[], redesenhar: () => void): HTMLElement | null {
  const cfg = ctx.cfg;
  const g = geometria(cfg);
  const vao = (m: ModuloSelecionado) => g.fileiras.find((f) => f.bloco === m.bloco)?.vaos.find((x) => x.indice === m.mod);
  const v = vao(mods[0]);
  if (!v) return null;
  const todos = planosBaseDoVao(cfg, v).filter((p) => p.altura <= v.altura);
  const ficam = planosDoVao(cfg, v);
  const saem = todos.filter((p) => !ficam.includes(p));
  const hLong = (p: Plano) => perfilLongarina(p.longarinaId).h;
  const livreReal = ficam.length ? ficam[0].altura - hLong(ficam[0]) : v.altura;
  const [min, max] = LIMITES.alturaTunel;
  const nivelAtual = todos.findIndex((p) => p.altura - hLong(p) === cfg.layout.alturaTunel);

  const selNivel = h(
    'select',
    { 'aria-label': 'Abrir o túnel até abaixo do nível' },
    ...(nivelAtual < 0 ? [h('option', { value: '', selected: true }, `Altura livre digitada (${cfg.layout.alturaTunel.toLocaleString('pt-BR')} mm)`)] : []),
    ...todos.map((p, i) => {
      const livre = p.altura - hLong(p);
      return h('option', { value: String(livre), selected: i === nivelAtual, disabled: livre < min || livre > max }, `Abaixo do nível ${i + 1} · livre ${livre.toLocaleString('pt-BR')} mm${livre < min ? ' (baixo demais)' : ''}`);
    }),
  );
  selNivel.addEventListener('change', () => {
    if (!selNivel.value) return;
    ctx.alterar((c) => (c.layout.alturaTunel = Number(selNivel.value)), true);
    redesenhar();
  });

  const protegido = mods.every((m) => {
    const b = cfg.layout.blocos[m.bloco];
    const vv = vao(m);
    const p1 = vv ? planosDoVao(cfg, vv)[0] : undefined;
    return ajusteDe(cfg, b.id, m.mod)?.protetor === true && (!p1 || pisoDaPosicao(cfg, b.id, m.mod, p1.id) !== null);
  });
  const proteger = () => {
    ctx.alterar((c) => {
      const gg = geometria(c);
      for (const m of mods) {
        const b = c.layout.blocos[m.bloco];
        if (!b || m.mod >= b.modulos) continue;
        ajustarModulo(c, b.id, m.mod, (a) => (a.protetor = true));
        const vv = gg.fileiras.find((f) => f.bloco === m.bloco)?.vaos.find((x) => x.indice === m.mod);
        const p1 = vv ? planosDoVao(c, vv)[0] : undefined;
        if (p1 && pisoDaPosicao(c, b.id, m.mod, p1.id) === null) trocarPiso(c, 'posicao', b.id, m.mod, p1.id, 'aramado');
      }
    }, true);
    ctx.avisar?.(`Proteção aplicada em ${plural(mods.length, 'túnel', 'túneis')}. Desfazer (Ctrl+Z).`);
    redesenhar();
  };

  return h(
    'section',
    { class: 'rc-menu-tunel' },
    h('p', { class: 'rc-dica-txt' }, 'Passagem por baixo (pessoas, paleteira ou empilhadeira): saem os níveis abaixo da altura livre e os paletes do piso. A altura vale para todos os túneis do projeto.'),
    h('label', { class: 'rc-campo' }, h('span', { class: 'rc-rotulo' }, 'Abrir até'), h('span', { class: 'rc-controle' }, selNivel)),
    campoNumero(
      'ou altura livre',
      cfg.layout.alturaTunel,
      LIMITES.alturaTunel,
      (n, final) => {
        ctx.alterar((c) => (c.layout.alturaTunel = n), final);
        if (final) redesenhar();
      },
      { un: 'mm', passo: 50 },
    ),
    h(
      'ul',
      { class: 'rc-tunel-resumo' },
      h('li', {}, ficam.length ? `Ficam ${plural(ficam.length, 'nível', 'níveis')} por cima (o primeiro a ${ficam[0].altura.toLocaleString('pt-BR')} mm).` : 'Nenhum nível fica por cima: o túnel fica só com as colunas.'),
      h('li', {}, `Passagem livre real: ${livreReal.toLocaleString('pt-BR')} mm${ficam.length ? ' (até a parte de baixo da longarina)' : ''}.`),
      h('li', {}, `Saem ${plural(saem.length, 'nível', 'níveis')}${cfg.palete.usarPiso ? ' e o piso' : ''} em cada túnel.`),
    ),
    !ficam.length && h('p', { class: 'rc-aviso-txt' }, 'Sem longarinas, as colunas do túnel ficam soltas na altura toda: baixe a altura livre ou ligue as colunas por cima.'),
    h(
      'div',
      { class: 'rc-acoes' },
      h(
        'button',
        { type: 'button', class: 'rc-btn', disabled: protegido, onclick: proteger, title: 'Protetor nas colunas do túnel e bandeja aramada no primeiro nível por cima da passagem (segura carga que escorregar)' },
        protegido ? '🛡 Proteção aplicada' : '🛡 Aplicar proteção recomendada',
      ),
    ),
  );
}

/** Opções de carga do menu, na ordem dos cartões */
const OPCOES_CARGA: [CargaPosicao, string][] = [...TIPOS_CARGA.map(([k, t]) => [k, t.replace(' (simples)', '').replace(' (varia por posição)', '')] as [CargaPosicao, string]), ['vazio', 'Vazio (sem palete)']];
const NOME_CARGA = new Map<CargaPosicao, string>(OPCOES_CARGA);

/** O alcance escolhido fica guardado entre uma abertura e outra do menu */
let alcanceEscolhido: AlcanceCarga = 'posicao';

const ORIGEM_TROCA = (mod: number | null, nivel: string | null): string =>
  mod !== null && nivel !== null ? 'trocada só neste nível' : mod !== null ? 'trocada no módulo inteiro' : nivel !== null ? 'trocada neste nível do bloco' : 'trocada no bloco inteiro';

export function criarMenuModulo(ctx: Ctx, blocoIdx: number, mod: number, fechar: () => void, opcoes: OpcoesMenuModulo): HTMLElement {
  const el = h('div', { class: 'rc-menu-mod', role: 'dialog', 'aria-label': 'Módulo' });
  let nivelAtual = opcoes.nivel;

  /** Seção de carga: nível, onde aplicar e os cartões ilustrados. */
  const secaoCarga = (): HTMLElement => {
    const cfg = ctx.cfg;
    const bloco = cfg.layout.blocos[blocoIdx];
    const niveis = niveisDoModulo(cfg, blocoIdx, mod);
    const sec = h('section', { class: 'rc-menu-carga' }, h('h4', {}, 'Carga'));
    if (!niveis.length) {
      sec.append(h('p', { class: 'rc-dica-txt' }, 'Este módulo não tem carga (vão livre).'));
      return sec;
    }
    if (!niveis.some((n) => n.id === nivelAtual)) {
      nivelAtual = niveis[0].id;
      opcoes.aoMudarNivel(nivelAtual);
    }
    const nivel = nivelAtual!;
    const selNivel = h('select', {});
    for (const n of [...niveis].reverse()) selNivel.append(h('option', { value: n.id, selected: n.id === nivel }, n.altura ? `${n.nome} · ${n.altura.toLocaleString('pt-BR')} mm` : n.nome));
    selNivel.addEventListener('change', () => {
      nivelAtual = selNivel.value;
      opcoes.aoMudarNivel(nivelAtual);
      desenhar();
    });
    const selAlcance = h('select', {});
    for (const [k, t] of ALCANCES_CARGA) selAlcance.append(h('option', { value: k, selected: k === alcanceEscolhido }, t));
    selAlcance.addEventListener('change', () => {
      alcanceEscolhido = selAlcance.value as AlcanceCarga;
    });

    const trocaAtual = trocaDaPosicao(cfg, bloco.id, mod, nivel);
    const atual = trocaAtual?.tipo ?? cfg.palete.tipoCarga;
    const imagens = opcoes.miniaturas(OPCOES_CARGA.map(([k]) => k));
    const cartoes = h(
      'div',
      { class: 'rc-cargas', role: 'listbox', 'aria-label': 'Tipo de carga' },
      ...OPCOES_CARGA.map(([tipo, nome]) => {
        const img = imagens.get(tipo);
        return h(
          'button',
          {
            type: 'button',
            role: 'option',
            class: `rc-carga${tipo === atual ? ' ativo' : ''}`,
            'aria-selected': tipo === atual ? 'true' : 'false',
            title: `${nome}: aplicar em "${ALCANCES_CARGA.find(([k]) => k === alcanceEscolhido)?.[1].toLowerCase()}"`,
            onclick: () => {
              ctx.alterar((c) => trocarCarga(c, alcanceEscolhido, bloco.id, mod, nivel, tipo));
              desenhar();
            },
          },
          img ? h('img', { src: img, alt: '' }) : h('i', { class: 'rc-carga-sem-img' }),
          h('span', {}, nome),
        );
      }),
    );
    const origem = trocaAtual ? ORIGEM_TROCA(trocaAtual.mod, trocaAtual.nivel) : 'padrão do projeto';
    sec.append(
      campo('Nível', selNivel),
      campo('Aplicar em', selAlcance),
      cartoes,
      h(
        'p',
        { class: 'rc-dica-txt' },
        `Este nível: ${NOME_CARGA.get(atual) ?? atual} (${origem}).`,
        trocaAtual &&
          h(
            'button',
            {
              type: 'button',
              class: 'rc-link',
              onclick: () => {
                ctx.alterar((c) => (c.palete.trocas = c.palete.trocas.filter((t) => !(t.blocoId === trocaAtual.blocoId && t.mod === trocaAtual.mod && t.nivel === trocaAtual.nivel))));
                desenhar();
              },
            },
            ' Desfazer esta troca',
          ),
      ),
    );
    if (bloco.tipo === 'dupla') sec.append(h('p', { class: 'rc-dica-txt' }, 'Em bloco duplo vale para as duas fileiras do módulo.'));
    return sec;
  };

  const desenhar = (): void => {
    const bloco = ctx.cfg.layout.blocos[blocoIdx];
    if (!bloco || mod >= bloco.modulos) {
      fechar();
      return;
    }
    const e = especialDe(bloco, mod);
    const tipo: TipoModulo = e?.tipo ?? 'normal';
    const mudar = (fn: (x: ModuloEspecial) => void) =>
      ctx.alterar((c) => {
        const x = especialDe(c.layout.blocos[blocoIdx], mod);
        if (x) fn(x);
      });

    const filhos = [
      h(
        'header',
        {},
        h('strong', {}, `Bloco ${blocoIdx + 1} · Módulo ${mod + 1}`),
        h('span', { class: 'rc-cod-mod', title: 'Tipo do módulo (veja a aba Módulos)' }, tiposDeModulo(ctx.cfg).codigoDe(blocoIdx, mod)),
        h('span', { class: 'rc-espaco' }),
        h('button', { type: 'button', class: 'rc-icone neutro', 'aria-label': 'Fechar', onclick: fechar }, '✕'),
      ),
      segmentado<TipoModulo>(
        [
          ['normal', 'Normal'],
          ['tunel', 'Túnel'],
          ['especial', 'Especial'],
        ],
        tipo,
        (v) => {
          ctx.alterar((c) => definirTipoModulo(c, c.layout.blocos[blocoIdx], mod, v), true);
          desenhar();
        },
      ),
      tipo === 'tunel' && secaoTunel(ctx, [{ bloco: blocoIdx, mod }], desenhar),
      tipo === 'especial' && e && campoNumero('Largura do vão', e.vao, LIMITES.vaoEspecial, (v) => mudar((x) => (x.vao = v)), { un: 'mm', passo: 50 }),
      tipo === 'especial' && e && campoCheck('Vão livre (sem longarinas nem paletes)', e.semCarga, (v) => mudar((x) => (x.semCarga = v))),
      tipo === 'especial' && e && !e.semCarga && secaoNiveisProprios(e),
      tipo !== 'normal' && e && campoTexto('Motivo', e.obs, (v) => mudar((x) => (x.obs = v)), 'ex.: pilar do cliente, hidrante'),
      secaoVirarTipo(ctx, [{ bloco: blocoIdx, mod }], desenhar),
      secaoEspalhar(ctx, [{ bloco: blocoIdx, mod }], desenhar, opcoes.selecionar),
      enderecoDoModulo(),
      secaoAjustes(ctx, [{ bloco: blocoIdx, mod }], desenhar),
      bloco.tipo === 'dupla' && tipo !== 'normal' && h('p', { class: 'rc-dica-txt' }, 'Em bloco duplo vale para as duas fileiras.'),
      ctx.cfg.palete.mostrar && secaoCarga(),
    ];
    el.replaceChildren(...filhos.filter((x): x is HTMLElement => x instanceof HTMLElement));
  };

  /** Níveis próprios do módulo especial: altura, carga e longarina só dele (um conjunto de níveis exclusivo). */
  function secaoNiveisProprios(e: ModuloEspecial): HTMLElement {
    const cfg = ctx.cfg;
    const sec = h('section', { class: 'rc-menu-niveis' }, h('h4', {}, 'Níveis deste módulo'));
    const conj = e.conjuntoId ? cfg.conjuntos.find((k) => k.id === e.conjuntoId) : undefined;
    const doBloco = () => {
      const b = cfg.layout.blocos[blocoIdx];
      return (b.conjuntoId && cfg.conjuntos.find((k) => k.id === b.conjuntoId)?.planos) || cfg.planos;
    };
    const mudarEsp = (fn: (x: ModuloEspecial, c: RackConfig) => void, rotulo = true) => {
      ctx.alterar((c) => {
        const x = especialDe(c.layout.blocos[blocoIdx], mod);
        if (x) fn(x, c);
      }, rotulo);
      desenhar();
    };
    if (!conj) {
      const opcoes = cfg.conjuntos.filter((k) => !k.nome.startsWith('Módulo ') || k.id === e.conjuntoId);
      sec.append(
        h('p', { class: 'rc-dica-txt' }, 'Usa os níveis do bloco. Crie níveis só para este módulo para mudar alturas, cargas e longarinas dele sem mexer nos outros.'),
        h(
          'div',
          { class: 'rc-acoes' },
          h(
            'button',
            {
              type: 'button',
              class: 'rc-btn primario',
              disabled: cfg.conjuntos.length >= LIMITES.maxConjuntos,
              onclick: () =>
                mudarEsp((x, c) => {
                  const id = novoId();
                  const b = c.layout.blocos[blocoIdx];
                  const base = (b.conjuntoId && c.conjuntos.find((k) => k.id === b.conjuntoId)?.planos) || c.planos;
                  c.conjuntos.push({ id, nome: `Módulo B${blocoIdx + 1}·M${mod + 1}`, planos: base.map((p) => ({ ...p, id: novoId() })) });
                  x.conjuntoId = id;
                }),
            },
            'Níveis só deste módulo',
          ),
          opcoes.length > 0 &&
            h(
              'select',
              {
                'aria-label': 'Usar um conjunto de níveis existente',
                onchange: (ev: Event) => {
                  const v = (ev.target as HTMLSelectElement).value;
                  if (v) mudarEsp((x) => (x.conjuntoId = v));
                },
              },
              h('option', { value: '' }, 'ou usar um conjunto…'),
              ...opcoes.map((k) => h('option', { value: k.id }, k.nome)),
            ),
        ),
      );
      return sec;
    }
    const planos = conj.planos;
    const linha = (p: Plano, i: number) => {
      const altura = h('input', { type: 'number', min: '100', step: '50', value: String(p.altura), 'aria-label': `Altura do nível ${i + 1}` });
      const carga = h('input', { type: 'number', min: '0', step: '100', value: String(p.carga), 'aria-label': `Carga do nível ${i + 1}` });
      const longa = h('select', { 'aria-label': `Longarina do nível ${i + 1}` }, ...PERFIS_LONGARINA.map((pl) => h('option', { value: pl.id, selected: pl.id === p.longarinaId }, pl.nome)));
      const mudarPlano = (fn: (q: Plano) => void) =>
        mudarEsp((_, c) => {
          const q = c.conjuntos.find((k) => k.id === conj.id)?.planos.find((x) => x.id === p.id);
          if (q) fn(q);
          c.conjuntos.find((k) => k.id === conj.id)?.planos.sort((a, b) => a.altura - b.altura);
        });
      altura.addEventListener('change', () => mudarPlano((q) => (q.altura = Math.max(100, Math.min(cfg.dimensoes.altura, Math.round(Number(altura.value) || q.altura))))));
      carga.addEventListener('change', () => mudarPlano((q) => (q.carga = Math.max(0, Math.min(LIMITES.carga[1], Math.round(Number(carga.value) || 0))))));
      longa.addEventListener('change', () =>
        mudarPlano((q) => {
          q.longarinaId = longa.value;
          const esps = perfilLongarina(q.longarinaId).espessuras;
          if (!esps.includes(q.espessura)) q.espessura = esps[0];
        }),
      );
      const tirar = h('button', { type: 'button', class: 'rc-icone neutro', title: 'Tirar este nível', 'aria-label': `Tirar o nível ${i + 1}`, disabled: planos.length <= 1 }, '−');
      tirar.addEventListener('click', () => mudarEsp((_, c) => {
        const k = c.conjuntos.find((q) => q.id === conj.id);
        if (k && k.planos.length > 1) k.planos = k.planos.filter((x) => x.id !== p.id);
      }));
      const ctl = (x: HTMLElement) => h('td', {}, h('span', { class: 'rc-controle' }, x));
      return h('tr', {}, h('td', {}, `N${i + 1}`), ctl(altura), ctl(carga), ctl(longa), h('td', {}, tirar));
    };
    const igualBloco = JSON.stringify(planos.map((p) => [p.altura, p.carga, p.longarinaId, p.espessura])) === JSON.stringify(doBloco().map((p) => [p.altura, p.carga, p.longarinaId, p.espessura]));
    sec.append(
      h(
        'table',
        { class: 'rc-tabela rc-tabela-niveis-mod' },
        h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', {}, 'Altura (mm)'), h('th', {}, 'Carga (kg)'), h('th', {}, 'Longarina'), h('th', {}, ''))),
        h('tbody', {}, ...[...planos].map(linha).reverse()),
      ),
      h(
        'div',
        { class: 'rc-acoes' },
        h(
          'button',
          {
            type: 'button',
            class: 'rc-btn',
            disabled: planos.length >= LIMITES.maxPlanos,
            onclick: () =>
              mudarEsp((_, c) => {
                const k = c.conjuntos.find((q) => q.id === conj.id);
                if (!k) return;
                const topo = k.planos[k.planos.length - 1];
                const passo = k.planos.length > 1 ? topo.altura - k.planos[k.planos.length - 2].altura : 1500;
                k.planos.push({ ...topo, id: novoId(), altura: Math.min(c.dimensoes.altura - 200, topo.altura + passo) });
              }),
          },
          '+ Nível',
        ),
        h(
          'button',
          {
            type: 'button',
            class: 'rc-btn',
            title: 'Volta a usar os níveis do bloco',
            onclick: () =>
              mudarEsp((x, c) => {
                const id = x.conjuntoId;
                x.conjuntoId = null;
                // conjunto criado só para este módulo e que ninguém mais usa: apaga
                const usado = c.layout.blocos.some((b) => b.conjuntoId === id || b.especiais.some((q) => q.conjuntoId === id));
                if (!usado && conj.nome.startsWith('Módulo ')) c.conjuntos = c.conjuntos.filter((k) => k.id !== id);
              }),
          },
          'Usar os do bloco',
        ),
      ),
      h('p', { class: 'rc-dica-txt' }, `${igualBloco ? 'Ainda igual aos níveis do bloco. ' : ''}Conjunto "${conj.nome}": a verificação das longarinas e da coluna é feita em separado para ele; o módulo vira um tipo próprio na aba Módulos.`),
    );
    return sec;
  }

  /** Endereço (rua e prédio) de cada fileira do módulo, no padrão dos WMS. */
  function enderecoDoModulo(): HTMLElement | null {
    const cfg = ctx.cfg;
    const { predioDe } = enderecamento(cfg);
    const partes: string[] = [];
    geometria(cfg).fileiras.forEach((f, fi) => {
      if (f.bloco !== blocoIdx) return;
      const p = predioDe(fi, mod);
      if (p) partes.push(`Rua ${String(p.rua).padStart(2, '0')} · Prédio ${String(p.predio).padStart(3, '0')}`);
    });
    if (!partes.length) return null;
    return h('p', { class: 'rc-endereco', title: 'Endereço no armazém (Rua-Prédio-Nível-Apartamento); lista completa em Documentos' }, '📍 ' + partes.join('  |  '));
  }

  desenhar();
  return el;
}

/** Módulo dentro de uma seleção de vários */
export interface ModuloSelecionado {
  bloco: number;
  mod: number;
}

/**
 * Menu de vários módulos selecionados (Shift/Ctrl + clique ou "Selecionar vários" na planta):
 * tipo, vão do especial, vão livre e níveis aplicados a todos de uma vez.
 */
export function criarMenuVarios(ctx: Ctx, sel: () => ModuloSelecionado[], fechar: () => void, limpar: () => void, selecionar?: (lista: ModuloSelecionado[]) => void): HTMLElement {
  const el = h('div', { class: 'rc-menu-mod rc-menu-varios', role: 'dialog', 'aria-label': 'Módulos selecionados' });
  const validos = () => sel().filter((s) => ctx.cfg.layout.blocos[s.bloco] && s.mod < ctx.cfg.layout.blocos[s.bloco].modulos);
  const emTodos = (fn: (c: RackConfig, s: ModuloSelecionado) => void, redesenhar = true) => {
    ctx.alterar((c) => {
      for (const s of validos()) fn(c, s);
    }, redesenhar);
    desenhar();
  };
  const especiais = (c: RackConfig) => validos().map((s) => especialDe(c.layout.blocos[s.bloco], s.mod));

  const desenhar = (): void => {
    const lista = validos();
    if (!lista.length) {
      fechar();
      return;
    }
    const cfg = ctx.cfg;
    const es = especiais(cfg);
    const tipos = new Set(es.map((e) => e?.tipo ?? 'normal'));
    const tipo = tipos.size === 1 ? ([...tipos][0] as TipoModulo) : ('' as TipoModulo);
    const todosEsp = tipo === 'especial';
    const primeiro = es[0];
    const codigos = tiposDeModulo(cfg);
    const resumo = [...new Set(lista.map((s) => codigos.codigoDe(s.bloco, s.mod)))].join(', ');
    const conjs = new Set(es.map((e) => e?.conjuntoId ?? ''));
    const conjAtual = conjs.size === 1 ? [...conjs][0] : '*';

    const selConj = h(
      'select',
      { 'aria-label': 'Níveis dos módulos selecionados' },
      ...(conjAtual === '*' ? [h('option', { value: '*', selected: true }, 'Vários')] : []),
      h('option', { value: '', selected: conjAtual === '' }, 'Os do bloco'),
      ...cfg.conjuntos.map((k) => h('option', { value: k.id, selected: k.id === conjAtual }, k.nome)),
    );
    selConj.addEventListener('change', () => {
      if (selConj.value === '*') return;
      emTodos((c, s) => {
        const e = especialDe(c.layout.blocos[s.bloco], s.mod);
        if (e) e.conjuntoId = selConj.value || null;
      });
    });

    const filhos = [
      h(
        'header',
        {},
        h('strong', {}, `${lista.length} módulos selecionados`),
        h('span', { class: 'rc-espaco' }),
        h('button', { type: 'button', class: 'rc-icone neutro', 'aria-label': 'Fechar', onclick: fechar }, '✕'),
      ),
      h('p', { class: 'rc-dica-txt' }, `Tipos: ${resumo || '—'}. Shift/Ctrl + clique marca e desmarca (na planta dá para arrastar um retângulo).`),
      segmentado<TipoModulo>(
        [
          ['normal', 'Normal'],
          ['tunel', 'Túnel'],
          ['especial', 'Especial'],
        ],
        tipo,
        (v) => emTodos((c, s) => definirTipoModulo(c, c.layout.blocos[s.bloco], s.mod, v)),
      ),
      tipo === 'tunel' && secaoTunel(ctx, lista, desenhar),
      secaoVirarTipo(ctx, lista, desenhar, 'Virar todos para o tipo'),
      todosEsp &&
        primeiro &&
        campoNumero('Largura do vão (todos)', primeiro.vao, LIMITES.vaoEspecial, (v, final) =>
          ctx.alterar((c) => {
            for (const e of especiais(c)) if (e) e.vao = v;
          }, final),
        { un: 'mm', passo: 50 }),
      todosEsp &&
        primeiro &&
        campoCheck('Vão livre (sem longarinas nem paletes)', es.every((e) => e?.semCarga), (v) =>
          emTodos((c, s) => {
            const e = especialDe(c.layout.blocos[s.bloco], s.mod);
            if (e) e.semCarga = v;
          }),
        ),
      todosEsp &&
        !es.some((e) => e?.semCarga) &&
        h(
          'section',
          { class: 'rc-menu-niveis' },
          h('h4', {}, 'Níveis destes módulos'),
          h('label', { class: 'rc-campo' }, h('span', { class: 'rc-rotulo' }, 'Usar'), h('span', { class: 'rc-controle' }, selConj)),
          h(
            'div',
            { class: 'rc-acoes' },
            h(
              'button',
              {
                type: 'button',
                class: 'rc-btn',
                disabled: cfg.conjuntos.length >= LIMITES.maxConjuntos,
                title: 'Cria um conjunto de níveis só para estes módulos (copiado do bloco do primeiro). Depois, clique em um deles para mudar altura, carga e longarina: vale para todos.',
                onclick: () =>
                  emTodos((() => {
                    let id = '';
                    return (c: RackConfig, s: ModuloSelecionado) => {
                      if (!id) {
                        id = novoId();
                        const b = c.layout.blocos[s.bloco];
                        const base = (b.conjuntoId && c.conjuntos.find((k) => k.id === b.conjuntoId)?.planos) || c.planos;
                        c.conjuntos.push({ id, nome: `Módulos (${validos().length}) ${c.conjuntos.length + 1}`, planos: base.map((p) => ({ ...p, id: novoId() })) });
                      }
                      const e = especialDe(c.layout.blocos[s.bloco], s.mod);
                      if (e) e.conjuntoId = id;
                    };
                  })()),
              },
              'Níveis próprios para estes',
            ),
          ),
          h('p', { class: 'rc-dica-txt' }, 'Para mudar altura, carga ou longarina, clique em um deles depois: o conjunto é o mesmo para todos.'),
        ),
      tipo === 'especial' || tipo === 'normal' || tipo === 'tunel' ? null : h('p', { class: 'rc-dica-txt' }, 'A seleção tem tipos diferentes: escolha um tipo acima para igualar.'),
      secaoEspalhar(ctx, lista, desenhar, selecionar),
      secaoAjustes(ctx, lista, desenhar),
      h('div', { class: 'rc-acoes' }, h('button', { type: 'button', class: 'rc-btn', onclick: limpar }, 'Limpar seleção')),
    ];
    el.replaceChildren(...filhos.filter((x): x is HTMLElement => x instanceof HTMLElement));
  };
  desenhar();
  return el;
}

/** Onde aplicar um acessório a partir de um módulo clicado */
type AlcanceAcessorio = 'modulo' | 'bloco' | 'posicaoBlocos' | 'projeto';
let alcanceAcessorio: AlcanceAcessorio = 'modulo';
/** Nível escolhido para o piso: 'todos' ou o número do nível (1, 2…) */
let nivelAcessorio: 'todos' | number = 'todos';

/** Ícones simples dos cartões de acessório */
const ICONE_ACESSORIO: Record<string, string> = {
  nenhum: '▭',
  aramado: '▦',
  metalico: '▬',
  osb: '▤',
  travX: '✕',
  travSuperior: '⊓',
  protetor: '▙',
  nylon: '░',
  metalica: '▒',
};

/**
 * "Estrutura e acessórios" de um ou mais módulos: altura das colunas e cartões de acessórios
 * (como os de carga): piso de cada nível (bandeja aramada, metálica, OSB) e, do módulo, travamento em X,
 * travamento superior, protetor de coluna e tela de fundo. Num módulo só, "Aplicar em" estende ao bloco,
 * à mesma posição em todos os blocos ou ao projeto; com vários selecionados, vale para a seleção.
 */
function secaoAjustes(ctx: Ctx, mods: ModuloSelecionado[], redesenhar: () => void): HTMLElement {
  const cfg = ctx.cfg;
  const blocos = cfg.layout.blocos;
  const sozinho = mods.length === 1;
  const ref = mods[0];
  const ajustes = mods.map((m) => ajusteDe(cfg, blocos[m.bloco]?.id ?? '', m.mod));

  // módulos que a mudança atinge
  const alvos = (c: RackConfig): ModuloSelecionado[] => {
    if (!sozinho) return mods.filter((m) => c.layout.blocos[m.bloco] && m.mod < c.layout.blocos[m.bloco].modulos);
    if (alcanceAcessorio === 'bloco') return modulosDosBlocos(c, [ref.bloco]);
    if (alcanceAcessorio === 'posicaoBlocos') return mesmasPosicoes(c, [ref.mod]);
    if (alcanceAcessorio === 'projeto') return modulosDosBlocos(c, c.layout.blocos.map((_, i) => i));
    return [ref];
  };
  const aplicar = (fn: (c: RackConfig) => void) => {
    ctx.alterar(fn, true);
    redesenhar();
  };
  const ajustarAlvos = (fn: (a: AjusteModulo) => void) =>
    aplicar((c) => {
      for (const m of alvos(c)) ajustarModulo(c, c.layout.blocos[m.bloco].id, m.mod, fn);
    });

  // ----- altura das colunas
  const alturas = ajustes.map((a) => a?.altura ?? null);
  const alturaComum = alturas.every((x) => x === alturas[0]) ? alturas[0] : '*';
  const inpAltura = h('input', { type: 'number', min: LIMITES.altura[0], max: LIMITES.altura[1], step: 50, value: alturaComum === '*' ? '' : String(alturaComum ?? cfg.dimensoes.altura), placeholder: 'vários' });
  inpAltura.addEventListener('change', () => {
    const v = Number(inpAltura.value);
    if (!inpAltura.value || !Number.isFinite(v)) return;
    aplicar((c) => {
      for (const m of mods) {
        const b = c.layout.blocos[m.bloco];
        if (b && m.mod < b.modulos) ajustarModulo(c, b.id, m.mod, (a) => (a.altura = v));
      }
    });
  });

  // ----- níveis (para o piso)
  const vaoRef = geometria(cfg).fileiras.find((f) => f.bloco === ref.bloco)?.vaos.find((v) => v.indice === ref.mod);
  const planosRef = vaoRef ? planosDoVao(cfg, vaoRef) : [];
  const maxNiveis = Math.max(planosRef.length, ...mods.map((m) => niveisDoModulo(cfg, m.bloco, m.mod).filter((n) => n.id !== 'piso').length));
  if (nivelAcessorio !== 'todos' && nivelAcessorio > maxNiveis) nivelAcessorio = 'todos';
  const selNivel = h(
    'select',
    { 'aria-label': 'Níveis que recebem o piso' },
    h('option', { value: 'todos', selected: nivelAcessorio === 'todos' }, 'Todos os níveis'),
    ...Array.from({ length: maxNiveis }, (_, k) => h('option', { value: String(k + 1), selected: nivelAcessorio === k + 1 }, `Nível ${k + 1}`)),
  );
  selNivel.addEventListener('change', () => {
    nivelAcessorio = selNivel.value === 'todos' ? 'todos' : Number(selNivel.value);
    redesenhar();
  });
  const selAlcance = h(
    'select',
    { 'aria-label': 'Aplicar em' },
    ...(
      [
        ['modulo', 'Este módulo'],
        ['bloco', 'O bloco inteiro'],
        ['posicaoBlocos', 'Esta posição em todos os blocos'],
        ['projeto', 'O projeto todo'],
      ] as [AlcanceAcessorio, string][]
    ).map(([k, t]) => h('option', { value: k, selected: k === alcanceAcessorio }, t)),
  );
  selAlcance.addEventListener('change', () => (alcanceAcessorio = selAlcance.value as AlcanceAcessorio));

  // piso atual do módulo de referência (no nível escolhido, ou o comum a todos)
  const blocoRef = blocos[ref.bloco];
  const pisosRef = planosRef.map((p) => pisoDaPosicao(cfg, blocoRef.id, ref.mod, p.id));
  const pisoAtual = nivelAcessorio === 'todos' ? (pisosRef.every((x) => x === pisosRef[0]) ? (pisosRef[0] ?? 'nenhum') : '*') : (pisosRef[nivelAcessorio - 1] ?? 'nenhum');
  const trocarPisoAlvos = (tipo: PisoNivel | 'nenhum') =>
    aplicar((c) => {
      const g = geometria(c);
      for (const m of alvos(c)) {
        const b = c.layout.blocos[m.bloco];
        const v = g.fileiras.find((f) => f.bloco === m.bloco)?.vaos.find((x) => x.indice === m.mod);
        if (!v) continue;
        if (nivelAcessorio === 'todos') trocarPiso(c, 'modulo', b.id, m.mod, '', tipo);
        else {
          const p = planosDoVao(c, v)[nivelAcessorio - 1];
          if (p) trocarPiso(c, 'posicao', b.id, m.mod, p.id, tipo);
        }
      }
    });
  const cartao = (chave: string, nome: string, ativo: boolean, sub: string, fn: () => void) =>
    h(
      'button',
      { type: 'button', class: `rc-carga rc-acess${ativo ? ' ativo' : ''}`, 'aria-pressed': ativo ? 'true' : 'false', onclick: fn },
      h('i', { class: `rc-acess-ico rc-acess-${chave}`, 'aria-hidden': 'true' }, ICONE_ACESSORIO[chave] ?? '•'),
      h('span', {}, nome, sub ? h('small', {}, sub) : null),
    );

  // estado dos acessórios do módulo (comum a todos os selecionados, ou misto)
  const estado = <T,>(f: (a: AjusteModulo | null) => T): T | '*' => {
    const v = ajustes.map(f);
    return v.every((x) => x === v[0]) ? v[0] : '*';
  };
  const travX = estado((a) => !!a?.travX);
  const tela = estado((a) => a?.tela ?? null);
  const sup = estado((a) => a?.travSuperior ?? null);
  const prot = estado((a) => a?.protetor ?? null);
  /** Três estados: como no projeto → sim → não → como no projeto */
  const proximo = (v: boolean | null | '*'): boolean | null => (v === null || v === '*' ? true : v ? false : null);
  const rotulo3 = (v: boolean | null | '*', projeto: boolean) => (v === '*' ? 'vários' : v === null ? `como no projeto (${projeto ? 'sim' : 'não'})` : v ? 'sim, neste' : 'não, neste');

  return h(
    'details',
    { class: 'rc-menu-ajustes', open: true },
    h('summary', {}, sozinho ? 'Estrutura e acessórios deste módulo' : `Estrutura e acessórios dos ${mods.length} módulos`),
    h(
      'div',
      { class: 'rc-grade' },
      h('label', { class: 'rc-campo' }, h('span', { class: 'rc-rotulo' }, 'Altura das colunas'), h('span', { class: 'rc-controle' }, inpAltura, h('span', { class: 'rc-un' }, 'mm'))),
      h(
        'div',
        { class: 'rc-campo rc-campo-acao' },
        h('button', { type: 'button', class: 'rc-link', disabled: alturaComum === null, onclick: () => aplicar((c) => mods.forEach((m) => c.layout.blocos[m.bloco] && ajustarModulo(c, c.layout.blocos[m.bloco].id, m.mod, (a) => (a.altura = null)))) }, `voltar à do projeto (${cfg.dimensoes.altura.toLocaleString('pt-BR')})`),
      ),
    ),
    sozinho && campo('Aplicar acessórios em', selAlcance),
    h('h5', { class: 'rc-acess-titulo' }, 'Piso dos níveis', h('span', { class: 'rc-controle rc-acess-nivel' }, selNivel)),
    h(
      'div',
      { class: 'rc-cargas rc-acessorios' },
      cartao('nenhum', 'Sem piso', pisoAtual === 'nenhum', '', () => trocarPisoAlvos('nenhum')),
      ...PISOS_NIVEL.map(([k, nome]) => cartao(k, nome, pisoAtual === k, '', () => trocarPisoAlvos(k))),
    ),
    h('h5', { class: 'rc-acess-titulo' }, 'Do módulo'),
    h(
      'div',
      { class: 'rc-cargas rc-acessorios' },
      cartao('travX', 'Travamento em X', travX === true, travX === '*' ? 'vários' : '', () => ajustarAlvos((a) => (a.travX = travX !== true))),
      cartao('travSuperior', 'Trav. superior', sup === true, rotulo3(sup as boolean | null | '*', cfg.estrutura.travSuperior), () => {
        const novo = proximo(sup as boolean | null | '*');
        ajustarAlvos((a) => (a.travSuperior = novo));
      }),
      cartao('protetor', 'Protetor de coluna', prot === true, rotulo3(prot as boolean | null | '*', cfg.checklist.protetorGuardRail), () => {
        const novo = proximo(prot as boolean | null | '*');
        ajustarAlvos((a) => (a.protetor = novo));
      }),
      cartao('nylon', 'Tela de nylon', tela === 'nylon', '', () => ajustarAlvos((a) => (a.tela = tela === 'nylon' ? null : 'nylon'))),
      cartao('metalica', 'Tela metálica', tela === 'metalica', '', () => ajustarAlvos((a) => (a.tela = tela === 'metalica' ? null : 'metalica'))),
    ),
    h('p', { class: 'rc-dica-txt' }, 'Cada combinação diferente vira um tipo (ex.: A02) na aba Módulos, com a frontal mostrando os acessórios; as peças entram nos quantitativos e no orçamento.'),
  );
}
