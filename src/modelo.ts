// Modelo de dados do configurador. É um JSON puro (medidas em mm, cargas em kg),
// pensado para mapear 1:1 em um DTO C# no ABP (ex.: RackConfigDto).
// Reúne tudo o que os dois documentos de saída precisam: o checklist (Word) e a
// ficha de dimensionamento (Excel).

import { ACOS, PERFIS_ANTIGOS, PRECOS_PADRAO, PERFIS_COLUNA, PERFIS_LONGARINA, SAPATAS, TRAVESSAS, perfilColuna, perfilLongarina } from './catalogo.ts';

export interface Plano {
  id: string;
  /** Cota do topo da longarina em relação ao piso (mm) */
  altura: number;
  /** Carga do nível por par de longarinas (kg) */
  carga: number;
  longarinaId: string;
  /** Espessura da chapa da longarina (mm) */
  espessura: number;
  picking: boolean;
}

export type TipoBloco = 'simples' | 'dupla';

/** Bloco de estrutura entre corredores: 1 fileira (simples) ou 2 costas com costas (dupla). */
export type TipoModulo = 'normal' | 'tunel' | 'especial';

/** Módulo que foge do padrão dentro de um bloco. Em bloco duplo vale para as duas fileiras. */
export interface ModuloEspecial {
  /** Posição do módulo na fileira (0 = primeiro) */
  indice: number;
  /** tunel: sem os níveis de baixo, para passagem. especial: vão com largura própria. */
  tipo: 'tunel' | 'especial';
  /** Largura do vão (mm); só vale para o tipo especial */
  vao: number;
  /** Especial sem longarinas nem paletes (vão livre para pilar, hidrante etc.) */
  semCarga: boolean;
  obs: string;
  /** Níveis próprios deste módulo (um conjunto de níveis); null = os do bloco */
  conjuntoId?: string | null;
}

export interface Bloco {
  id: string;
  tipo: TipoBloco;
  /** Módulos (vãos) por fileira deste bloco */
  modulos: number;
  especiais: ModuloEspecial[];
  /** Corredor entre este bloco e o seguinte (mm); null usa o corredor padrão do projeto */
  corredorApos: number | null;
  /** Conjunto de níveis usado pelo bloco; vazio = níveis padrão do projeto */
  conjuntoId?: string | null;
}

/** Conjunto alternativo de níveis (ex.: um bloco de picking mais baixo). */
/** Piso dos níveis de um módulo: bandeja aramada, bandeja metálica ou chapa de OSB */
export type PisoNivel = 'aramado' | 'metalico' | 'osb';
export const PISOS_NIVEL: [PisoNivel, string][] = [
  ['aramado', 'Bandeja aramada'],
  ['metalico', 'Bandeja metálica'],
  ['osb', 'Chapa de OSB'],
];

/**
 * Ajustes de um módulo só (cliente que quer cada detalhe): altura das colunas dele, travamentos e
 * acessórios. Vale para as duas fileiras de um bloco duplo. Um ajuste vazio é removido.
 */
export interface AjusteModulo {
  blocoId: string;
  mod: number;
  /** Altura das colunas deste módulo (mm); null = a do projeto */
  altura: number | null;
  /** Travamento em X no fundo do módulo (contraventamento longitudinal) */
  travX: boolean;
  /** Travamento superior por cima do corredor nos quadros deste módulo; null = segue o projeto */
  travSuperior: boolean | null;
  /** Protetores nas colunas deste módulo (lado do corredor); null = segue o projeto */
  protetor: boolean | null;
  /** Tela de fundo só neste módulo */
  tela: 'nylon' | 'metalica' | null;
}

/**
 * Piso (bandeja ou OSB) trocado numa parte do projeto, como as trocas de carga: vale a regra mais
 * específica (módulo + nível > módulo > nível no bloco > bloco). 'nenhum' tira o piso.
 */
export interface TrocaPiso {
  blocoId: string;
  mod: number | null;
  nivel: string | null;
  tipo: PisoNivel | 'nenhum';
}

/** A troca mais específica que vale para a posição (bloco, módulo, nível). */
function maisEspecifica<T extends { blocoId: string; mod: number | null; nivel: string | null }>(lista: T[], blocoId: string, mod: number, nivel: string): T | null {
  const t = lista.filter((x) => x.blocoId === blocoId);
  return (
    t.find((x) => x.mod === mod && x.nivel === nivel) ??
    t.find((x) => x.mod === mod && x.nivel === null) ??
    t.find((x) => x.mod === null && x.nivel === nivel) ??
    t.find((x) => x.mod === null && x.nivel === null) ??
    null
  );
}

/** Piso do nível `nivel` (id do plano) do módulo, ou null se for só longarina. */
export function pisoDaPosicao(cfg: RackConfig, blocoId: string, mod: number, nivel: string): PisoNivel | null {
  const t = maisEspecifica(cfg.pisosNivel, blocoId, mod, nivel)?.tipo ?? 'nenhum';
  return t === 'nenhum' ? null : t;
}

/** Troca o piso no alcance escolhido (as mesmas opções das cargas), a partir da posição clicada. */
export function trocarPiso(cfg: RackConfig, alcance: AlcanceCarga, blocoId: string, mod: number, nivel: string, tipo: PisoNivel | 'nenhum'): void {
  const fica = (t: TrocaPiso): boolean => {
    switch (alcance) {
      case 'projeto':
        return false;
      case 'bloco':
        return t.blocoId !== blocoId;
      case 'nivelBloco':
        return !(t.blocoId === blocoId && t.nivel === nivel);
      case 'modulo':
        return !(t.blocoId === blocoId && t.mod === mod);
      case 'posicao':
        return !(t.blocoId === blocoId && t.mod === mod && t.nivel === nivel);
    }
  };
  cfg.pisosNivel = cfg.pisosNivel.filter(fica);
  if (alcance === 'projeto') {
    if (tipo !== 'nenhum') cfg.pisosNivel = cfg.layout.blocos.map((b) => ({ blocoId: b.id, mod: null, nivel: null, tipo }));
    return;
  }
  cfg.pisosNivel.push({ blocoId, mod: alcance === 'posicao' || alcance === 'modulo' ? mod : null, nivel: alcance === 'posicao' || alcance === 'nivelBloco' ? nivel : null, tipo });
  // 'nenhum' que não contraria nada mais geral é desnecessário
  cfg.pisosNivel = cfg.pisosNivel.filter((t, i, l) => t.tipo !== 'nenhum' || l.some((o, j) => j !== i && o.tipo !== 'nenhum' && o.blocoId === t.blocoId));
}

/** Módulos (bloco, módulo) que um alcance cobre, a partir do módulo clicado (para os acessórios de módulo). */
export function modulosDoAlcance(cfg: RackConfig, alcance: AlcanceCarga, bloco: number, mod: number): { bloco: number; mod: number }[] {
  if (alcance === 'posicao' || alcance === 'modulo') return [{ bloco, mod }];
  const blocos = alcance === 'projeto' ? cfg.layout.blocos.map((_, i) => i) : [bloco];
  return blocos.flatMap((b) => Array.from({ length: cfg.layout.blocos[b].modulos }, (_, m) => ({ bloco: b, mod: m })));
}

export const ajusteVazio = (blocoId: string, mod: number): AjusteModulo => ({ blocoId, mod, altura: null, travX: false, travSuperior: null, protetor: null, tela: null });

/** O ajuste não muda nada? */
export const ajusteSemEfeito = (a: AjusteModulo): boolean => a.altura === null && !a.travX && a.travSuperior === null && a.protetor === null && a.tela === null;

/** Ajuste de um módulo (ou null). */
export const ajusteDe = (cfg: RackConfig, blocoId: string, mod: number): AjusteModulo | null => cfg.ajustes.find((a) => a.blocoId === blocoId && a.mod === mod) ?? null;

