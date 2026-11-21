// Geometria, pré-dimensionamento e quantitativos.
// Funções puras (sem DOM): podem ser portadas para C# ou trocadas por uma chamada à API do ABP.
//
// O pré-dimensionamento é SIMPLIFICADO (viga biapoiada, flambagem global da coluna)
// e não substitui o cálculo conforme NBR 15524 / NBR 14762 nem a validação do engenheiro.

import { aco, codigoColuna, codigoLongarina, perfilColuna, perfilLongarina, PERFIS_COLUNA, PERFIS_LONGARINA, type PerfilColuna, type PerfilLongarina } from './catalogo.ts';
import { pisoDaPosicao, type AjusteModulo, type ChavePreco, type PisoNivel, type Plano, type RackConfig, type TipoModulo } from './modelo.ts';

const G = 9.80665; // m/s²
const E = 200000; // MPa
const DENSIDADE_ACO = 7.85e-6; // kg/mm³
const GAMA_F = 1.4; // majoração das cargas
/** Constantes do pré-cálculo (para as explicações do banco de produtos) */
export const CONSTANTES_CALCULO = { g: G, e: E, densidade: DENSIDADE_ACO, gamaF: GAMA_F } as const;
export const ALTURA_PALETE = 144; // mm
export const FOLGA_VERTICAL_MIN = 75; // mm entre topo da carga e longarina de cima
export const FOLGA_LATERAL_MIN = 75; // mm entre paletes / palete e coluna

// ---------------------------------------------------------------- Geometria

export interface Fileira {
  /** Início da fileira no eixo da profundidade (mm) */
  z0: number;
  /** Índice do bloco a que pertence */
  bloco: number;
  primeiraDoBloco: boolean;
  dupla: boolean;
  modulos: number;
  comprimento: number;
  /** Posição X (borda esquerda) de cada quadro */
  quadrosX: number[];
  /** Altura de cada quadro (o mais alto dos dois módulos que ele segura) */
  alturasQuadros: number[];
  vaos: VaoGeo[];
}

/** Um módulo (vão entre dois quadros) de uma fileira. */
export interface VaoGeo {
  indice: number;
  /** Índice do bloco a que o vão pertence */
  bloco: number;
  /** Posição X da borda esquerda do vão */
  x: number;
  largura: number;
  tipo: TipoModulo;
  /** Sem longarinas nem paletes */
  semCarga: boolean;
  /** Paletes por nível neste vão */
  paletes: number;
  obs: string;
  /** Conjunto de níveis próprio do módulo (null = o do bloco) */
  conjuntoId: string | null;
  /** Altura das colunas do módulo (mm): a do projeto ou a do ajuste */
  altura: number;
  /** Ajustes deste módulo (travamentos e acessórios), se houver */
  ajuste: AjusteModulo | null;
}

export interface BlocoGeo {
  z0: number;
  /** Profundidade ocupada pelo bloco (1 ou 2 fileiras + espaçador) */
  prof: number;
  dupla: boolean;
  modulos: number;
  comprimento: number;
  /** Corredor entre este bloco e o seguinte (0 no último) */
  corredorApos: number;
}

export interface Geometria {
  colB: number;
  colD: number;
  /** Distância entre eixos de quadros */
  passo: number;
  /** Comprimento do maior bloco (mm) */
  comprimento: number;
  /** Largura total do layout, somando blocos e corredores (mm) */
  larguraTotal: number;
  blocos: BlocoGeo[];
  fileiras: Fileira[];
}

export function geometria(cfg: RackConfig): Geometria {
  const pc = perfilColuna(cfg.coluna.perfilId);
  const { corredor, espacador } = cfg.layout;
  const { vao, profundidade } = cfg.dimensoes;
  const passo = vao + pc.b;
  const blocos: BlocoGeo[] = [];
  const fileiras: Fileira[] = [];
  let z = 0;
  cfg.layout.blocos.forEach((b, i) => {
    const ajustes = new Map(cfg.ajustes.filter((a) => a.blocoId === b.id).map((a) => [a.mod, a]));
    const dupla = b.tipo === 'dupla';
    const prof = dupla ? 2 * profundidade + espacador : profundidade;
    const quadrosX = [0];
    const vaos: VaoGeo[] = [];
    let x = 0;
    for (let k = 0; k < b.modulos; k++) {
      const e = b.especiais.find((q) => q.indice === k);
      const tipo: TipoModulo = e?.tipo ?? 'normal';
      const largura = e?.tipo === 'especial' ? e.vao : vao;
      const semCarga = e?.tipo === 'especial' && e.semCarga;
      const cabem = Math.floor((largura - FOLGA_LATERAL_MIN) / (cfg.palete.largura + FOLGA_LATERAL_MIN));
      const paletes = semCarga ? 0 : tipo === 'especial' ? Math.max(0, Math.min(cfg.palete.porNivel, cabem)) : cfg.palete.porNivel;
      const conjuntoId = e?.tipo === 'especial' && !semCarga && e.conjuntoId && cfg.conjuntos.some((c) => c.id === e.conjuntoId) ? e.conjuntoId : null;
      const ajuste = ajustes.get(k) ?? null;
      vaos.push({ indice: k, bloco: i, x: x + pc.b, largura, tipo, semCarga, paletes, obs: e?.obs ?? '', conjuntoId, altura: ajuste?.altura ?? cfg.dimensoes.altura, ajuste });
      x += pc.b + largura;
      quadrosX.push(x);
    }
    const comprimento = x + pc.b;
    const alturasQuadros = quadrosX.map((_, q) => Math.max(vaos[q - 1]?.altura ?? 0, vaos[q]?.altura ?? 0) || cfg.dimensoes.altura);
    const base = { bloco: i, dupla, modulos: b.modulos, comprimento, quadrosX, alturasQuadros, vaos };
    const corredorApos = i < cfg.layout.blocos.length - 1 ? (b.corredorApos ?? corredor) : 0;
    blocos.push({ z0: z, prof, dupla, modulos: b.modulos, comprimento, corredorApos });
    fileiras.push({ ...base, z0: z, primeiraDoBloco: true });
    if (dupla) fileiras.push({ ...base, z0: z + profundidade + espacador, primeiraDoBloco: false });
    z += prof + corredorApos;
  });
  return {
    colB: pc.b,
    colD: pc.d,
    passo,
    comprimento: Math.max(...blocos.map((b) => b.comprimento)),
    larguraTotal: z,
    blocos,
    fileiras,
  };
}

/** Níveis usados por um bloco: os do conjunto escolhido para ele, ou os padrão do projeto. */
export function planosDoBloco(cfg: RackConfig, bloco: number): Plano[] {
  const id = cfg.layout.blocos[bloco]?.conjuntoId;
  return (id && cfg.conjuntos.find((c) => c.id === id)?.planos) || cfg.planos;
}

