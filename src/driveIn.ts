// Drive-in / drive-through: ruas profundas onde a empilhadeira entra entre as colunas e apoia os
// paletes em trilhos presos às colunas por braços (consoles). Aqui: geometria, pré-dimensionamento
// simplificado (trilho por palete e coluna), quantitativos e as vistas 2D (frontal, lateral, planta).
// Coordenadas em mm: x ao longo da largura (ruas lado a lado), z ao longo da profundidade, y altura.
// Usa do projeto: palete (medidas e altura da carga), coluna (perfil, chapa, aço), cores e pé-direito.

import { verificarColuna, pesoColunaM, type Aviso, type ItemQuantitativo, type ResultadoColuna } from './calculo.ts';
import { codigoColuna, perfilColuna } from './catalogo.ts';
import { TRILHOS_DRIVEIN, type ConfigDriveIn, type RackConfig } from './modelo.ts';

/** Folga entre paletes ao longo da rua e nas pontas (mm) */
export const FOLGA_PROFUNDIDADE = 75;

export interface GeometriaDriveIn {
  colB: number;
  colD: number;
  /** Profundidade útil da rua (mm) */
  profundidade: number;
  /** Largura total (mm) */
  largura: number;
  /** X da face esquerda de cada linha de colunas */
  colunasX: number[];
  /** Z de cada linha de quadros ao longo da profundidade */
  quadrosZ: number[];
  /** Centro de cada rua (x) */
  ruasX: number[];
  /** Topo do trilho de cada nível (y), sem o piso */
  niveis: number[];
  /** Bases onde há paletes (piso = 0 + níveis) */
  bases: number[];
  /** Posição z (início) de cada palete ao longo da rua */
  paletesZ: number[];
  posicoes: number;
}

export function geometriaDriveIn(cfg: RackConfig): GeometriaDriveIn {
  const d = cfg.driveIn;
  const pc = perfilColuna(cfg.coluna.perfilId);
  const prof = d.profundidadePaletes * (cfg.palete.profundidade + FOLGA_PROFUNDIDADE) + FOLGA_PROFUNDIDADE;
  const nQuadros = Math.max(2, Math.ceil(prof / d.passoProfundidade) + 1);
  const passo = prof / (nQuadros - 1);
  const colunasX = Array.from({ length: d.ruas + 1 }, (_, i) => i * (d.vaoRua + pc.b));
  const niveis = d.niveis.map((n) => n.altura);
  const bases = [...(d.usarPiso ? [0] : []), ...niveis];
  return {
    colB: pc.b,
    colD: pc.d,
    profundidade: prof,
    largura: colunasX[colunasX.length - 1] + pc.b,
    colunasX,
    quadrosZ: Array.from({ length: nQuadros }, (_, k) => k * passo),
    ruasX: colunasX.slice(0, -1).map((x) => x + pc.b + d.vaoRua / 2),
    niveis,
    bases,
    paletesZ: Array.from({ length: d.profundidadePaletes }, (_, k) => FOLGA_PROFUNDIDADE + k * (cfg.palete.profundidade + FOLGA_PROFUNDIDADE)),
    posicoes: d.ruas * d.profundidadePaletes * bases.length,
  };
}

export const trilhoDe = (id: string) => TRILHOS_DRIVEIN.find((t) => t.id === id) ?? TRILHOS_DRIVEIN[0];

/** Rua do tamanho do palete: 75 mm de folga de cada lado */
export const ruaParaPalete = (cfg: RackConfig): number => cfg.palete.largura + 150;

/**
 * Ajusta o drive-in ao palete do projeto quando ele não cabe: rua (folga de 75 mm por lado) e níveis
 * (carga + 200 mm entre eles, até o pé-direito). Devolve o que mudou (vazio = nada).
 */