/** Muda o ajuste de um módulo (cria se não existir; remove se ficar sem efeito). */
export function ajustarModulo(cfg: RackConfig, blocoId: string, mod: number, fn: (a: AjusteModulo) => void): void {
  let a = ajusteDe(cfg, blocoId, mod);
  if (!a) {
    a = ajusteVazio(blocoId, mod);
    cfg.ajustes.push(a);
  }
  fn(a);
  if (a.altura !== null) a.altura = Math.round(Math.max(LIMITES.altura[0], Math.min(LIMITES.altura[1], a.altura)));
  if (a.altura === cfg.dimensoes.altura) a.altura = null;
  cfg.ajustes = cfg.ajustes.filter((x) => !ajusteSemEfeito(x));
}

/** Produtos que o configurador dimensiona */
export type Produto = 'portaPaletes' | 'driveIn' | 'dinamico' | 'pushBack' | 'autoportante' | 'mezanino';

/** Mezanino: plataforma com pilares, vigas principais e secundárias, piso e acessórios. */
export type PisoMezanino = 'chapaXadrez' | 'grade' | 'osb' | 'madeira';
export const PISOS_MEZANINO: { id: PisoMezanino; nome: string; peso: number; vaoMax: number }[] = [
  { id: 'chapaXadrez', nome: 'Chapa xadrez 4,75 mm', peso: 40, vaoMax: 1000 },
  { id: 'grade', nome: 'Grade de piso (grating)', peso: 30, vaoMax: 1200 },
  { id: 'osb', nome: 'OSB 25 mm', peso: 16, vaoMax: 600 },
  { id: 'madeira', nome: 'Painel de madeira 40 mm', peso: 28, vaoMax: 1250 },
];

export interface ConfigMezanino {
  comprimento: number;
  largura: number;
  /** Altura do piso acabado (mm) */
  altura: number;
  /** Sobrecarga de uso (kg/m²) */
  carga: number;
  /** Vão máximo entre pilares em cada direção (mm) */
  vaoX: number;
  vaoZ: number;
  /** Distância entre vigas secundárias (mm) */
  passoSecundarias: number;
  piso: PisoMezanino;
  pilar: string;
  vigaPrincipal: string;
  vigaSecundaria: string;
  escadas: number;
  portoesPalete: number;
  guardaCorpo: boolean;
}

export const mezaninoPadrao = (): ConfigMezanino => ({
  comprimento: 12000,
  largura: 8000,
  altura: 3000,
  carga: 500,
  vaoX: 4000,
  vaoZ: 4000,
  passoSecundarias: 1000,
  piso: 'chapaXadrez',
  pilar: 'TQ120',
  vigaPrincipal: 'W250',
  vigaSecundaria: 'UE250',
  escadas: 1,
  portoesPalete: 1,
  guardaCorpo: true,
});

export const LIMITES_MEZANINO = {
  comprimento: [2000, 100000],
  largura: [2000, 60000],
  altura: [2000, 8000],
  carga: [150, 2000],
  vao: [1500, 8000],
  passoSecundarias: [400, 2000],
  escadas: [0, 10],
  portoes: [0, 10],
} as const;

function lerMezanino(e: any): ConfigMezanino {
  const p = mezaninoPadrao();
  const L = LIMITES_MEZANINO;
  const lim = (v: unknown, padrao: number, [min, max]: readonly [number, number]) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.min(max, Math.max(min, v))) : padrao);
  const txtId = (v: unknown, padrao: string) => (typeof v === 'string' && v ? v.slice(0, 20) : padrao);
  return {
    comprimento: lim(e?.comprimento, p.comprimento, L.comprimento),
    largura: lim(e?.largura, p.largura, L.largura),
    altura: lim(e?.altura, p.altura, L.altura),
    carga: lim(e?.carga, p.carga, L.carga),
    vaoX: lim(e?.vaoX, p.vaoX, L.vao),
    vaoZ: lim(e?.vaoZ, p.vaoZ, L.vao),
    passoSecundarias: lim(e?.passoSecundarias, p.passoSecundarias, L.passoSecundarias),
    piso: PISOS_MEZANINO.some((x) => x.id === e?.piso) ? e.piso : p.piso,
    pilar: txtId(e?.pilar, p.pilar),
    vigaPrincipal: txtId(e?.vigaPrincipal, p.vigaPrincipal),
    vigaSecundaria: txtId(e?.vigaSecundaria, p.vigaSecundaria),
    escadas: lim(e?.escadas, p.escadas, L.escadas),
    portoesPalete: lim(e?.portoesPalete, p.portoesPalete, L.portoes),
    guardaCorpo: typeof e?.guardaCorpo === 'boolean' ? e.guardaCorpo : p.guardaCorpo,
  };
}

/** O produto usa o porta-paletes (layout, níveis, tipos de módulo…)? O autoportante é um porta-paletes com cobertura. */
export const baseadoEmPortaPaletes = (cfg: { produto: Produto }): boolean => cfg.produto === 'portaPaletes' || cfg.produto === 'autoportante';

/** Autoportante: a estrutura porta-paletes segura a cobertura e o fechamento (sem prédio à parte). */
export interface ConfigAutoportante {
  telhado: 'duasAguas' | 'umaAgua';
  /** Inclinação do telhado (%) */
  inclinacao: number;
  /** Beiral além da estrutura (mm) */
  beiral: number;
  /** Peso próprio da cobertura com as terças (kg/m²) */
  pesoCobertura: number;
  /** Sobrecarga na cobertura (kg/m², manutenção etc.) */
  sobrecarga: number;
  /** Pressão de vento de cálculo, simplificada (kg/m²) */
  vento: number;
  /** Distância entre terças (mm) */
  passoTercas: number;
  fechamentoLateral: boolean;
  fechamentoFrontal: boolean;
}

export const autoportantePadrao = (): ConfigAutoportante => ({ telhado: 'duasAguas', inclinacao: 5, beiral: 500, pesoCobertura: 15, sobrecarga: 25, vento: 60, passoTercas: 1800, fechamentoLateral: true, fechamentoFrontal: true });

function lerAutoportante(e: any): ConfigAutoportante {
  const p = autoportantePadrao();
  const lim = (v: unknown, padrao: number, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v * 10) / 10)) : padrao);
  return {
    telhado: e?.telhado === 'umaAgua' ? 'umaAgua' : 'duasAguas',
    inclinacao: lim(e?.inclinacao, p.inclinacao, 2, 30),
    beiral: lim(e?.beiral, p.beiral, 0, 2000),
    pesoCobertura: lim(e?.pesoCobertura, p.pesoCobertura, 5, 60),
    sobrecarga: lim(e?.sobrecarga, p.sobrecarga, 0, 100),
    vento: lim(e?.vento, p.vento, 0, 200),
    passoTercas: lim(e?.passoTercas, p.passoTercas, 800, 3000),
    fechamentoLateral: typeof e?.fechamentoLateral === 'boolean' ? e.fechamentoLateral : p.fechamentoLateral,
    fechamentoFrontal: typeof e?.fechamentoFrontal === 'boolean' ? e.fechamentoFrontal : p.fechamentoFrontal,
  };
}
export const PRODUTOS: [Produto | 'dinamico' | 'pushBack' | 'autoportante' | 'mezanino', string, boolean][] = [
  ['portaPaletes', 'Porta-paletes seletivo', true],
  ['driveIn', 'Drive-in / drive-through', true],
  ['dinamico', 'Dinâmico (fluxo por gravidade)', true],
  ['pushBack', 'Push back', true],
  ['autoportante', 'Autoportante', true],
  ['mezanino', 'Mezanino', true],
];

/**
 * Trilhos do drive-in (catálogo de EXEMPLO): capacidade por palete com quadros a cada 1.250 mm;
 * `aba` = quanto o trilho avança para dentro da rua a partir da face da coluna (mm)
 */
export const TRILHOS_DRIVEIN = [
  { id: 'C80', nome: 'Trilho C 80', capacidade: 1000, pesoM: 4.2, aba: 120 },
  { id: 'C100', nome: 'Trilho C 100', capacidade: 1400, pesoM: 5.3, aba: 135 },
  { id: 'OM100', nome: 'Trilho ômega 100', capacidade: 1800, pesoM: 6.1, aba: 150 },
] as const;
export type TrilhoDriveIn = (typeof TRILHOS_DRIVEIN)[number]['id'];