/** Todos os níveis do projeto, de todos os conjuntos. */
export const todosPlanos = (cfg: RackConfig): Plano[] => [...cfg.planos, ...cfg.conjuntos.flatMap((c) => c.planos)];

/** Níveis de um vão antes de tirar os do túnel: os próprios do módulo, ou os do bloco. */
export function planosBaseDoVao(cfg: RackConfig, v: VaoGeo): Plano[] {
  return (v.conjuntoId && cfg.conjuntos.find((c) => c.id === v.conjuntoId)?.planos) || planosDoBloco(cfg, v.bloco);
}

/**
 * Projeto reduzido a um conjunto de níveis e aos blocos (ou módulos sozinhos) que o usam, para verificar
 * cada conjunto em separado. Um módulo com níveis próprios entra como um bloco de um módulo só.
 */
function recorte(cfg: RackConfig, conjuntoId: string | null): RackConfig | null {
  const existe = conjuntoId === null || cfg.conjuntos.some((c) => c.id === conjuntoId);
  if (!existe) return null;
  const doModulo = (e: { conjuntoId?: string | null; tipo: string; semCarga: boolean }) => (e.tipo === 'especial' && !e.semCarga && e.conjuntoId && cfg.conjuntos.some((c) => c.id === e.conjuntoId) ? e.conjuntoId : null);
  const blocos = cfg.layout.blocos
    .filter((b) => (b.conjuntoId ?? null) === conjuntoId)
    // módulos com níveis próprios saem do bloco (viram normais) e são verificados no seu conjunto
    .map((b) => ({ ...b, conjuntoId: null, especiais: b.especiais.filter((e) => doModulo(e) === null || doModulo(e) === conjuntoId).map((e) => ({ ...e, conjuntoId: null })) }));
  if (conjuntoId)
    for (const b of cfg.layout.blocos)
      if ((b.conjuntoId ?? null) !== conjuntoId)
        for (const e of b.especiais)
          if (e.indice < b.modulos && doModulo(e) === conjuntoId) blocos.push({ ...b, id: `${b.id}#${e.indice}`, modulos: 1, conjuntoId: null, especiais: [{ ...e, indice: 0, conjuntoId: null }] });
  if (!blocos.length) return null;
  const planos = conjuntoId ? cfg.conjuntos.find((c) => c.id === conjuntoId)!.planos : cfg.planos;
  return { ...cfg, planos, conjuntos: [], layout: { ...cfg.layout, blocos } };
}

/** Níveis de longarina que existem em um vão: nenhum se for vão livre; só os de cima se for túnel. */
export function planosDoVao(cfg: RackConfig, v: VaoGeo): Plano[] {
  if (v.semCarga) return [];
  // módulo mais baixo que o projeto: os níveis acima do topo da coluna dele saem
  const planos = planosBaseDoVao(cfg, v).filter((p) => p.altura <= v.altura);
  if (v.tipo !== 'tunel') return planos;
  return planos.filter((p) => p.altura - perfilLongarina(p.longarinaId).h >= cfg.layout.alturaTunel);
}

/** Há paletes no piso deste vão? */
export const pisoNoVao = (cfg: RackConfig, v: VaoGeo): boolean => cfg.palete.usarPiso && v.tipo !== 'tunel' && v.paletes > 0;

/** Posições X (borda esquerda, relativas ao início do vão) dos paletes de um vão. */
export function xsPaletes(cfg: RackConfig, v: VaoGeo): number[] {
  const folga = (v.largura - v.paletes * cfg.palete.largura) / (v.paletes + 1);
  return Array.from({ length: v.paletes }, (_, i) => folga + i * (cfg.palete.largura + folga));
}

/** Maior vão com longarinas do projeto (um módulo especial pode ser mais largo que o padrão). */
export function vaoCritico(cfg: RackConfig): number {
  const especiais = cfg.layout.blocos.flatMap((b) => b.especiais.filter((e) => e.indice < b.modulos && e.tipo === 'especial' && !e.semCarga).map((e) => e.vao));
  return Math.max(cfg.dimensoes.vao, ...especiais);
}

export const temTunel = (cfg: RackConfig): boolean => cfg.layout.blocos.some((b) => b.especiais.some((e) => e.indice < b.modulos && e.tipo === 'tunel'));

/** Posições X (borda esquerda, relativas ao início do vão) dos paletes dentro de um vão padrão. */
export function posicoesPaletes(cfg: RackConfig): { xs: number[]; folga: number } {
  const n = cfg.palete.porNivel;
  const folga = (cfg.dimensoes.vao - n * cfg.palete.largura) / (n + 1);
  return { xs: Array.from({ length: n }, (_, i) => folga + i * (cfg.palete.largura + folga)), folga };
}

/** Quantidade de painéis de diagonal no travamento de um quadro. */
export function paineisTravamento(cfg: RackConfig): number {
  return Math.max(1, Math.round((cfg.dimensoes.altura - 300) / cfg.coluna.passoTravamento));
}

// ---------------------------------------------------------------- Longarina

export interface ResultadoLongarina {
  /** Aproveitamento (1 = 100%) */
  aproveitamento: number;
  aprovTensao: number;
  aprovFlecha: number;
  /** Flecha em serviço (mm) */
  flecha: number;
  flechaLimite: number;
  /** Capacidade estimada por par (kg) */
  capacidade: number;
  ok: boolean;
}

export function verificarLongarina(
  perfil: PerfilLongarina,
  t: number,
  fy: number,
  vao: number,
  cargaKg: number,
): ResultadoLongarina {
  const { h, b } = perfil;
  // propriedades do catálogo, quando informadas; senão, caixão retangular de parede t
  const real = perfil.props?.[String(t)];
  const I = real?.ix ?? (b * h ** 3 - (b - 2 * t) * (h - 2 * t) ** 3) / 12; // mm⁴
  const W = real?.wx ?? I / (h / 2); // mm³
  const P = (cargaKg * G) / 2; // N por longarina (carga distribuída total)
  const M = (P * vao) / 8; // N·mm
  const aprovTensao = (GAMA_F * M) / W / (fy / 1.1);
  const flecha = (5 * P * vao ** 3) / (384 * E * I);
  const flechaLimite = vao / 200;
  const aprovFlecha = flecha / flechaLimite;
  const aproveitamento = Math.max(aprovTensao, aprovFlecha);
  // capacidade é linear na carga: calcula com carga unitária
  const m1 = ((G / 2) * vao) / 8;
  const u1 = Math.max((GAMA_F * m1) / W / (fy / 1.1), (5 * (G / 2) * vao ** 3) / (384 * E * I) / flechaLimite);
  return {
    aproveitamento,
    aprovTensao,
    aprovFlecha,
    flecha,
    flechaLimite,
    capacidade: Math.floor(1 / u1 / 10) * 10,
    ok: aproveitamento <= 1,
  };
}