export function ajustarDriveInAoPalete(cfg: RackConfig, novoId: () => string): string[] {
  const d = cfg.driveIn;
  const mudou: string[] = [];
  const avisos = verificarDriveIn(cfg).avisos.filter((a) => a.nivel === 'erro').map((a) => a.texto);
  if (avisos.some((a) => a.includes('não cabe') || a.includes('apoia só'))) {
    d.vaoRua = ruaParaPalete(cfg);
    mudou.push(`rua de ${d.vaoRua} mm`);
  }
  if (avisos.some((a) => a.startsWith('Entre ') || a.includes('acima do topo'))) {
    const passo = Math.ceil((cfg.palete.alturaCarga + 200) / 50) * 50;
    const topoMax = Math.min(d.altura - 300, cfg.checklist.peDireito - cfg.palete.alturaCarga - 200);
    const alturas: number[] = [];
    for (let y = d.usarPiso ? passo : 300; y <= topoMax && alturas.length < 8; y += passo) alturas.push(y);
    if (alturas.length) {
      d.niveis = alturas.map((altura) => ({ id: novoId(), altura }));
      mudou.push(`${alturas.length} nível(is) a cada ${passo} mm`);
    }
  }
  return mudou;
}

export interface VerificacaoDriveIn {
  avisos: Aviso[];
  ok: boolean;
  /** Carga por palete e capacidade do trilho no passo do projeto (kg) */
  trilho: { carga: number; capacidade: number; aproveitamento: number };
  coluna: ResultadoColuna;
}

/**
 * Pré-dimensionamento simplificado: trilho (capacidade por palete corrigida pelo passo entre quadros),
 * coluna interna (recebe meio palete de cada rua vizinha por trecho, em cada nível), folgas e alturas.
 */
export function verificarDriveIn(cfg: RackConfig): VerificacaoDriveIn {
  const d = cfg.driveIn;
  const g = geometriaDriveIn(cfg);
  const pal = cfg.palete;
  const avisos: Aviso[] = [];
  const t = trilhoDe(d.trilho);
  const passo = g.quadrosZ[1] - g.quadrosZ[0];
  const capacidade = Math.round(t.capacidade * Math.min(1.2, 1250 / passo));
  const trilho = { carga: d.cargaPalete, capacidade, aproveitamento: d.cargaPalete / capacidade };
  if (trilho.aproveitamento > 1) avisos.push({ nivel: 'erro', texto: `${t.nome}: ${d.cargaPalete} kg por palete passa da capacidade (≈ ${capacidade} kg com quadros a cada ${Math.round(passo)} mm).` });

  // coluna interna: em cada nível, os trilhos das duas ruas vizinhas descarregam meio palete cada,
  // na proporção do trecho entre quadros (passo / profundidade de um palete)
  const porNivel = d.cargaPalete * (passo / (pal.profundidade + FOLGA_PROFUNDIDADE));
  const equivalente: RackConfig = {
    ...cfg,
    dimensoes: { ...cfg.dimensoes, altura: d.altura },
    planos: d.niveis.map((n) => ({ id: n.id, altura: n.altura, carga: 2 * porNivel, longarinaId: cfg.planos[0]?.longarinaId ?? 'LC120', espessura: cfg.planos[0]?.espessura ?? 1.5, picking: false })),
  };
  const coluna = verificarColuna(equivalente);
  if (!coluna.ok) avisos.push({ nivel: 'erro', texto: `Coluna ${codigoColuna(cfg.coluna.perfilId, cfg.coluna.espessura)} com ${(coluna.aproveitamento * 100).toFixed(0)}% de aproveitamento (≈ ${coluna.capacidadeKg} kg por coluna).` });

  // apoio do palete nos trilhos e folga lateral
  const sobreposicao = (pal.largura - (d.vaoRua - 2 * t.aba)) / 2;
  const folga = (d.vaoRua - pal.largura) / 2;
  if (folga < 50) avisos.push({ nivel: 'erro', texto: `Palete de ${pal.largura} mm não cabe com folga na rua de ${d.vaoRua} mm (folga de ${Math.round(folga)} mm de cada lado; mínimo 50 mm).` });
  else if (sobreposicao < 30) avisos.push({ nivel: 'erro', texto: `O palete apoia só ${Math.round(sobreposicao)} mm em cada trilho (mínimo 30 mm): diminua a rua ou use trilho de aba maior.` });
  else if (folga > 150) avisos.push({ nivel: 'alerta', texto: `Folga lateral de ${Math.round(folga)} mm de cada lado: a rua pode ser mais estreita.` });

  // alturas: carga entre os níveis, topo das colunas, pé-direito
  g.bases.forEach((b, i) => {
    const prox = g.bases[i + 1];
    if (prox !== undefined && prox - b - pal.alturaCarga < 150) avisos.push({ nivel: 'erro', texto: `Entre ${b ? `o nível a ${b} mm` : 'o piso'} e o de ${prox} mm cabem ${prox - b} mm: a carga de ${pal.alturaCarga} mm precisa de pelo menos 150 mm de folga (trilho e braço).` });
  });
  const topo = g.niveis[g.niveis.length - 1] ?? 0;
  if (topo + 200 > d.altura) avisos.push({ nivel: 'erro', texto: `O último nível (${topo} mm) está acima do topo das colunas (${d.altura} mm).` });
  const topoCarga = topo + pal.alturaCarga;
  if (d.altura > cfg.checklist.peDireito) avisos.push({ nivel: 'erro', texto: `Colunas de ${d.altura} mm passam do pé-direito (${cfg.checklist.peDireito} mm).` });
  else if (topoCarga > cfg.checklist.peDireito) avisos.push({ nivel: 'alerta', texto: `A carga do último nível chega a ${topoCarga} mm, acima do pé-direito (${cfg.checklist.peDireito} mm).` });
  if (d.tipo === 'driveIn' && !d.contraventamentoFundo) avisos.push({ nivel: 'alerta', texto: 'Drive-in sem contraventamento no fundo: a estabilidade no sentido da rua precisa de outro travamento.' });
  if (!d.vigasTopo) avisos.push({ nivel: 'alerta', texto: 'Sem vigas de topo: as colunas ficam soltas no alto, no sentido da largura.' });
  avisos.push({ nivel: 'alerta', texto: 'Drive-in: pré-dimensionamento simplificado. A estabilidade global (contraventamentos e efeito das batidas) deve ser verificada no projeto executivo (NBR 15524 / FEM 10.2.07).' });
  return { avisos, ok: !avisos.some((a) => a.nivel === 'erro'), trilho, coluna };
}