/** Drive-in (entrada por um lado) ou drive-through (entrada pelos dois lados) */
export interface ConfigDriveIn {
  tipo: 'driveIn' | 'driveThrough';
  /** Número de ruas (lado a lado) */
  ruas: number;
  /** Paletes por rua, em profundidade */
  profundidadePaletes: number;
  /** Largura livre entre colunas da rua (mm) */
  vaoRua: number;
  /** Distância entre quadros ao longo da rua (mm) */
  passoProfundidade: number;
  /** Altura das colunas (mm) */
  altura: number;
  /** Topo do trilho de cada nível (mm), de baixo para cima */
  niveis: { id: string; altura: number }[];
  /** Paletes também no piso */
  usarPiso: boolean;
  /** Peso de cada palete com a carga (kg) */
  cargaPalete: number;
  trilho: TrilhoDriveIn;
  /** Vigas de topo ligando as colunas por cima das ruas */
  vigasTopo: boolean;
  /** Contraventamento vertical no fundo (só no drive-in) */
  contraventamentoFundo: boolean;
}

export function driveInPadrao(): ConfigDriveIn {
  return {
    tipo: 'driveIn',
    ruas: 6,
    profundidadePaletes: 5,
    vaoRua: 1150,
    passoProfundidade: 1300,
    altura: 8000,
    niveis: [1900, 3800, 5700].map((altura) => ({ id: novoId(), altura })),
    usarPiso: true,
    cargaPalete: 1000,
    trilho: 'C100',
    vigasTopo: true,
    contraventamentoFundo: true,
  };
}

export const LIMITES_DRIVEIN = {
  ruas: [1, 60],
  profundidadePaletes: [2, 15],
  vaoRua: [900, 2200],
  passoProfundidade: [800, 2000],
  altura: [2500, 14000],
  nivel: [300, 13500],
  maxNiveis: 8,
  cargaPalete: [100, 2500],
} as const;

function lerDriveIn(e: any): ConfigDriveIn {
  const p = driveInPadrao();
  const L = LIMITES_DRIVEIN;
  const lim = (v: unknown, padrao: number, [min, max]: readonly [number, number]) => {
    const x = typeof v === 'number' && Number.isFinite(v) ? v : padrao;
    return Math.round(Math.min(max, Math.max(min, x)));
  };
  const niveis = (Array.isArray(e?.niveis) ? (e.niveis as any[]) : p.niveis)
    .slice(0, L.maxNiveis)
    .map((n) => ({ id: typeof n?.id === 'string' && n.id ? n.id : novoId(), altura: lim(n?.altura, 1500, L.nivel) }))
    .sort((a, b) => a.altura - b.altura);
  return {
    tipo: e?.tipo === 'driveThrough' ? 'driveThrough' : 'driveIn',
    ruas: lim(e?.ruas, p.ruas, L.ruas),
    profundidadePaletes: lim(e?.profundidadePaletes, p.profundidadePaletes, L.profundidadePaletes),
    vaoRua: lim(e?.vaoRua, p.vaoRua, L.vaoRua),
    passoProfundidade: lim(e?.passoProfundidade, p.passoProfundidade, L.passoProfundidade),
    altura: lim(e?.altura, p.altura, L.altura),
    niveis,
    usarPiso: typeof e?.usarPiso === 'boolean' ? e.usarPiso : p.usarPiso,
    cargaPalete: lim(e?.cargaPalete, p.cargaPalete, L.cargaPalete),
    trilho: TRILHOS_DRIVEIN.some((t) => t.id === e?.trilho) ? e.trilho : p.trilho,
    vigasTopo: typeof e?.vigasTopo === 'boolean' ? e.vigasTopo : p.vigasTopo,
    contraventamentoFundo: typeof e?.contraventamentoFundo === 'boolean' ? e.contraventamentoFundo : p.contraventamentoFundo,
  };
}

/**
 * Dinâmico e push back: canais inclinados em profundidade dentro de módulos de porta-paletes (quadros
 * enfileirados e longarinas em cada linha de quadros). Dinâmico: roletes, carrega de um lado e retira do
 * outro (FIFO). Push back: carrinhos sobre trilhos, um corredor só (LIFO).
 */
export interface ConfigFluxo {
  /** Módulos lado a lado */
  modulos: number;
  /** Canais (pistas) por módulo */
  canais: number;
  /** Paletes por canal, em profundidade */
  profundidadePaletes: number;
  /** Inclinação da pista (%) */
  inclinacao: number;
  /** Distância entre quadros ao longo da pista (mm) */
  passoProfundidade: number;
  /** Altura das colunas (mm) */
  altura: number;
  /** Altura da longarina no lado alto (entrada) de cada nível (mm) */
  niveis: { id: string; altura: number }[];
  cargaPalete: number;
  longarinaId: string;
  espessura: number;
}

export function fluxoPadrao(sistema: 'dinamico' | 'pushBack'): ConfigFluxo {
  return {
    modulos: 4,
    canais: 2,
    profundidadePaletes: sistema === 'dinamico' ? 6 : 4,
    inclinacao: sistema === 'dinamico' ? 4 : 3,
    passoProfundidade: 1500,
    altura: 7500,
    niveis: [550, 2600, 4650].map((altura) => ({ id: novoId(), altura })),
    cargaPalete: 1000,
    longarinaId: 'LC160',
    espessura: 2.25,
  };
}

export const LIMITES_FLUXO = {
  modulos: [1, 60],
  canais: [1, 4],
  profundidadePaletes: [2, 20],
  profundidadePushBack: [2, 6],
  inclinacao: [1, 8],
  passoProfundidade: [800, 2500],
  altura: [2500, 14000],
  nivel: [150, 13500],
  maxNiveis: 8,
  cargaPalete: [100, 2000],
} as const;

function lerFluxo(e: any, sistema: 'dinamico' | 'pushBack'): ConfigFluxo {
  const p = fluxoPadrao(sistema);
  const L = LIMITES_FLUXO;
  const lim = (v: unknown, padrao: number, [min, max]: readonly [number, number], inteiro = true) => {
    const x = typeof v === 'number' && Number.isFinite(v) ? v : padrao;
    const y = Math.min(max, Math.max(min, x));
    return inteiro ? Math.round(y) : Math.round(y * 10) / 10;
  };
  const niveis = (Array.isArray(e?.niveis) ? (e.niveis as any[]) : p.niveis)
    .slice(0, L.maxNiveis)
    .map((n) => ({ id: typeof n?.id === 'string' && n.id ? n.id : novoId(), altura: lim(n?.altura, 1500, L.nivel) }))
    .sort((a, b) => a.altura - b.altura);
  const longarinaId = PERFIS_LONGARINA.some((x) => x.id === e?.longarinaId) ? e.longarinaId : p.longarinaId;
  const esps = perfilLongarina(longarinaId).espessuras;
  return {
    modulos: lim(e?.modulos, p.modulos, L.modulos),
    canais: lim(e?.canais, p.canais, L.canais),
    profundidadePaletes: lim(e?.profundidadePaletes, p.profundidadePaletes, sistema === 'pushBack' ? L.profundidadePushBack : L.profundidadePaletes),
    inclinacao: lim(e?.inclinacao, p.inclinacao, L.inclinacao, false),
    passoProfundidade: lim(e?.passoProfundidade, p.passoProfundidade, L.passoProfundidade),
    altura: lim(e?.altura, p.altura, L.altura),
    niveis,
    cargaPalete: lim(e?.cargaPalete, p.cargaPalete, L.cargaPalete),
    longarinaId,
    espessura: esps.includes(e?.espessura) ? e.espessura : esps[0],
  };
}

export interface ConjuntoNiveis {
  id: string;
  nome: string;
  planos: Plano[];
}

/** Como a carga aparece no 3D (só visual; não muda o cálculo). */
export const TIPOS_CARGA = [
  ['caixas', 'Caixas de papelão com filme'],
  ['caixa', 'Bloco único (simples)'],
  ['sacaria', 'Sacaria'],
  ['tambores', 'Tambores'],
  ['ibc', 'Contêiner IBC'],
  ['bobinas', 'Bobinas'],
  ['misto', 'Misto (varia por posição)'],
] as const;
export type TipoCarga = (typeof TIPOS_CARGA)[number][0];
/** Carga de uma posição: um dos tipos, ou posição vazia (sem palete) */
export type CargaPosicao = TipoCarga | 'vazio';