export function verificarPlano(cfg: RackConfig, p: Plano): ResultadoLongarina {
  return verificarLongarina(
    perfilLongarina(p.longarinaId),
    p.espessura,
    aco(cfg.longarinaAcoId).fy,
    vaoCritico(cfg),
    p.carga,
  );
}

export const areaLongarina = (pl: PerfilLongarina, t: number) => pl.props?.[String(t)]?.area ?? 2 * t * (pl.h + pl.b - 2 * t);
export const areaColuna = (pc: Pick<PerfilColuna, 'b' | 'd' | 'props'>, t: number) => pc.props?.[String(t)]?.area ?? t * (pc.b + 2 * pc.d);

/** Peso por metro (kg/m) de uma longarina e de uma coluna, pela área de chapa. */
export const pesoLongarinaM = (pl: PerfilLongarina, t: number): number => areaLongarina(pl, t) * DENSIDADE_ACO * 1000;
export const pesoColunaM = (pc: Pick<PerfilColuna, 'b' | 'd' | 'props'>, t: number): number => areaColuna(pc, t) * DENSIDADE_ACO * 1000;

/** Capacidade estimada (kg por par) de uma longarina no maior vão do projeto. */
export const capacidadeLongarina = (cfg: RackConfig, pl: PerfilLongarina, t: number): number =>
  verificarLongarina(pl, t, aco(cfg.longarinaAcoId).fy, vaoCritico(cfg), 0).capacidade;

/** Escolhe, para a carga do plano, a longarina mais leve do catálogo que passa na verificação. */
export function sugerirLongarina(cfg: RackConfig, carga: number): { longarinaId: string; espessura: number } {
  const fy = aco(cfg.longarinaAcoId).fy;
  const opcoes = PERFIS_LONGARINA.flatMap((pl) => pl.espessuras.map((t) => ({ pl, t }))).sort(
    (a, b) => areaLongarina(a.pl, a.t) - areaLongarina(b.pl, b.t),
  );
  const escolha =
    opcoes.find((o) => verificarLongarina(o.pl, o.t, fy, vaoCritico(cfg), carga).ok) ?? opcoes[opcoes.length - 1];
  return { longarinaId: escolha.pl.id, espessura: escolha.t };
}

// ---------------------------------------------------------------- Coluna

export interface ResultadoColuna {
  /** Carga característica por coluna de quadro intermediário (kg) */
  cargaKg: number;
  /** Capacidade estimada por coluna (kg) */
  capacidadeKg: number;
  aproveitamento: number;
  /** Maior trecho livre entre planos (mm) */
  trechoLivre: number;
  ok: boolean;
}

/** Seção e resistência de uma coluna (por coluna) para um trecho livre e um passo de travamento. */
export interface ResistenciaColuna {
  /** Área bruta e efetiva (mm²) */
  area: number;
  areaEfetiva: number;
  /** Inércias (mm⁴) */
  ix: number;
  iy: number;
  /** Esbeltez reduzida, fator de redução e resistência de cálculo (N) */
  lambda0: number;
  chi: number;
  nRd: number;
  /** Capacidade estimada por coluna (kg) */
  capacidadeKg: number;
}

export function resistenciaColuna(pc: Pick<PerfilColuna, 'b' | 'd' | 'props'>, t: number, fy: number, trechoLivre: number, passoTravamento: number): ResistenciaColuna {
  const { b, d } = pc;
  // Propriedades do catálogo, quando informadas; senão, seção C de parede fina.
  // 0,85 considera de forma aproximada a perfuração da coluna.
  const real = pc.props?.[String(t)];
  const area = areaColuna(pc, t);
  const A = real?.areaEfetiva ?? 0.85 * area;
  const xc = d ** 2 / (b + 2 * d);
  const Ix = real?.ix ?? (t * b ** 3) / 12 + 2 * d * t * (b / 2) ** 2;
  const Iy = real?.iy ?? 2 * ((t * d ** 3) / 12 + d * t * (d / 2 - xc) ** 2) + b * t * xc ** 2;
  const Kx = 1.2; // direção do corredor (sem contraventamento)
  const Nex = (Math.PI ** 2 * E * Ix) / (Kx * trechoLivre) ** 2;
  const Ney = (Math.PI ** 2 * E * Iy) / passoTravamento ** 2;
  const Ne = Math.min(Nex, Ney);
  const lambda0 = Math.sqrt((A * fy) / Ne);
  const chi = lambda0 <= 1.5 ? 0.658 ** (lambda0 ** 2) : 0.877 / lambda0 ** 2;
  const nRd = (chi * A * fy) / 1.2; // N
  return { area, areaEfetiva: A, ix: Ix, iy: Iy, lambda0, chi, nRd, capacidadeKg: Math.floor(nRd / GAMA_F / G / 10) * 10 };
}

export function verificarColuna(cfg: RackConfig): ResultadoColuna {
  const pc = perfilColuna(cfg.coluna.perfilId);
  const t = cfg.coluna.espessura;
  const fy = aco(cfg.coluna.acoId).fy;

  const cotas = [0, ...cfg.planos.map((p) => p.altura)];
  let trechoLivre = 0;
  for (let i = 1; i < cotas.length; i++) trechoLivre = Math.max(trechoLivre, cotas[i] - cotas[i - 1]);
  trechoLivre = Math.max(trechoLivre, 300);

  const NRd = resistenciaColuna(pc, t, fy, trechoLivre, cfg.coluna.passoTravamento).nRd;

  const cargaKg = cfg.planos.reduce((s, p) => s + p.carga, 0) / 2;
  const NSd = GAMA_F * cargaKg * G;
  const aproveitamento = NSd / NRd;
  return {
    cargaKg,
    capacidadeKg: Math.floor(NRd / GAMA_F / G / 10) * 10,
    aproveitamento,
    trechoLivre,
    ok: aproveitamento <= 1,
  };
}

/** Capacidade estimada (kg por coluna) de outro perfil/chapa, mantendo o restante do projeto. */
export const capacidadeColuna = (cfg: RackConfig, perfilId: string, espessura: number): number =>
  verificarColuna({ ...cfg, coluna: { ...cfg.coluna, perfilId, espessura } }).capacidadeKg;

/**
 * Dimensionamento automático: troca cada longarina e a coluna pela opção mais leve do catálogo que
 * atende. Altera o projeto recebido. Devolve false se alguma carga não é atendida por nenhuma opção.
 */