export interface QuantitativosDriveIn {
  posicoes: number;
  cargaTotal: number;
  pesoAco: number;
  itens: ItemQuantitativo[];
}

export function quantitativosDriveIn(cfg: RackConfig): QuantitativosDriveIn {
  const d = cfg.driveIn;
  const g = geometriaDriveIn(cfg);
  const t = trilhoDe(d.trilho);
  const pc = perfilColuna(cfg.coluna.perfilId);
  const linhasX = g.colunasX.length;
  const linhasZ = g.quadrosZ.length;
  const colunas = linhasX * linhasZ;
  const nNiveis = g.niveis.length;
  // braços: um por lado de coluna que dá para uma rua, em cada nível
  const bracos = nNiveis * linhasZ * 2 * d.ruas;
  const trilhos = nNiveis * 2 * d.ruas;
  const mTrilho = (trilhos * g.profundidade) / 1000;
  const pesoColunas = colunas * pesoColunaM(pc, cfg.coluna.espessura) * (d.altura / 1000);
  const pesoTrilhos = mTrilho * t.pesoM;
  const itens: ItemQuantitativo[] = [
    { item: 'Coluna', descricao: `${codigoColuna(cfg.coluna.perfilId, cfg.coluna.espessura)} · ${d.altura} mm · ${cfg.coluna.acoId}`, quantidade: colunas, unidade: 'un', chave: 'colunaKg', pesoKg: pesoColunas },
    { item: 'Quadro (lateral)', descricao: `travamento das colunas ao longo da rua, a cada ${Math.round(g.quadrosZ[1] - g.quadrosZ[0])} mm`, quantidade: linhasX * (linhasZ - 1), unidade: 'un', chave: null },
    { item: 'Braço (console) do trilho', descricao: `um por lado de coluna, por nível`, quantidade: bracos, unidade: 'un', chave: 'braco' },
    { item: 'Trilho', descricao: `${t.nome} · ${Math.round(g.profundidade)} mm`, quantidade: trilhos, unidade: 'un', chave: 'longarinaKg', pesoKg: pesoTrilhos },
    { item: 'Guia de piso', descricao: `${Math.round(g.profundidade)} mm, dos dois lados de cada rua`, quantidade: 2 * d.ruas, unidade: 'un', chave: 'guiaPiso' },
    { item: 'Sapata', descricao: cfg.estrutura.sapata, quantidade: colunas, unidade: 'un', chave: 'sapata' },
    { item: 'Chumbador', descricao: '', quantidade: colunas * 2, unidade: 'un', chave: 'chumbador' },
  ];
  if (d.vigasTopo) itens.push({ item: 'Viga de topo', descricao: `${d.vaoRua + pc.b} mm, por cima de cada rua em cada linha de quadros`, quantidade: d.ruas * linhasZ, unidade: 'un', chave: 'travSuperior' });
  if (d.tipo === 'driveIn' && d.contraventamentoFundo) itens.push({ item: 'Contraventamento do fundo', descricao: 'X vertical no fundo, uma rua sim e outra não', quantidade: Math.ceil(d.ruas / 2), unidade: 'un', chave: 'travX' });
  if (cfg.checklist.protetorGuardRail) itens.push({ item: 'Protetor de coluna', descricao: 'Na entrada das ruas', quantidade: linhasX * (d.tipo === 'driveThrough' ? 2 : 1), unidade: 'un', chave: 'protetor' });
  return {
    posicoes: g.posicoes,
    cargaTotal: g.posicoes * d.cargaPalete,
    pesoAco: Math.round(pesoColunas + pesoTrilhos),
    itens,
  };
}