/**
 * Carga trocada pelo usuário numa parte do projeto (só visual). Vale a regra mais específica:
 * módulo + nível > módulo inteiro > nível no bloco todo > bloco inteiro > padrão do projeto.
 */
export interface TrocaCarga {
  blocoId: string;
  /** Módulo (posição na fileira); null = todos os módulos do bloco */
  mod: number | null;
  /** 'piso' ou o id do nível; null = todos os níveis */
  nivel: string | null;
  tipo: CargaPosicao;
}

/** Onde aplicar uma troca de carga, do mais restrito ao mais amplo */
export const ALCANCES_CARGA = [
  ['posicao', 'Só este nível deste módulo'],
  ['modulo', 'Todos os níveis deste módulo'],
  ['nivelBloco', 'Este nível em todo o bloco'],
  ['bloco', 'O bloco inteiro'],
  ['projeto', 'O projeto todo'],
] as const;
export type AlcanceCarga = (typeof ALCANCES_CARGA)[number][0];

/** Troca que vale para uma posição, ou null se ela usa o padrão do projeto. */
export function trocaDaPosicao(cfg: RackConfig, blocoId: string, mod: number, nivel: string): TrocaCarga | null {
  const t = cfg.palete.trocas.filter((x) => x.blocoId === blocoId);
  return (
    t.find((x) => x.mod === mod && x.nivel === nivel) ??
    t.find((x) => x.mod === mod && x.nivel === null) ??
    t.find((x) => x.mod === null && x.nivel === nivel) ??
    t.find((x) => x.mod === null && x.nivel === null) ??
    null
  );
}

export const cargaDaPosicao = (cfg: RackConfig, blocoId: string, mod: number, nivel: string): CargaPosicao =>
  trocaDaPosicao(cfg, blocoId, mod, nivel)?.tipo ?? cfg.palete.tipoCarga;

/** Remove as trocas que o alcance cobre (as mais específicas dentro dele também). */
export function limparCarga(cfg: RackConfig, alcance: AlcanceCarga, blocoId: string, mod: number, nivel: string): void {
  const fica = (t: TrocaCarga): boolean => {
    switch (alcance) {
      case 'projeto':
        return false;
      case 'bloco':
        return t.blocoId !== blocoId;
      case 'nivelBloco':
        return !(t.blocoId === blocoId && t.nivel === nivel);
      case 'modulo':
        return !(t.blocoId === blocoId && t.mod === mod);
      case 'posicao':
        return !(t.blocoId === blocoId && t.mod === mod && t.nivel === nivel);
    }
  };
  cfg.palete.trocas = cfg.palete.trocas.filter(fica);
}

/** Troca a carga no alcance escolhido, a partir da posição clicada. */
export function trocarCarga(cfg: RackConfig, alcance: AlcanceCarga, blocoId: string, mod: number, nivel: string, tipo: CargaPosicao): void {
  limparCarga(cfg, alcance, blocoId, mod, nivel);
  if (alcance === 'projeto') {
    if (tipo !== 'vazio') cfg.palete.tipoCarga = tipo;
    else cfg.palete.trocas = cfg.layout.blocos.map((b) => ({ blocoId: b.id, mod: null, nivel: null, tipo }));
    return;
  }
  cfg.palete.trocas.push({
    blocoId,
    mod: alcance === 'posicao' || alcance === 'modulo' ? mod : null,
    nivel: alcance === 'posicao' || alcance === 'nivelBloco' ? nivel : null,
    tipo,
  });
}

/** Modelos prontos de galpão para a cena 3D: medidas, docas, picking e pilares. */
export const MODELOS_GALPAO = {
  pequeno: { nome: 'Galpão pequeno', comprimento: 30000, largura: 20000, peDireito: 9000, docas: 2, areaDocas: 9000, picking: true, larguraPicking: 6000, vaoPilares: 10000 },
  medio: { nome: 'Galpão médio', comprimento: 60000, largura: 36000, peDireito: 12000, docas: 4, areaDocas: 12000, picking: true, larguraPicking: 9000, vaoPilares: 12000 },
  cd: { nome: 'Centro de distribuição', comprimento: 120000, largura: 70000, peDireito: 14000, docas: 10, areaDocas: 18000, picking: true, larguraPicking: 14000, vaoPilares: 15000 },
} as const;
export type ModeloGalpao = keyof typeof MODELOS_GALPAO;

/** Itens que têm preço unitário no orçamento. Colunas e longarinas são cotadas por kg; o resto, por unidade. */
export const ITENS_PRECO = [
  ['colunaKg', 'Coluna (por kg)'],
  ['longarinaKg', 'Longarina (por kg)'],
  ['travessa', 'Travessa horizontal'],
  ['diagonal', 'Diagonal'],
  ['sapata', 'Sapata'],
  ['chumbador', 'Chumbador'],
  ['distanciador', 'Distanciador'],
  ['protetor', 'Protetor de coluna'],
  ['guardRail', 'Guard rail'],
  ['limitador', 'Limitador de fundo'],
  ['travSuperior', 'Travamento superior'],
  ['telaM2', 'Tela (por m²)'],
  ['travX', 'Travamento em X (par de diagonais)'],
  ['bandejaAramada', 'Bandeja aramada'],
  ['bandejaMetalica', 'Bandeja metálica'],
  ['osbM2', 'OSB (por m²)'],
  ['telhaM2', 'Telha / fechamento (por m²)'],
  ['terca', 'Terça'],
  ['braco', 'Braço do trilho (drive-in)'],
  ['guiaPiso', 'Guia de piso'],
  ['pistaRoletes', 'Pista de roletes'],
  ['freio', 'Rolete freio'],
  ['separador', 'Separador de saída'],
  ['guiaEntrada', 'Guia de entrada'],
  ['trilhoPushBack', 'Trilho do push back'],
  ['carrinho', 'Carrinho do push back'],
  ['batente', 'Batente frontal'],
  ['pisoM2', 'Piso do mezanino (por m²)'],
  ['escada', 'Escada'],
  ['portaoPalete', 'Portão de palete'],
] as const;
export type ChavePreco = (typeof ITENS_PRECO)[number][0];