export function dimensionarAutomatico(cfg: RackConfig): boolean {
  for (const p of todosPlanos(cfg)) Object.assign(p, sugerirLongarina(cfg, p.carga));
  // a coluna é uma só: precisa atender os níveis padrão e cada conjunto alternativo em uso
  const casos = [cfg, ...cfg.conjuntos.filter((c) => cfg.layout.blocos.some((b) => b.conjuntoId === c.id)).map((c) => ({ ...cfg, planos: c.planos }))];
  const atende = (perfilId: string, t: number) => casos.every((caso) => capacidadeColuna(caso, perfilId, t) >= verificarColuna(caso).cargaKg);
  const opcoes = PERFIS_COLUNA.flatMap((pc) => pc.espessuras.map((t) => ({ pc, t }))).sort((a, b) => pesoColunaM(a.pc, a.t) - pesoColunaM(b.pc, b.t));
  const escolha = opcoes.find((o) => atende(o.pc.id, o.t)) ?? opcoes[opcoes.length - 1];
  cfg.coluna.perfilId = escolha.pc.id;
  cfg.coluna.espessura = escolha.t;
  return atende(escolha.pc.id, escolha.t) && todosPlanos(cfg).every((p) => verificarPlano(cfg, p).ok);
}

// ---------------------------------------------------------------- Verificação geral

export interface Aviso {
  nivel: 'erro' | 'alerta';
  texto: string;
}

export interface Verificacao {
  planos: ResultadoLongarina[];
  coluna: ResultadoColuna;
  avisos: Aviso[];
  ok: boolean;
  /** Resultado dos conjuntos alternativos que algum bloco usa */
  conjuntos: { id: string; nome: string; planos: ResultadoLongarina[]; coluna: ResultadoColuna }[];
}

function verificarBase(cfg: RackConfig): Omit<Verificacao, 'conjuntos'> {
  const planos = cfg.planos.map((p) => verificarPlano(cfg, p));
  const coluna = verificarColuna(cfg);
  const avisos: Aviso[] = [];
  const { altura, profundidade, vao } = cfg.dimensoes;
  const pal = cfg.palete;

  planos.forEach((r, i) => {
    if (!r.ok)
      avisos.push({
        nivel: 'erro',
        texto: `Nível ${i + 1}: longarina com ${(r.aproveitamento * 100).toFixed(0)}% de aproveitamento (capacidade ≈ ${r.capacidade} kg por par).`,
      });
  });
  if (!coluna.ok)
    avisos.push({
      nivel: 'erro',
      texto: `Coluna com ${(coluna.aproveitamento * 100).toFixed(0)}% de aproveitamento (capacidade ≈ ${coluna.capacidadeKg} kg por coluna).`,
    });

  cfg.planos.forEach((p, i) => {
    if (p.altura > altura) avisos.push({ nivel: 'erro', texto: `Nível ${i + 1} (${p.altura} mm) está acima do topo da coluna.` });
    const hLong = perfilLongarina(p.longarinaId).h;
    const base = i === 0 ? 0 : cfg.planos[i - 1].altura;
    const livre = p.altura - hLong - base;
    const temCarga = i > 0 || pal.usarPiso;
    if (livre < hLong && i > 0) {
      avisos.push({ nivel: 'erro', texto: `Níveis ${i} e ${i + 1} estão sobrepostos ou muito próximos.` });
    } else if (temCarga && livre - pal.alturaCarga < FOLGA_VERTICAL_MIN) {
      avisos.push({
        nivel: 'alerta',
        texto: `Folga vertical ${i === 0 ? 'no piso' : `no nível ${i}`}: ${Math.round(livre - pal.alturaCarga)} mm (mínimo ${FOLGA_VERTICAL_MIN} mm).`,
      });
    }
  });

  const { folga } = posicoesPaletes(cfg);
  if (folga < 0) avisos.push({ nivel: 'erro', texto: `${pal.porNivel} paletes de ${pal.largura} mm não cabem no vão de ${vao} mm.` });
  else if (folga < FOLGA_LATERAL_MIN)
    avisos.push({ nivel: 'alerta', texto: `Folga lateral entre paletes de ${Math.round(folga)} mm (mínimo ${FOLGA_LATERAL_MIN} mm).` });

  const balanco = (pal.profundidade - profundidade) / 2;
  if (balanco > 150) avisos.push({ nivel: 'alerta', texto: `Palete com ${Math.round(balanco)} mm de balanço para cada lado da longarina.` });
  if (balanco < -100) avisos.push({ nivel: 'alerta', texto: 'Palete mais curto que a distância entre longarinas: pode não apoiar corretamente.' });
  if (cfg.layout.blocos.some((b) => b.tipo === 'dupla') && balanco > 0 && cfg.layout.espacador < 2 * balanco + 100)
    avisos.push({
      nivel: 'alerta',
      texto: `Espaçador de ${cfg.layout.espacador} mm deixa menos de 100 mm entre cargas costas com costas.`,
    });

  // módulos com colunas mais altas que o projeto: a coluna é verificada também nessa altura
  const alturaMax = Math.max(altura, ...cfg.ajustes.map((a) => a.altura ?? 0));
  if (alturaMax > altura) {
    const alta = verificarColuna({ ...cfg, dimensoes: { ...cfg.dimensoes, altura: alturaMax } });
    if (!alta.ok) avisos.push({ nivel: 'erro', texto: `Módulo com colunas de ${alturaMax} mm: coluna com ${(alta.aproveitamento * 100).toFixed(0)}% de aproveitamento nessa altura.` });
  }
  const pe = cfg.checklist.peDireito;
  const topoCarga = (cfg.planos[cfg.planos.length - 1]?.altura ?? 0) + pal.alturaCarga;
  if (alturaMax > pe) avisos.push({ nivel: 'erro', texto: `Montante de ${alturaMax} mm é mais alto que o pé-direito disponível (${pe} mm).` });
  else if (topoCarga > pe)
    avisos.push({ nivel: 'alerta', texto: `Topo da carga do último nível (${topoCarga} mm) passa do pé-direito disponível (${pe} mm).` });

  if (temTunel(cfg)) {
    const acima = cfg.planos.find((p) => p.altura - perfilLongarina(p.longarinaId).h >= cfg.layout.alturaTunel);
    avisos.push({
      nivel: 'alerta',
      texto: acima
        ? `Módulo túnel: as colunas ficam sem longarinas até ${acima.altura} mm. O pré-cálculo não cobre esse trecho livre; verificar reforço das colunas do túnel.`
        : `Módulo túnel: nenhum nível fica acima da altura livre de ${cfg.layout.alturaTunel} mm, então o túnel fica sem longarinas.`,
    });
  }
  const critico = vaoCritico(cfg);
  if (critico > vao) avisos.push({ nivel: 'alerta', texto: `Há módulo especial com vão de ${critico} mm, maior que o padrão: as longarinas foram verificadas para esse vão.` });
  cfg.layout.blocos.forEach((b, bi) =>
    b.especiais
      .filter((e) => e.indice < b.modulos && e.tipo === 'especial' && !e.semCarga && e.vao < pal.largura + 2 * FOLGA_LATERAL_MIN)
      .forEach((e) => avisos.push({ nivel: 'alerta', texto: `Bloco ${bi + 1}, módulo ${e.indice + 1}: vão de ${e.vao} mm não comporta um palete de ${pal.largura} mm.` })),
  );

  return { planos, coluna, avisos, ok: !avisos.some((a) => a.nivel === 'erro') };
}