// ---------------------------------------------------------------- vistas 2D

const n = (v: number) => (Math.round(v * 10) / 10).toString();
const ret = (x: number, y: number, w: number, h: number, cls: string, extra = '') => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" class="${cls}"${extra}/>`;
const lin = (x1: number, y1: number, x2: number, y2: number, cls: string) => `<line x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" class="${cls}"/>`;
const txt = (x: number, y: number, t: string, fs: number, cls = 'd-txt', ancora = 'middle', rot = 0) =>
  `<text x="${n(x)}" y="${n(y)}" font-size="${n(fs)}" text-anchor="${ancora}" class="${cls}"${rot ? ` transform="rotate(${rot} ${n(x)} ${n(y)})"` : ''}>${t}</text>`;
const cotaH = (x1: number, x2: number, y: number, r: string, fs: number) => lin(x1, y, x2, y, 'd-cota') + lin(x1, y - fs * 0.45, x1, y + fs * 0.45, 'd-cota') + lin(x2, y - fs * 0.45, x2, y + fs * 0.45, 'd-cota') + txt((x1 + x2) / 2, y - fs * 0.45, r, fs, 'd-cota-txt');
const cotaV = (y1: number, y2: number, x: number, r: string, fs: number) => lin(x, y1, x, y2, 'd-cota') + lin(x - fs * 0.45, y1, x + fs * 0.45, y1, 'd-cota') + lin(x - fs * 0.45, y2, x + fs * 0.45, y2, 'd-cota') + txt(x - fs * 0.45, (y1 + y2) / 2, r, fs, 'd-cota-txt', 'middle', -90);
const svg = (cfg: RackConfig, vb: number[], corpo: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" class="desenho" viewBox="${vb.map(n).join(' ')}" preserveAspectRatio="xMidYMid meet" style="--c-col:${cfg.cores.coluna};--c-long:${cfg.cores.longarina};--c-trav:${cfg.cores.travamento};--c-carga:${cfg.cores.carga}">${corpo}</svg>`;

/** Frontal: olhando a entrada das ruas (largura × altura). */
function frontalDriveIn(cfg: RackConfig): string {
  const d = cfg.driveIn;
  const g = geometriaDriveIn(cfg);
  const t = trilhoDe(d.trilho);
  const pal = cfg.palete;
  const H = d.altura;
  const L = g.largura;
  const fs = Math.max(L, H * 1.4) / 52;
  let s = lin(-fs * 4, 0, L + fs * 4, 0, 'd-piso');
  for (const x of g.ruasX)
    for (const b of g.bases) {
      s += ret(x - pal.largura / 2 + 30, -(b + pal.alturaCarga), pal.largura - 60, pal.alturaCarga - 144, 'd-carga');
      s += ret(x - pal.largura / 2, -(b + 144), pal.largura, 144, 'd-palete');
    }
  g.colunasX.forEach((x, i) => {
    s += ret(x, -H, g.colB, H, 'd-col');
    for (const y of g.niveis) {
      // trilhos dos dois lados da coluna (quando há rua daquele lado)
      if (i > 0) s += ret(x - t.aba, -y, t.aba, 60, 'd-long');
      if (i < g.colunasX.length - 1) s += ret(x + g.colB, -y, t.aba, 60, 'd-long');
    }
  });
  if (d.vigasTopo) s += ret(0, -H, L, 80, 'd-trav-sup-marca');
  g.ruasX.forEach((x, i) => (s += txt(x, -H - fs * 0.7, `RUA ${i + 1}`, Math.min(fs * 0.9, d.vaoRua / 5), 'd-txt-cod')));
  g.niveis.forEach((y, i) => (s += lin(L + fs * 0.5, -y, L + fs * 1.6, -y, 'd-cota') + txt(L + fs * 2, -y + fs * 0.35, `N${i + 1}  +${y}`, fs * 0.9, 'd-txt', 'start')));
  s += cotaV(0, -H, -fs * 2.5, `${H}`, fs);
  s += cotaH(g.colunasX[0] + g.colB, g.colunasX[1], fs * 2.6, `rua ${d.vaoRua}`, fs);
  s += cotaH(0, L, fs * 5.2, `${d.ruas} rua(s) — ${Math.round(L)}`, fs);
  return svg(cfg, [-fs * 6, -H - fs * 3, L + fs * 16, H + fs * 10], s);
}

/** Lateral: ao longo de uma rua (profundidade × altura), com os paletes enfileirados. */
function lateralDriveIn(cfg: RackConfig): string {
  const d = cfg.driveIn;
  const g = geometriaDriveIn(cfg);
  const pal = cfg.palete;
  const H = d.altura;
  const P = g.profundidade;
  const fs = Math.max(P, H * 1.4) / 52;
  let s = lin(-fs * 4, 0, P + fs * 4, 0, 'd-piso');
  for (const b of g.bases)
    for (const z of g.paletesZ) {
      s += ret(z + 30, -(b + pal.alturaCarga), pal.profundidade - 60, pal.alturaCarga - 144, 'd-carga');
      s += ret(z, -(b + 144), pal.profundidade, 144, 'd-palete');
    }
  for (const y of g.niveis) s += ret(0, -y, P, 60, 'd-long');
  for (const z of g.quadrosZ) s += ret(z - g.colD / 2, -H, g.colD, H, 'd-col');
  // contraventamento do fundo (drive-in): X no último trecho visto de lado
  if (d.tipo === 'driveIn' && d.contraventamentoFundo) s += txt(P + fs * 0.6, -H / 2, 'contraventamento no fundo', fs * 0.7, 'd-txt', 'start', -90);
  s += txt(-fs * 1.2, -fs * 0.6, d.tipo === 'driveIn' ? 'ENTRADA ▶' : '◀ ▶', fs * 0.9, 'd-txt-cod', 'end');
  if (d.tipo === 'driveThrough') s += txt(P + fs * 1.2, -fs * 0.6, '◀ ENTRADA', fs * 0.9, 'd-txt-cod', 'start');
  s += cotaV(0, -H, -fs * 2.5, `${H}`, fs);
  s += cotaH(0, P, fs * 2.6, `${d.profundidadePaletes} paletes — ${Math.round(P)}`, fs);
  s += cotaH(g.quadrosZ[0], g.quadrosZ[1], fs * 5.2, `passo ${Math.round(g.quadrosZ[1] - g.quadrosZ[0])}`, fs);
  return svg(cfg, [-fs * 7, -H - fs * 3, P + fs * 14, H + fs * 10], s);
}

/** Planta: ruas lado a lado, colunas, trilhos e os paletes vistos de cima. */
function plantaDriveIn(cfg: RackConfig): string {
  const d = cfg.driveIn;
  const g = geometriaDriveIn(cfg);
  const pal = cfg.palete;
  const L = g.largura;
  const P = g.profundidade;
  const fs = Math.max(L, P * 1.2) / 50;
  let s = '';
  for (const x of g.ruasX) for (const z of g.paletesZ) s += ret(x - pal.largura / 2, z, pal.largura, pal.profundidade, 'd-mod');
  for (const x of g.colunasX) {
    s += lin(x + g.colB / 2, 0, x + g.colB / 2, P, 'd-trav');
    for (const z of g.quadrosZ) s += ret(x, z - g.colD / 2, g.colB, g.colD, 'd-col');
  }
  g.ruasX.forEach((x, i) => (s += txt(x, -fs * 0.8, `RUA ${i + 1}`, Math.min(fs, d.vaoRua / 4), 'd-txt-cod')));
  s += txt(L / 2, P + fs * 2, d.tipo === 'driveIn' ? '▲ ENTRADA DAS EMPILHADEIRAS (fundo fechado)' : '▲ ENTRADA DOS DOIS LADOS ▼', fs, 'd-txt');
  s += cotaH(0, L, -fs * 2.4, `${Math.round(L)}`, fs);
  s += cotaV(0, P, -fs * 2.5, `${Math.round(P)}`, fs);
  return svg(cfg, [-fs * 6, -fs * 5, L + fs * 12, P + fs * 9], s);
}

export type VistaDriveIn = 'frontal' | 'lateral' | 'planta';
export const desenhoDriveIn = (vista: VistaDriveIn, cfg: RackConfig): string => (vista === 'frontal' ? frontalDriveIn(cfg) : vista === 'lateral' ? lateralDriveIn(cfg) : plantaDriveIn(cfg));

/** HTML da vista (cabeçalho com totais + desenho), como o renderVista do porta-paletes. */
export function renderVistaDriveIn(vista: VistaDriveIn, cfg: RackConfig): string {
  const g = geometriaDriveIn(cfg);
  const d = cfg.driveIn;
  const titulos = { frontal: 'Vista frontal (entrada das ruas)', lateral: 'Vista lateral (ao longo da rua)', planta: 'Planta baixa' };
  const fichas = [`Ruas <b>${d.ruas}</b>`, `Paletes por rua <b>${d.profundidadePaletes}</b>`, `Níveis <b>${g.bases.length}</b>`, `Posições <b>${g.posicoes.toLocaleString('pt-BR')}</b>`];
  return `<div class="rc-v2d-topo"><h2>${titulos[vista]}</h2><div class="rc-fichas">${fichas.map((f) => `<span>${f}</span>`).join('')}</div><small>${d.tipo === 'driveIn' ? 'Drive-in' : 'Drive-through'} · cotas em mm</small><button type="button" class="rc-btn rc-btn-mini" data-baixar-svg title="Baixa esta vista como arquivo SVG">Baixar SVG</button></div><div class="rc-v2d-desenho">${desenhoDriveIn(vista, cfg)}</div>`;
}

/**
 * Encaixa o drive-in num espaço (largura × profundidade, mm): quantas ruas e quantos paletes por rua cabem.
 * Devolve o que mudou, ou null se nem uma rua com dois paletes cabe.
 */
export function encaixarDriveIn(cfg: RackConfig, largura: number, profundidade: number): { ruas: number; paletes: number } | null {
  const pc = perfilColuna(cfg.coluna.perfilId);
  const ruas = Math.floor((largura - pc.b) / (cfg.driveIn.vaoRua + pc.b));
  const paletes = Math.floor((profundidade - FOLGA_PROFUNDIDADE) / (cfg.palete.profundidade + FOLGA_PROFUNDIDADE));
  if (ruas < 1 || paletes < 2) return null;
  cfg.driveIn.ruas = Math.min(60, ruas);
  cfg.driveIn.profundidadePaletes = Math.min(15, paletes);
  return { ruas: cfg.driveIn.ruas, paletes: cfg.driveIn.profundidadePaletes };
}