export interface RackConfig {
  versao: 2;
  projeto: {
    nome: string;
    cliente: string;
    /** Data do checklist, AAAA-MM-DD */
    data: string;
    revisao: string;
  };
  layout: {
    blocos: Bloco[];
    corredor: number;
    /** Distância entre fileiras costas com costas */
    espacador: number;
    /** Altura livre de passagem nos módulos túnel (mm) */
    alturaTunel: number;
  };
  dimensoes: { altura: number; profundidade: number; vao: number };
  coluna: { perfilId: string; espessura: number; acoId: string; passoTravamento: number };
  /** Itens da ficha de dimensionamento que não entram no pré-cálculo */
  estrutura: {
    sapata: string;
    travessa: string;
    /** "Qtd. Travamento Altura" quando nda < 5 (nda = número de distanciadores em altura) */
    travamentoNdaMenor5: number;
    /** "Qtd. Travamento Altura" quando nda >= 5 */
    travamentoNdaMaior5: number;
    /** nda: número de distanciadores em altura */
    distanciadoresAltura: number;
    travSuperior: boolean;
    /** Só põe travamento superior em estrutura com colunas a partir desta altura (mm) */
    travSuperiorAlturaMin: number;
    /** Um travamento superior a cada N quadros (1 = em todos); as pontas do bloco sempre levam */
    travSuperiorACada: number;
    limitadorFundo: boolean;
  };
  longarinaAcoId: string;
  /** Níveis padrão do projeto */
  planos: Plano[];
  /** Conjuntos alternativos de níveis; cada bloco pode usar um deles */
  conjuntos: ConjuntoNiveis[];
  /** Ajustes de módulos sozinhos (altura, travamentos, acessórios) */
  ajustes: AjusteModulo[];
  /** Pisos dos níveis (bandejas, OSB) trocados por posição, módulo, nível ou bloco */
  pisosNivel: TrocaPiso[];
  /** Revisões guardadas (Rev. 0, 1, 2…), cada uma com uma cópia do projeto */
  revisoes: { numero: number; data: string; descricao: string; projeto: unknown }[];
  /** Produto do projeto (o porta-paletes usa o resto da configuração; os outros, a sua parte) */
  produto: Produto;
  driveIn: ConfigDriveIn;
  dinamico: ConfigFluxo;
  pushBack: ConfigFluxo;
  autoportante: ConfigAutoportante;
  mezanino: ConfigMezanino;
  palete: {
    largura: number;
    profundidade: number;
    /** Altura do palete + carga (mm) */
    alturaCarga: number;
    porNivel: number;
    usarPiso: boolean;
    mostrar: boolean;
    cargaUltrapassa: boolean;
    cargaUltrapassaDescricao: string;
    /** Representação da carga no 3D */
    tipoCarga: TipoCarga;
    /** Porcentagem das posições ocupadas, só na visualização (0 a 100) */
    ocupacao: number;
    /** Cargas trocadas em partes do projeto (clicando no módulo e no nível) */
    trocas: TrocaCarga[];
  };
  /** Informações comerciais que só existem no checklist */
  checklist: {
    peDireito: number;
    plantaBaixa: boolean;
    plantaDescricao: string;
    protetorGuardRail: boolean;
    tunel: boolean;
    acabamento: 'pintado' | 'galvanizado';
    tela: 'nao' | 'nylon' | 'metalica';
    telaM2: number;
    acessorios: string;
    outras: string;
  };
  /** Preços unitários (R$) para o orçamento; zero = item sem preço */
  precos: Record<ChavePreco, number>;
  /** Área do cliente usada pelo calculador de módulos */
  galpao: {
    comprimento: number;
    largura: number;
    /** Recuo livre em relação às paredes (mm) */
    recuo: number;
    /** Direção das fileiras: ao longo do comprimento, da largura, ou a que couber mais */
    orientacao: 'auto' | 'comprimento' | 'largura';
    simplesNasParedes: boolean;
    /** Pilares, portas e zonas proibidas: retângulos em mm a partir do canto da área */
    obstaculos: { x: number; y: number; w: number; h: number }[];
  };
  /** Cenário da vista 3D em volta da estrutura (o galpão usa as medidas de `galpao` e o pé-direito do checklist) */
  cenario: {
    /** Mostra o galpão (piso, paredes, docas, picking) em volta da estrutura */
    galpao: boolean;
    /** Último modelo pronto aplicado (só informativo) */
    modelo: ModeloGalpao | 'personalizado';
    docas: number;
    /** Parede das docas: frente (lado dos corredores) ou fundo */
    ladoDocas: 'frente' | 'fundo';
    /** Profundidade da área de recebimento e expedição junto às docas (mm) */
    areaDocas: number;
    picking: boolean;
    /** Largura da área de picking, ao lado da estrutura (mm) */
    larguraPicking: number;
    /** Distância entre pilares (mm); 0 = sem pilares */
    vaoPilares: number;
    /** Mostra a estrutura metálica do telhado (tesouras) */
    telhado: boolean;
    /** Parte da frente das docas que fica para o recebimento (%); o resto é expedição */
    divisaoDocas: number;
    /**
     * Espaço livre a mais em volta da área da estrutura (mm): no fundo (lado oposto às docas), à esquerda
     * (lado do picking) e à direita. Vem de marcar a área dos porta-paletes na planta.
     */
    folgaFundo: number;
    folgaEsquerda: number;
    folgaDireita: number;
  };
  /** Proposta comercial (os dados da empresa ficam no navegador, não no projeto) */
  proposta: Proposta;
  /** Respostas do modo rápido (usadas para montar o armazém automaticamente) */
  rapido: {
    /** Peso de um palete com a carga (kg) */
    pesoPalete: number;
    /** Encher o galpão, chegar a um número de posições ou usar os blocos que a pessoa montou */
    objetivo: 'encher' | 'posicoes' | 'blocos';
    posicoes: number;
    /** Sentido das fileiras: o que couber mais, ao longo do comprimento ou da largura do galpão */
    arranjo: 'auto' | 'comprimento' | 'largura';
  };
  cores: { coluna: string; longarina: string; travamento: string; carga: string };
}

/** Item cobrado à parte na proposta (frete, montagem, projeto e ART...) */
export interface ItemExtra {
  descricao: string;
  valor: number;
}

export interface Proposta {
  numero: string;
  /** A/C: quem recebe a proposta no cliente */
  aosCuidados: string;
  validadeDias: number;
  apresentacao: string;
  pagamento: string;
  prazoEntrega: string;
  montagem: 'inclusa' | 'naoInclusa' | 'aParte';
  /** Montadores na equipe (para o prazo de montagem de referência) */
  equipeMontagem: number;
  /** Produtividade da equipe em relação à referência (%): 120 = monta 20% mais rápido */
  produtividadeMontagem: number;
  frete: 'incluso' | 'fob' | 'aParte';
  impostos: string;
  garantia: string;
  /** Desconto sobre o total (%) */
  desconto: number;
  extras: ItemExtra[];
  /** Mostra preço de cada item; desligado, mostra só as quantidades e o total */
  detalharPrecos: boolean;
  /** Inclui as imagens 3D (galpão e vista de cima) e a planta */
  incluirImagens: boolean;
  observacoes: string;
}

export const APRESENTACAO_PADRAO =
  'Atendendo à sua solicitação, apresentamos nossa proposta para o fornecimento de sistema de armazenagem porta-paletes seletivo, dimensionado para o layout e as cargas informados, conforme as especificações a seguir.';

export function propostaPadrao(): Proposta {
  return {
    numero: '',
    aosCuidados: '',
    validadeDias: 15,
    apresentacao: APRESENTACAO_PADRAO,
    pagamento: '30% de entrada na aprovação e 70% na entrega do material',
    prazoEntrega: '30 dias úteis após a aprovação do projeto executivo',
    montagem: 'inclusa',
    equipeMontagem: 4,
    produtividadeMontagem: 100,
    frete: 'incluso',
    impostos: 'Impostos inclusos conforme a legislação vigente.',
    garantia: '12 meses contra defeitos de fabricação',
    desconto: 0,
    extras: [],
    detalharPrecos: true,
    incluirImagens: true,
    observacoes: '',
  };
}

export const LIMITES = {
  modulos: [1, 80],
  maxBlocos: 30,
  galpao: [3000, 500000],
  recuo: [0, 5000],
  corredor: [1500, 6000],
  vaoEspecial: [300, 4000],
  alturaTunel: [2000, 12000],
  espacador: [100, 600],
  altura: [2000, 16000],
  profundidade: [600, 1500],
  vao: [900, 4000],
  passoTravamento: [400, 1500],
  qtdTravamento: [0, 20],
  distanciadores: [0, 12],
  planoAltura: [200, 16000],
  carga: [0, 6000],
  paleteLargura: [600, 1500],
  paleteProfundidade: [600, 1500],
  alturaCarga: [300, 2500],
  porNivel: [1, 4],
  peDireito: [2000, 30000],
  telaM2: [0, 100000],
  maxPlanos: 14,
  ocupacao: [0, 100],
  pesoPalete: [50, 3000],
  posicoesDesejadas: [1, 100000],
  docas: [0, 40],
  areaDocas: [4000, 60000],
  larguraPicking: [3000, 60000],
  divisaoDocas: [15, 85],
  folga: [0, 300000],
  vaoPilares: [0, 40000],
  maxConjuntos: 40,
} as const;

export const novoId = (): string => 'p' + Math.random().toString(36).slice(2, 8);
const hoje = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Vão sugerido para um módulo especial: metade do vão padrão. */
export const meioVao = (vao: number): number => Math.max(LIMITES.vaoEspecial[0], Math.round(vao / 2 / 50) * 50);

/** Tipo atual de um módulo do bloco. */
export function especialDe(bloco: Bloco, indice: number): ModuloEspecial | undefined {
  return bloco.especiais.find((e) => e.indice === indice);
}