/** Verificação do projeto: níveis padrão e, em separado, cada conjunto alternativo em uso. */
// ---------------------------------------------------------------- Autoportante (cobertura e fechamento)

export interface CoberturaGeo {
  /** Contorno da cobertura em planta, com o beiral (sistema do layout: x ao longo das fileiras, z na largura) */
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  /** Altura das colunas mais altas (beiral) e da cumeeira */
  alturaBeiral: number;
  alturaCumeeira: number;
  /** Comprimento de uma água, inclinado (mm) */
  agua: number;
  areaCobertura: number;
  areaLateral: number;
  areaFrontal: number;
  tercas: number;
  /** Carga do telhado por coluna (kg), repartida por todas as colunas */
  cargaPorColuna: number;
}

export function coberturaGeo(cfg: RackConfig): CoberturaGeo {
  const g = geometria(cfg);
  const a = cfg.autoportante;
  const H = Math.max(cfg.dimensoes.altura, ...g.fileiras.flatMap((f) => f.alturasQuadros));
  const x0 = -a.beiral;
  const x1 = g.comprimento + a.beiral;
  const z0 = -a.beiral;
  const z1 = g.larguraTotal + a.beiral;
  const L = x1 - x0;
  const W = z1 - z0;
  const k = a.inclinacao / 100;
  const vaoAgua = a.telhado === 'duasAguas' ? W / 2 : W;
  const agua = vaoAgua * Math.sqrt(1 + k * k);
  const aguas = a.telhado === 'duasAguas' ? 2 : 1;
  const alturaCumeeira = H + vaoAgua * k;
  const colunas = g.fileiras.reduce((n, f) => n + f.quadrosX.length * 2, 0);
  return {
    x0, x1, z0, z1,
    alturaBeiral: H,
    alturaCumeeira,
    agua,
    areaCobertura: (L * agua * aguas) / 1e6,
    areaLateral: a.fechamentoLateral ? (2 * L * H) / 1e6 : 0,
    // frente e fundo: retângulo até o beiral + o triângulo (ou trapézio) do telhado
    areaFrontal: a.fechamentoFrontal ? (2 * (W * H + (W * (alturaCumeeira - H)) / 2)) / 1e6 : 0,
    tercas: aguas * (Math.ceil(agua / a.passoTercas) + 1),
    cargaPorColuna: ((a.pesoCobertura + a.sobrecarga) * (L * W) / 1e6) / Math.max(1, colunas),
  };
}

/** Avisos do autoportante: coluna com a carga do telhado, vento e travamentos (pré-dimensionamento). */
function avisosAutoportante(cfg: RackConfig): Aviso[] {
  const c = coberturaGeo(cfg);
  const a = cfg.autoportante;
  const avisos: Aviso[] = [];
  // coluna com a carga do telhado: um "nível" a mais no topo com a carga da cobertura na coluna
  const topo: Plano = { id: 'cobertura', altura: c.alturaBeiral, carga: 2 * c.cargaPorColuna, longarinaId: cfg.planos[0]?.longarinaId ?? 'LC120', espessura: cfg.planos[0]?.espessura ?? 1.5, picking: false };
  const comTelhado = verificarColuna({ ...cfg, dimensoes: { ...cfg.dimensoes, altura: c.alturaBeiral }, planos: [...cfg.planos, topo] });
  if (!comTelhado.ok) avisos.push({ nivel: 'erro', texto: `Autoportante: com a cobertura (≈ ${Math.round(c.cargaPorColuna)} kg por coluna) a coluna fica com ${(comTelhado.aproveitamento * 100).toFixed(0)}% de aproveitamento.` });
  const forcaVento = (a.vento * (c.areaLateral / 2)) / 1000; // t numa fachada longa
  avisos.push({
    nivel: 'alerta',
    texto: `Autoportante: vento de ${a.vento} kg/m² dá ≈ ${forcaVento.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} t na fachada lateral. Contraventamentos, fundações e a verificação ao vento (NBR 6123) são do projeto executivo.`,
  });
  if (c.alturaBeiral > 15000) avisos.push({ nivel: 'alerta', texto: 'Autoportante acima de 15 m: confirme coluna, aço e o catálogo do fabricante (o catálogo embutido é de exemplo).' });
  return avisos;
}

export function verificar(cfg: RackConfig): Verificacao {
  const r = verificarSemCobertura(cfg);
  if (cfg.produto !== 'autoportante') return r;
  const avisos = [...r.avisos, ...avisosAutoportante(cfg)];
  return { ...r, avisos, ok: !avisos.some((a) => a.nivel === 'erro') };
}

function verificarSemCobertura(cfg: RackConfig): Verificacao {
  if (!cfg.conjuntos.length) return { ...verificarBase(cfg), conjuntos: [] };
  // níveis padrão: só valem os avisos se algum bloco os usa
  const padrao = recorte(cfg, null);
  const base = verificarBase(padrao ?? { ...cfg, conjuntos: [] });
  const avisos = padrao ? [...base.avisos] : [];
  const conjuntos: Verificacao['conjuntos'] = [];
  for (const c of cfg.conjuntos) {
    const parte = recorte(cfg, c.id);
    if (!parte) continue;
    const r = verificarBase(parte);
    conjuntos.push({ id: c.id, nome: c.nome, planos: r.planos, coluna: r.coluna });
    for (const a of r.avisos) if (!avisos.some((x) => x.texto === a.texto)) avisos.push({ nivel: a.nivel, texto: `[${c.nome}] ${a.texto}` });
  }
  return { planos: base.planos, coluna: base.coluna, avisos, ok: !avisos.some((a) => a.nivel === 'erro'), conjuntos };
}

// ---------------------------------------------------------------- Acessórios

/** Caixa alinhada aos eixos, em mm, no sistema do layout (x ao longo da fileira, y altura, z profundidade): centro e tamanho. */
export interface Caixa {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
}

export interface Acessorios {
  protetores: Caixa[];
  guardRails: Caixa[];
  limitadores: Caixa[];
  travSuperiores: Caixa[];
  telas: Caixa[];
  /** Área estimada de tela (m²): fundo dos blocos das duas pontas */
  telaM2: number;
  /** Travamentos em X no fundo de módulos (ajuste por módulo): vão de x0 a x1, na face z, até a altura h */
  travX: { x0: number; x1: number; z: number; y0: number; y1: number }[];
  /** Pisos dos níveis (bandejas e OSB) de módulos ajustados */
  pisos: (Caixa & { tipo: PisoNivel })[];
  /** Telas de fundo de módulos ajustados, por tipo (m²) */
  telasModulo: { nylon: number; metalica: number };
}

/** Lados da fileira que dão para um corredor (por onde a empilhadeira acessa). */
function facesDeAcesso(f: Fileira, totalBlocos: number): ('ini' | 'fim')[] {
  if (f.dupla) return [f.primeiraDoBloco ? 'ini' : 'fim'];
  const faces: ('ini' | 'fim')[] = [];
  if (f.bloco > 0) faces.push('ini');
  if (f.bloco < totalBlocos - 1) faces.push('fim');
  return faces.length ? faces : ['fim'];
}

/**
 * Liga/desliga de um acessório num quadro: os ajustes dos módulos vizinhos (que o quadro segura)
 * mandam; ligado vence desligado; sem ajuste, vale o do projeto.
 */
function noQuadro(vaos: VaoGeo[], q: number, campo: 'protetor' | 'travSuperior', projeto: boolean): boolean {
  const valores = [vaos[q - 1], vaos[q]].map((v) => v?.ajuste?.[campo] ?? null).filter((x): x is boolean => x !== null);
  if (valores.includes(true)) return true;
  if (valores.includes(false)) return false;
  return projeto;
}

/**
 * Posição dos acessórios ligados nas etapas "Colunas" e "Checklist" e nos ajustes de cada módulo:
 * protetor de coluna + guard rail, limitador de fundo, travamento superior, telas, travamento em X e pisos.
 */
export function acessorios(cfg: RackConfig): Acessorios {
  const g = geometria(cfg);
  const { altura: H, profundidade: prof } = cfg.dimensoes;
  const a: Acessorios = { protetores: [], guardRails: [], limitadores: [], travSuperiores: [], telas: [], telaM2: 0, travX: [], pisos: [], telasModulo: { nylon: 0, metalica: 0 } };
  const n = g.blocos.length;

  for (const f of g.fileiras) {
    const faces = facesDeAcesso(f, n);
    for (const face of faces)
      f.quadrosX.forEach((qx, q) => {
        if (noQuadro(f.vaos, q, 'protetor', cfg.checklist.protetorGuardRail))
          a.protetores.push({ x: qx + g.colB / 2, y: 200, z: face === 'ini' ? f.z0 - 110 : f.z0 + prof + 110, sx: g.colB + 60, sy: 400, sz: 100 });
      });

    // o limitador fica no fundo: só existe quando a fileira é acessada por um lado só
    if (cfg.estrutura.limitadorFundo && faces.length === 1) {
      const z = faces[0] === 'ini' ? f.z0 + prof - 20 : f.z0 + 20;
      for (const v of f.vaos) for (const p of planosDoVao(cfg, v)) a.limitadores.push({ x: v.x + v.largura / 2, y: p.altura + 150, z, sx: v.largura, sy: 40, sz: 40 });
    }

    // piso dos níveis (bandejas e OSB), por posição, como as trocas de carga
    if (cfg.pisosNivel.length) {
      const blocoId = cfg.layout.blocos[f.bloco].id;
      for (const v of f.vaos)
        for (const p of planosDoVao(cfg, v)) {
          const tipo = pisoDaPosicao(cfg, blocoId, v.indice, p.id);
          if (tipo) a.pisos.push({ x: v.x + v.largura / 2, y: p.altura + 12, z: f.z0 + prof / 2, sx: v.largura - 20, sy: tipo === 'osb' ? 18 : 25, sz: prof + (tipo === 'osb' ? 0 : 40), tipo });
        }
    }

    // ajustes por módulo: fundo = lado oposto ao corredor
    const zFundo = faces.length === 1 && faces[0] === 'fim' ? f.z0 - 30 : f.z0 + prof + 30;
    for (const v of f.vaos) {
      const aj = v.ajuste;
      if (!aj) continue;
      if (aj.travX) a.travX.push({ x0: v.x, x1: v.x + v.largura, z: zFundo, y0: 150, y1: v.altura - 150 });
      if (aj.tela) {
        a.telas.push({ x: v.x + v.largura / 2, y: v.altura / 2, z: zFundo + (zFundo > f.z0 ? 15 : -15), sx: v.largura, sy: v.altura, sz: 10 });
        a.telasModulo[aj.tela] += (v.largura * v.altura) / 1e6;
      }
    }
  }
  a.telasModulo.nylon = Math.round(a.telasModulo.nylon * 10) / 10;
  a.telasModulo.metalica = Math.round(a.telasModulo.metalica * 10) / 10;

  g.blocos.forEach((b, i) => {
    if (cfg.checklist.protetorGuardRail)
      for (const x of [-250, b.comprimento + 250]) a.guardRails.push({ x, y: 250, z: b.z0 + b.prof / 2, sx: 80, sy: 400, sz: b.prof + 400 });

    // travamento superior: liga, por cima do corredor, os quadros alinhados de dois blocos vizinhos
    if (i < n - 1) {
      const deste = g.fileiras.find((f) => f.bloco === i)!;
      const proximo = g.fileiras.find((f) => f.bloco === i + 1)!;
      // regra da empresa: só a partir de uma altura e um a cada N quadros alinhados (as pontas sempre)
      const alinhados = deste.quadrosX.filter((qx) => proximo.quadrosX.includes(qx));
      const cada = Math.max(1, cfg.estrutura.travSuperiorACada);
      deste.quadrosX.forEach((qx, q) => {
        const qp = proximo.quadrosX.indexOf(qx);
        if (qp < 0) return;
        const k = alinhados.indexOf(qx);
        const naRegra = (k % cada === 0 || k === alinhados.length - 1) && Math.min(deste.alturasQuadros[q], proximo.alturasQuadros[qp]) >= cfg.estrutura.travSuperiorAlturaMin;
        // os módulos dos dois lados do corredor que este travamento liga: ligado vence desligado
        const valores = [deste.vaos[q - 1], deste.vaos[q], proximo.vaos[qp - 1], proximo.vaos[qp]]
          .map((v) => v?.ajuste?.travSuperior ?? null)
          .filter((x): x is boolean => x !== null);
        const liga = valores.includes(true) || (!valores.includes(false) && cfg.estrutura.travSuperior && naRegra);
        if (!liga) return;
        const h = Math.min(deste.alturasQuadros[q], proximo.alturasQuadros[qp]);
        a.travSuperiores.push({ x: qx + g.colB / 2, y: h - 60, z: b.z0 + b.prof + b.corredorApos / 2, sx: 60, sy: 60, sz: b.corredorApos });
      });
    }
  });

  if (cfg.checklist.tela !== 'nao') {
    const [primeiro, ultimo] = [g.blocos[0], g.blocos[n - 1]];
    a.telas.push({ x: primeiro.comprimento / 2, y: H / 2, z: -40, sx: primeiro.comprimento, sy: H, sz: 10 });
    a.telas.push({ x: ultimo.comprimento / 2, y: H / 2, z: g.larguraTotal + 40, sx: ultimo.comprimento, sy: H, sz: 10 });
    a.telaM2 = Math.round(((primeiro.comprimento + ultimo.comprimento) * H) / 1e6);
  }
  return a;
}