/** Muda o tipo de um módulo; 'normal' remove a exceção. */
export function definirTipoModulo(cfg: RackConfig, bloco: Bloco, indice: number, tipo: TipoModulo): void {
  const atual = especialDe(bloco, indice);
  if (tipo === 'normal') {
    bloco.especiais = bloco.especiais.filter((e) => e.indice !== indice);
  } else if (atual) {
    atual.tipo = tipo;
  } else {
    bloco.especiais.push({ indice, tipo, vao: meioVao(cfg.dimensoes.vao), semCarga: false, obs: '', conjuntoId: null });
    bloco.especiais.sort((a, b) => a.indice - b.indice);
  }
}

export function configPadrao(): RackConfig {
  const plano = (altura: number): Plano => ({
    id: novoId(),
    altura,
    carga: 2000,
    longarinaId: 'LC120',
    espessura: 1.5,
    picking: false,
  });
  return {
    versao: 2,
    projeto: { nome: 'Novo projeto', cliente: '', data: hoje(), revisao: '' },
    layout: {
      blocos: [
        { id: novoId(), tipo: 'simples', modulos: 6, especiais: [], corredorApos: null },
        { id: novoId(), tipo: 'dupla', modulos: 6, especiais: [], corredorApos: null },
        { id: novoId(), tipo: 'dupla', modulos: 4, especiais: [], corredorApos: null },
      ],
      corredor: 3150,
      espacador: 300,
      alturaTunel: 4500,
    },
    dimensoes: { altura: 10800, profundidade: 1000, vao: 2300 },
    coluna: { perfilId: 'B', espessura: 1.8, acoId: 'ZAR-345', passoTravamento: 1200 },
    estrutura: {
      sapata: SAPATAS[0],
      travessa: TRAVESSAS[0],
      travamentoNdaMenor5: 2,
      travamentoNdaMaior5: 0,
      distanciadoresAltura: 3,
      travSuperior: true,
      travSuperiorAlturaMin: 8000,
      travSuperiorACada: 3,
      limitadorFundo: false,
    },
    longarinaAcoId: 'ZAR-345',
    planos: [1755, 3505, 5255, 7005, 8755, 10505].map(plano),
    conjuntos: [],
    ajustes: [],
    pisosNivel: [],
    revisoes: [],
    produto: 'portaPaletes',
    driveIn: driveInPadrao(),
    dinamico: fluxoPadrao('dinamico'),
    pushBack: fluxoPadrao('pushBack'),
    autoportante: autoportantePadrao(),
    mezanino: mezaninoPadrao(),
    palete: {
      largura: 1000,
      profundidade: 1200,
      alturaCarga: 1500,
      porNivel: 2,
      usarPiso: true,
      mostrar: true,
      cargaUltrapassa: false,
      cargaUltrapassaDescricao: '',
      tipoCarga: 'caixas',
      ocupacao: 92,
      trocas: [],
    },
    checklist: {
      peDireito: 12500,
      plantaBaixa: true,
      plantaDescricao: '',
      protetorGuardRail: true,
      tunel: false,
      acabamento: 'pintado',
      tela: 'nao',
      telaM2: 0,
      acessorios: '',
      outras: '',
    },
    precos: Object.fromEntries(ITENS_PRECO.map(([k]) => [k, PRECOS_PADRAO[k] ?? 0])) as Record<ChavePreco, number>,
    galpao: { comprimento: 40000, largura: 25000, recuo: 300, orientacao: 'auto', simplesNasParedes: true, obstaculos: [] },
    proposta: propostaPadrao(),
    rapido: { pesoPalete: 1000, objetivo: 'encher', posicoes: 500, arranjo: 'auto' },
    cenario: { galpao: true, modelo: 'personalizado', docas: 4, ladoDocas: 'frente', areaDocas: 12000, picking: true, larguraPicking: 8000, vaoPilares: 12000, telhado: true, divisaoDocas: 50, folgaFundo: 0, folgaEsquerda: 0, folgaDireita: 0 },
    cores: { coluna: '#1f4fa3', longarina: '#f26a1b', travamento: '#8d99ab', carga: '#c9a877' },
  };
}