// ---------------------------------------------------------------- Quantitativos

export interface ItemQuantitativo {
  item: string;
  descricao: string;
  quantidade: number;
  unidade: 'un' | 'm²' | 'm';
  /** Preço que vale para o item no orçamento (null = sem preço próprio) */
  chave: ChavePreco | null;
  /** Peso total do item (kg), para os cotados por kg */
  pesoKg?: number;
}

export interface Quantitativos {
  fileiras: number;
  modulosTotal: number;
  posicoesPalete: number;
  /** Carga total armazenada nas longarinas (kg) */
  cargaTotal: number;
  /** Peso estimado de aço de colunas e longarinas (kg) */
  pesoAco: number;
  /** Módulos túnel e especiais (contados por fileira) */
  tuneis: number;
  especiais: number;
  itens: ItemQuantitativo[];
}

export function quantitativos(cfg: RackConfig): Quantitativos {
  const g = geometria(cfg);
  const pc = perfilColuna(cfg.coluna.perfilId);
  const { altura, profundidade } = cfg.dimensoes;
  const fileiras = g.fileiras.length;
  const modulosTotal = g.fileiras.reduce((s, f) => s + f.modulos, 0);
  const quadros = g.fileiras.reduce((s, f) => s + f.modulos + 1, 0);
  const colunas = quadros * 2;
  const vaos = g.fileiras.flatMap((f) => f.vaos);
  // quadros por altura (um módulo ajustado pode ter colunas mais altas ou mais baixas)
  const alturas = g.fileiras.flatMap((f) => f.alturasQuadros);
  const porAltura = new Map<number, number>();
  for (const h of alturas) porAltura.set(h, (porAltura.get(h) ?? 0) + 1);
  const pesoColunas = alturas.reduce((s, h) => s + 2 * areaColuna(pc, cfg.coluna.espessura) * h * DENSIDADE_ACO, 0);
  const diagonais = alturas.reduce((s, h) => s + Math.max(1, Math.round((h - 300) / cfg.coluna.passoTravamento)), 0);
  const alturasOrdem = [...porAltura.keys()].sort((x, y) => y - x);

  const itens: ItemQuantitativo[] = [
    ...alturasOrdem.map((h): ItemQuantitativo => ({ item: 'Quadro (lateral)', descricao: `${h} × ${profundidade} mm`, quantidade: porAltura.get(h)!, unidade: 'un', chave: null })),
    { item: 'Coluna', descricao: `${codigoColuna(cfg.coluna.perfilId, cfg.coluna.espessura)} · ${cfg.coluna.acoId}${alturasOrdem.length > 1 ? ` · ${alturasOrdem.map((h) => `${porAltura.get(h)! * 2}× ${h}`).join(' + ')} mm` : ''}`, quantidade: colunas, unidade: 'un', chave: 'colunaKg', pesoKg: pesoColunas },
    { item: 'Travessa horizontal', descricao: cfg.estrutura.travessa, quantidade: quadros * 2, unidade: 'un', chave: 'travessa' },
    { item: 'Diagonal', descricao: `${cfg.estrutura.travessa} · passo ${cfg.coluna.passoTravamento} mm`, quantidade: diagonais, unidade: 'un', chave: 'diagonal' },
    { item: 'Sapata', descricao: cfg.estrutura.sapata, quantidade: colunas, unidade: 'un', chave: 'sapata' },
    { item: 'Chumbador', descricao: '', quantidade: colunas * 2, unidade: 'un', chave: 'chumbador' },
  ];

  let pesoAco = pesoColunas;
  const grupos = new Map<string, { quantidade: number; pesoKg: number }>();
  let posicoesPalete = 0;
  let cargaTotal = 0;
  for (const v of vaos) {
    const planos = planosDoVao(cfg, v);
    posicoesPalete += (planos.length + (pisoNoVao(cfg, v) ? 1 : 0)) * v.paletes;
    for (const p of planos) {
      const chave = `${codigoLongarina(p.longarinaId, p.espessura)} · L ${v.largura} mm`;
      const peso = 2 * areaLongarina(perfilLongarina(p.longarinaId), p.espessura) * v.largura * DENSIDADE_ACO;
      const grupo = grupos.get(chave) ?? { quantidade: 0, pesoKg: 0 };
      grupos.set(chave, { quantidade: grupo.quantidade + 2, pesoKg: grupo.pesoKg + peso });
      pesoAco += peso;
      cargaTotal += (p.carga * v.paletes) / cfg.palete.porNivel;
    }
  }
  for (const [descricao, grupo] of grupos) itens.push({ item: 'Longarina', descricao, ...grupo, unidade: 'un', chave: 'longarinaKg' });

  const distanciadores = g.blocos.reduce((s, b) => s + (b.dupla ? (b.modulos + 1) * cfg.estrutura.distanciadoresAltura : 0), 0);
  if (distanciadores) itens.push({ item: 'Distanciador', descricao: `${cfg.layout.espacador} mm`, quantidade: distanciadores, unidade: 'un', chave: 'distanciador' });

  const ac = acessorios(cfg);
  if (ac.protetores.length) itens.push({ item: 'Protetor de coluna', descricao: 'Colunas voltadas para corredor', quantidade: ac.protetores.length, unidade: 'un', chave: 'protetor' });
  if (ac.guardRails.length) itens.push({ item: 'Guard rail', descricao: 'Pontas dos blocos', quantidade: ac.guardRails.length, unidade: 'un', chave: 'guardRail' });
  if (ac.limitadores.length) itens.push({ item: 'Limitador de fundo', descricao: 'Um por vão e nível', quantidade: ac.limitadores.length, unidade: 'un', chave: 'limitador' });
  if (ac.travSuperiores.length) itens.push({ item: 'Travamento superior', descricao: 'Sobre os corredores', quantidade: ac.travSuperiores.length, unidade: 'un', chave: 'travSuperior' });
  // ajustes por módulo
  if (ac.travX.length) itens.push({ item: 'Travamento em X', descricao: 'Fundo do módulo (par de diagonais)', quantidade: ac.travX.length, unidade: 'un', chave: 'travX' });
  for (const [tipo, nome, chave] of [
    ['aramado', 'Bandeja aramada', 'bandejaAramada'],
    ['metalico', 'Bandeja metálica', 'bandejaMetalica'],
  ] as const) {
    const lista = ac.pisos.filter((p) => p.tipo === tipo);
    if (lista.length) itens.push({ item: nome, descricao: `${profundidade} mm de profundidade · uma por nível de módulo`, quantidade: lista.length, unidade: 'un', chave });
  }
  const osb = ac.pisos.filter((p) => p.tipo === 'osb').reduce((s, p) => s + (p.sx * p.sz) / 1e6, 0);
  if (osb) itens.push({ item: 'Chapa de OSB', descricao: '18 mm sobre as longarinas', quantidade: Math.round(osb * 10) / 10, unidade: 'm²', chave: 'osbM2' });
  if (ac.telasModulo.nylon) itens.push({ item: 'Tela de fundo (módulos)', descricao: 'Nylon', quantidade: ac.telasModulo.nylon, unidade: 'm²', chave: 'telaM2' });
  if (ac.telasModulo.metalica) itens.push({ item: 'Tela de fundo (módulos)', descricao: 'Metálica', quantidade: ac.telasModulo.metalica, unidade: 'm²', chave: 'telaM2' });

  if (cfg.produto === 'autoportante') {
    const c = coberturaGeo(cfg);
    const L = c.x1 - c.x0;
    itens.push(
      { item: 'Telha da cobertura', descricao: `${cfg.autoportante.telhado === 'duasAguas' ? 'Duas águas' : 'Uma água'}, ${cfg.autoportante.inclinacao}%`, quantidade: Math.round(c.areaCobertura), unidade: 'm²', chave: 'telhaM2' },
      { item: 'Terça', descricao: `${Math.round(L)} mm, a cada ${cfg.autoportante.passoTercas} mm`, quantidade: c.tercas, unidade: 'un', chave: 'terca' },
      { item: 'Contraventamento da cobertura', descricao: 'X nos vãos das pontas, em cada água', quantidade: 2 * (cfg.autoportante.telhado === 'duasAguas' ? 2 : 1), unidade: 'un', chave: 'travX' },
    );
    if (c.areaLateral) itens.push({ item: 'Fechamento lateral', descricao: 'Telha nas fachadas longas', quantidade: Math.round(c.areaLateral), unidade: 'm²', chave: 'telhaM2' });
    if (c.areaFrontal) itens.push({ item: 'Fechamento frontal', descricao: 'Frente e fundo, até a cumeeira', quantidade: Math.round(c.areaFrontal), unidade: 'm²', chave: 'telhaM2' });
  }

  if (cfg.checklist.tela !== 'nao') {
    const informada = cfg.checklist.telaM2 > 0;
    itens.push({
      item: 'Tela de fechamento',
      descricao: `${cfg.checklist.tela === 'nylon' ? 'Nylon' : 'Metálica'}${informada ? '' : ' (área estimada)'}`,
      quantidade: informada ? cfg.checklist.telaM2 : ac.telaM2,
      unidade: 'm²',
      chave: 'telaM2',
    });
  }

  return {
    fileiras,
    modulosTotal,
    posicoesPalete,
    cargaTotal: Math.round(cargaTotal),
    tuneis: vaos.filter((v) => v.tipo === 'tunel').length,
    especiais: vaos.filter((v) => v.tipo === 'especial').length,
    pesoAco: Math.round(pesoAco),
    itens,
  };
}