const num = (v: unknown, padrao: number, [min, max]: readonly [number, number]): number => {
  const n = typeof v === 'number' ? v : parseFloat(String(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : padrao;
};
const int = (v: unknown, padrao: number, lim: readonly [number, number]): number => Math.round(num(v, padrao, lim));
const cor = (v: unknown, padrao: string): string =>
  typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : padrao;
const txt = (v: unknown, padrao: string, max = 120): string => (typeof v === 'string' ? v.slice(0, max) : padrao);
const bool = (v: unknown, padrao: boolean): boolean => (typeof v === 'boolean' ? v : padrao);
const umDe = <T extends string>(v: unknown, opcoes: readonly T[], padrao: T): T =>
  opcoes.includes(v as T) ? (v as T) : padrao;

const CARGAS_POSICAO: CargaPosicao[] = [...TIPOS_CARGA.map(([k]) => k), 'vazio'];

/** Trocas de carga válidas: bloco, módulo e nível precisam existir. */
function lerPisos(v: unknown, ajustesAntigos: unknown, blocos: Bloco[], planos: Plano[]): TrocaPiso[] {
  const saida: TrocaPiso[] = [];
  const valido = (t: any): t is PisoNivel | 'nenhum' => t === 'nenhum' || PISOS_NIVEL.some(([k]) => k === t);
  for (const x of (Array.isArray(v) ? v : []).slice(0, 5000) as any[]) {
    const b = blocos.find((q) => q.id === x?.blocoId);
    if (!b || !valido(x?.tipo)) continue;
    const mod = Number.isInteger(x.mod) && x.mod >= 0 && x.mod < b.modulos ? x.mod : null;
    if (x.mod != null && mod === null) continue;
    const nivel = typeof x.nivel === 'string' && planos.some((p) => p.id === x.nivel) ? x.nivel : null;
    if (x.nivel != null && nivel === null) continue;
    saida.push({ blocoId: b.id, mod, nivel, tipo: x.tipo });
  }
  // projetos da v0.13: o piso ficava no ajuste do módulo (todos os níveis)
  for (const a of (Array.isArray(ajustesAntigos) ? ajustesAntigos : []) as any[])
    if (PISOS_NIVEL.some(([k]) => k === a?.piso) && blocos.some((b) => b.id === a.blocoId) && Number.isInteger(a.mod) && !saida.some((t) => t.blocoId === a.blocoId && t.mod === a.mod && t.nivel === null))
      saida.push({ blocoId: a.blocoId, mod: a.mod, nivel: null, tipo: a.piso });
  return saida;
}

function lerAjustes(v: unknown, blocos: Bloco[]): AjusteModulo[] {
  if (!Array.isArray(v)) return [];
  const vistos = new Set<string>();
  const saida: AjusteModulo[] = [];
  for (const x of v.slice(0, 5000) as any[]) {
    const b = blocos.find((q) => q.id === x?.blocoId);
    if (!b || !Number.isInteger(x?.mod) || x.mod < 0 || x.mod >= b.modulos) continue;
    const chave = `${b.id}:${x.mod}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    const a: AjusteModulo = {
      blocoId: b.id,
      mod: x.mod,
      altura: x.altura == null ? null : int(x.altura, 6000, LIMITES.altura),
      travX: bool(x.travX, false),
      travSuperior: typeof x.travSuperior === 'boolean' ? x.travSuperior : null,
      protetor: typeof x.protetor === 'boolean' ? x.protetor : null,
      tela: x.tela === 'nylon' || x.tela === 'metalica' ? x.tela : null,
    };
    if (!ajusteSemEfeito(a)) saida.push(a);
  }
  return saida;
}

function lerTrocas(v: unknown, blocos: Bloco[], planos: Plano[]): TrocaCarga[] {
  if (!Array.isArray(v)) return [];
  const saida: TrocaCarga[] = [];
  for (const t of v.slice(0, 5000) as any[]) {
    const b = blocos.find((x) => x.id === t?.blocoId);
    if (!b || !CARGAS_POSICAO.includes(t.tipo)) continue;
    const mod = t.mod === null || t.mod === undefined ? null : Math.round(Number(t.mod));
    if (mod !== null && !(mod >= 0 && mod < b.modulos)) continue;
    const nivel = t.nivel === null || t.nivel === undefined ? null : String(t.nivel);
    if (nivel !== null && nivel !== 'piso' && !planos.some((p) => p.id === nivel)) continue;
    // a última troca para o mesmo lugar é a que vale
    const i = saida.findIndex((x) => x.blocoId === b.id && x.mod === mod && x.nivel === nivel);
    if (i >= 0) saida.splice(i, 1);
    saida.push({ blocoId: b.id, mod, nivel, tipo: t.tipo });
  }
  return saida;
}

function lerProposta(v: any): Proposta {
  const p = propostaPadrao();
  const o = v && typeof v === 'object' ? v : {};
  return {
    numero: txt(o.numero, p.numero, 40),
    aosCuidados: txt(o.aosCuidados, p.aosCuidados, 120),
    validadeDias: int(o.validadeDias, p.validadeDias, [1, 365]),
    apresentacao: txt(o.apresentacao, p.apresentacao, 3000),
    pagamento: txt(o.pagamento, p.pagamento, 500),
    prazoEntrega: txt(o.prazoEntrega, p.prazoEntrega, 500),
    montagem: umDe(o.montagem, ['inclusa', 'naoInclusa', 'aParte'] as const, p.montagem),
    equipeMontagem: int(o.equipeMontagem, p.equipeMontagem, [1, 50]),
    produtividadeMontagem: int(o.produtividadeMontagem, p.produtividadeMontagem, [25, 400]),
    frete: umDe(o.frete, ['incluso', 'fob', 'aParte'] as const, p.frete),
    impostos: txt(o.impostos, p.impostos, 500),
    garantia: txt(o.garantia, p.garantia, 500),
    desconto: num(o.desconto, 0, [0, 100]),
    extras: (Array.isArray(o.extras) ? (o.extras as any[]) : [])
      .slice(0, 20)
      .map((x) => ({ descricao: txt(x?.descricao, '', 200), valor: num(x?.valor, 0, [0, 1e9]) }))
      .filter((x) => x.descricao || x.valor),
    detalharPrecos: bool(o.detalharPrecos, p.detalharPrecos),
    incluirImagens: bool(o.incluirImagens, p.incluirImagens),
    observacoes: txt(o.observacoes, '', 3000),
  };
}

/** Saneia qualquer JSON de entrada (arquivo importado, localStorage, API) para um RackConfig válido. */
export function normalizar(entrada: unknown): RackConfig {
  const p = configPadrao();
  const e = (entrada && typeof entrada === 'object' ? entrada : {}) as Record<string, any>;
  const L = LIMITES;

  // se o catálogo foi trocado, o padrão embutido pode não existir mais: cai no primeiro item
  const existe = (lista: { id: string }[], id: unknown): id is string => lista.some((x) => x.id === id);
  // id pedido; senão o equivalente de um catálogo antigo; senão o padrão; senão o primeiro da lista
  const resolver = (lista: { id: string }[], id: unknown, padrao: string): string =>
    existe(lista, id) ? id : existe(lista, PERFIS_ANTIGOS[String(id)]) ? PERFIS_ANTIGOS[String(id)] : existe(lista, padrao) ? padrao : lista[0].id;
  const perfilCol = resolver(PERFIS_COLUNA, e.coluna?.perfilId, p.coluna.perfilId);
  const espCol = perfilColuna(perfilCol).espessuras;
  const acoOk = (id: unknown, padrao: string) => (existe(ACOS, id) ? id : existe(ACOS, padrao) ? padrao : ACOS[ACOS.length - 1].id);

  // blocos: aceita também o formato da versão 1 (quantidade + tipo + módulos únicos)
  let blocosEntrada: any[] = p.layout.blocos;
  if (Array.isArray(e.layout?.blocos) && e.layout.blocos.length) blocosEntrada = e.layout.blocos;
  else if (typeof e.layout?.blocos === 'number')
    blocosEntrada = Array.from({ length: Math.max(1, Math.round(e.layout.blocos)) }, () => ({
      tipo: e.layout.tipo,
      modulos: e.layout.modulos,
    }));
  const vaoPadrao = int(e.dimensoes?.vao, p.dimensoes.vao, L.vao);
  const blocos: Bloco[] = blocosEntrada.slice(0, L.maxBlocos).map((b) => {
    const modulos = int(b?.modulos, 4, L.modulos);
    const vistos = new Set<number>();
    const especiais: ModuloEspecial[] = (Array.isArray(b?.especiais) ? (b.especiais as any[]) : [])
      .filter((x) => Number.isInteger(x?.indice) && x.indice >= 0 && x.indice < modulos && !vistos.has(x.indice) && !!vistos.add(x.indice))
      .map((x) => ({
        indice: x.indice,
        tipo: x.tipo === 'tunel' ? 'tunel' : 'especial',
        vao: int(x.vao, meioVao(vaoPadrao), L.vaoEspecial),
        semCarga: bool(x.semCarga, false),
        obs: txt(x.obs, '', 120),
        conjuntoId: typeof x.conjuntoId === 'string' ? x.conjuntoId : null,
      }));
    return {
      id: typeof b?.id === 'string' && b.id ? b.id : novoId(),
      tipo: b?.tipo === 'simples' ? 'simples' : 'dupla',
      modulos,
      especiais,
      corredorApos: b?.corredorApos == null ? null : int(b.corredorApos, 3000, L.corredor),
      conjuntoId: typeof b?.conjuntoId === 'string' ? b.conjuntoId : null,
    };
  });

  const lerPlanos = (entrada: any[]): Plano[] =>
    entrada.slice(0, L.maxPlanos).map((x) => {
    const longarinaId = resolver(PERFIS_LONGARINA, x?.longarinaId, p.planos[0].longarinaId);
    const esps = perfilLongarina(longarinaId).espessuras;
    return {
      id: typeof x?.id === 'string' && x.id ? x.id : novoId(),
      altura: int(x?.altura, 1400, L.planoAltura),
      carga: int(x?.carga, 2000, L.carga),
      longarinaId,
      espessura: esps.includes(x?.espessura) ? x.espessura : esps[0],
      picking: bool(x?.picking, false),
    };
  }).sort((a, b) => a.altura - b.altura);
  const planos = lerPlanos(Array.isArray(e.planos) && e.planos.length ? e.planos : p.planos);
  const conjuntos: ConjuntoNiveis[] = (Array.isArray(e.conjuntos) ? (e.conjuntos as any[]) : [])
    .filter((k) => Array.isArray(k?.planos) && k.planos.length)
    .slice(0, LIMITES.maxConjuntos)
    .map((k, i) => ({ id: typeof k.id === 'string' && k.id ? k.id : novoId(), nome: txt(k.nome, '', 40) || `Conjunto ${i + 1}`, planos: lerPlanos(k.planos) }));
  for (const b of blocos) {
    if (!conjuntos.some((k) => k.id === b.conjuntoId)) b.conjuntoId = null;
    for (const x of b.especiais) if (x.tipo !== 'especial' || x.semCarga || !conjuntos.some((k) => k.id === x.conjuntoId)) x.conjuntoId = null;
  }

  return {
    versao: 2,
    projeto: {
      nome: txt(e.projeto?.nome, p.projeto.nome),
      cliente: txt(e.projeto?.cliente, ''),
      data: typeof e.projeto?.data === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.projeto.data) ? e.projeto.data : p.projeto.data,
      revisao: txt(e.projeto?.revisao, '', 20),
    },
    layout: {
      blocos,
      corredor: int(e.layout?.corredor, p.layout.corredor, L.corredor),
      espacador: int(e.layout?.espacador, p.layout.espacador, L.espacador),
      alturaTunel: int(e.layout?.alturaTunel, p.layout.alturaTunel, L.alturaTunel),
    },
    dimensoes: {
      altura: int(e.dimensoes?.altura, p.dimensoes.altura, L.altura),
      profundidade: int(e.dimensoes?.profundidade, p.dimensoes.profundidade, L.profundidade),
      vao: int(e.dimensoes?.vao, p.dimensoes.vao, L.vao),
    },
    coluna: {
      perfilId: perfilCol,
      espessura: espCol.includes(e.coluna?.espessura) ? e.coluna.espessura : espCol[0],
      acoId: acoOk(e.coluna?.acoId, p.coluna.acoId),
      passoTravamento: int(e.coluna?.passoTravamento, p.coluna.passoTravamento, L.passoTravamento),
    },
    estrutura: {
      sapata: txt(e.estrutura?.sapata, '', 60) || SAPATAS[0],
      travessa: txt(e.estrutura?.travessa, '', 60) || TRAVESSAS[0],
      travamentoNdaMenor5: int(e.estrutura?.travamentoNdaMenor5, p.estrutura.travamentoNdaMenor5, L.qtdTravamento),
      travamentoNdaMaior5: int(e.estrutura?.travamentoNdaMaior5, p.estrutura.travamentoNdaMaior5, L.qtdTravamento),
      distanciadoresAltura: int(e.estrutura?.distanciadoresAltura, p.estrutura.distanciadoresAltura, L.distanciadores),
      travSuperior: bool(e.estrutura?.travSuperior, p.estrutura.travSuperior),
      travSuperiorAlturaMin: int(e.estrutura?.travSuperiorAlturaMin, p.estrutura.travSuperiorAlturaMin, [0, 20000]),
      travSuperiorACada: int(e.estrutura?.travSuperiorACada, p.estrutura.travSuperiorACada, [1, 20]),
      limitadorFundo: bool(e.estrutura?.limitadorFundo, p.estrutura.limitadorFundo),
    },
    longarinaAcoId: acoOk(e.longarinaAcoId, p.longarinaAcoId),
    planos,
    conjuntos,
    ajustes: lerAjustes(e.ajustes, blocos),
    produto: (['driveIn', 'dinamico', 'pushBack', 'autoportante', 'mezanino'] as const).find((x) => x === e.produto) ?? 'portaPaletes',
    mezanino: lerMezanino(e.mezanino),
    autoportante: lerAutoportante(e.autoportante),
    driveIn: lerDriveIn(e.driveIn),
    dinamico: lerFluxo(e.dinamico, 'dinamico'),
    pushBack: lerFluxo(e.pushBack, 'pushBack'),
    revisoes: (Array.isArray(e.revisoes) ? (e.revisoes as any[]) : [])
      .filter((r) => Number.isInteger(r?.numero) && r.numero >= 0 && r.projeto && typeof r.projeto === 'object')
      .slice(-20)
      .map((r) => ({ numero: r.numero, data: txt(r.data, '', 40), descricao: txt(r.descricao, '', 120), projeto: r.projeto })),
    pisosNivel: lerPisos(e.pisosNivel, e.ajustes, blocos, [...planos, ...conjuntos.flatMap((k) => k.planos)]),
    palete: {
      largura: int(e.palete?.largura, p.palete.largura, L.paleteLargura),
      profundidade: int(e.palete?.profundidade, p.palete.profundidade, L.paleteProfundidade),
      alturaCarga: int(e.palete?.alturaCarga, p.palete.alturaCarga, L.alturaCarga),
      porNivel: int(e.palete?.porNivel, p.palete.porNivel, L.porNivel),
      usarPiso: bool(e.palete?.usarPiso, true),
      mostrar: bool(e.palete?.mostrar, true),
      cargaUltrapassa: bool(e.palete?.cargaUltrapassa, false),
      cargaUltrapassaDescricao: txt(e.palete?.cargaUltrapassaDescricao, '', 200),
      tipoCarga: umDe(e.palete?.tipoCarga, TIPOS_CARGA.map(([k]) => k), p.palete.tipoCarga),
      ocupacao: int(e.palete?.ocupacao, p.palete.ocupacao, L.ocupacao),
      trocas: lerTrocas(e.palete?.trocas, blocos, [...planos, ...conjuntos.flatMap((k) => k.planos)]),
    },
    checklist: {
      peDireito: int(e.checklist?.peDireito, p.checklist.peDireito, L.peDireito),
      plantaBaixa: bool(e.checklist?.plantaBaixa, p.checklist.plantaBaixa),
      plantaDescricao: txt(e.checklist?.plantaDescricao, '', 500),
      protetorGuardRail: bool(e.checklist?.protetorGuardRail, p.checklist.protetorGuardRail),
      tunel: bool(e.checklist?.tunel, p.checklist.tunel),
      acabamento: umDe(e.checklist?.acabamento, ['pintado', 'galvanizado'] as const, 'pintado'),
      tela: umDe(e.checklist?.tela, ['nao', 'nylon', 'metalica'] as const, 'nao'),
      telaM2: num(e.checklist?.telaM2, 0, L.telaM2),
      acessorios: txt(e.checklist?.acessorios, '', 2000),
      outras: txt(e.checklist?.outras, '', 2000),
    },
    precos: Object.fromEntries(ITENS_PRECO.map(([k]) => [k, num(e.precos?.[k], p.precos[k], [0, 1e7])])) as Record<ChavePreco, number>,
    galpao: {
      comprimento: int(e.galpao?.comprimento, p.galpao.comprimento, L.galpao),
      largura: int(e.galpao?.largura, p.galpao.largura, L.galpao),
      recuo: int(e.galpao?.recuo, p.galpao.recuo, L.recuo),
      orientacao: umDe(e.galpao?.orientacao, ['auto', 'comprimento', 'largura'] as const, 'auto'),
      simplesNasParedes: bool(e.galpao?.simplesNasParedes, true),
      obstaculos: (Array.isArray(e.galpao?.obstaculos) ? (e.galpao.obstaculos as any[]) : [])
        .slice(0, 60)
        .map((o) => ({ x: num(o?.x, 0, [0, 500000]), y: num(o?.y, 0, [0, 500000]), w: num(o?.w, 0, [0, 500000]), h: num(o?.h, 0, [0, 500000]) }))
        .filter((o) => o.w > 0 && o.h > 0),
    },
    proposta: lerProposta(e.proposta),
    rapido: {
      pesoPalete: int(e.rapido?.pesoPalete, p.rapido.pesoPalete, L.pesoPalete),
      objetivo: umDe(e.rapido?.objetivo, ['encher', 'posicoes', 'blocos'] as const, p.rapido.objetivo),
      posicoes: int(e.rapido?.posicoes, p.rapido.posicoes, L.posicoesDesejadas),
      arranjo: umDe(e.rapido?.arranjo, ['auto', 'comprimento', 'largura'] as const, 'auto'),
    },
    cenario: {
      galpao: bool(e.cenario?.galpao, p.cenario.galpao),
      modelo: umDe(e.cenario?.modelo, [...(Object.keys(MODELOS_GALPAO) as ModeloGalpao[]), 'personalizado' as const], 'personalizado'),
      docas: int(e.cenario?.docas, p.cenario.docas, L.docas),
      ladoDocas: umDe(e.cenario?.ladoDocas, ['frente', 'fundo'] as const, 'frente'),
      areaDocas: int(e.cenario?.areaDocas, p.cenario.areaDocas, L.areaDocas),
      picking: bool(e.cenario?.picking, p.cenario.picking),
      larguraPicking: int(e.cenario?.larguraPicking, p.cenario.larguraPicking, L.larguraPicking),
      vaoPilares: int(e.cenario?.vaoPilares, p.cenario.vaoPilares, L.vaoPilares),
      telhado: bool(e.cenario?.telhado, p.cenario.telhado),
      divisaoDocas: int(e.cenario?.divisaoDocas, p.cenario.divisaoDocas, L.divisaoDocas),
      folgaFundo: int(e.cenario?.folgaFundo, 0, L.folga),
      folgaEsquerda: int(e.cenario?.folgaEsquerda, 0, L.folga),
      folgaDireita: int(e.cenario?.folgaDireita, 0, L.folga),
    },
    cores: {
      coluna: cor(e.cores?.coluna, p.cores.coluna),
      longarina: cor(e.cores?.longarina, p.cores.longarina),
      travamento: cor(e.cores?.travamento, p.cores.travamento),
      carga: cor(e.cores?.carga, p.cores.carga),
    },
  };
}