// ---------------------------------------------------------------- Orçamento

export interface LinhaOrcamento {
  item: string;
  /** Quantidade que multiplica o preço: kg para colunas e longarinas, unidades ou m² para o resto */
  base: number;
  unidade: string;
  unitario: number;
  total: number;
}

/** Orçamento estimado: quantitativos × preços unitários do projeto. Itens sem preço entram com total zero. */
export function orcamento(cfg: RackConfig): { linhas: LinhaOrcamento[]; total: number } {
  return orcamentoDe(cfg, quantitativos(cfg).itens);
}

/**
 * Orçamento de uma lista de itens (de qualquer produto). `comSemPreco`: também os itens sem preço cadastrável
 * (entram com total zero, para aparecer na proposta).
 */
export function orcamentoDe(cfg: RackConfig, itens: ItemQuantitativo[], comSemPreco = false): { linhas: LinhaOrcamento[]; total: number } {
  const linhas: LinhaOrcamento[] = [];
  for (const it of itens) {
    if (!it.chave) {
      if (comSemPreco) linhas.push({ item: it.descricao ? `${it.item} — ${it.descricao}` : it.item, base: it.quantidade, unidade: it.unidade, unitario: 0, total: 0 });
      continue;
    }
    const porKg = it.chave === 'colunaKg' || it.chave === 'longarinaKg';
    const base = porKg ? (it.pesoKg ?? 0) : it.quantidade;
    const unitario = cfg.precos[it.chave] ?? 0;
    linhas.push({ item: it.descricao && it.item === 'Longarina' ? `Longarina ${it.descricao}` : it.item, base, unidade: porKg ? 'kg' : it.unidade, unitario, total: Math.round(base * unitario * 100) / 100 });
  }
  return { linhas, total: Math.round(linhas.reduce((s, l) => s + l.total, 0) * 100) / 100 };
}

/** Níveis com carga de um módulo, de baixo para cima, com o nome usado na tela ("Piso", "Nível 3"). */
export function niveisDoModulo(cfg: RackConfig, bloco: number, mod: number): { id: string; nome: string; altura: number }[] {
  const v = geometria(cfg)
    .fileiras.find((f) => f.bloco === bloco)
    ?.vaos.find((x) => x.indice === mod);
  if (!v || !v.paletes) return [];
  const doBloco = planosBaseDoVao(cfg, v);
  return [
    ...(pisoNoVao(cfg, v) ? [{ id: 'piso', nome: 'Piso', altura: 0 }] : []),
    ...planosDoVao(cfg, v).map((p) => ({ id: p.id, nome: `Nível ${doBloco.indexOf(p) + 1}`, altura: p.altura })),
  ];
}
