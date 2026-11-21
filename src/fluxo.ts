// Dinâmico (fluxo por gravidade, FIFO) e push back (carrinhos, LIFO): canais inclinados em profundidade
// dentro de módulos com quadros enfileirados e longarinas em cada linha de quadros. Aqui: geometria,
// pré-dimensionamento simplificado (longarina por linha de quadros e coluna), quantitativos e vistas 2D.
// Coordenadas em mm: x na largura (módulos lado a lado), z ao longo da pista (0 = lado alto, entrada),
// y altura. Usa do projeto: palete, coluna, aço da longarina, cores e pé-direito.

import { pesoColunaM, pesoLongarinaM, verificarColuna, verificarLongarina, type Aviso, type ItemQuantitativo, type ResultadoColuna, type ResultadoLongarina } from './calculo.ts';
import { aco, codigoColuna, codigoLongarina, perfilColuna, perfilLongarina } from './catalogo.ts';
import type { ConfigFluxo, RackConfig } from './modelo.ts';

export type SistemaFluxo = 'dinamico' | 'pushBack';
export const NOME_SISTEMA: Record<SistemaFluxo, string> = { dinamico: 'Dinâmico', pushBack: 'Push back' };

/** Folga lateral do palete no canal (mm, de cada lado) e entre paletes ao longo da pista */
const FOLGA_CANAL = 50;
const FOLGA_PISTA = 50;

export const sistemaDe = (cfg: RackConfig): SistemaFluxo => (cfg.produto === 'pushBack' ? 'pushBack' : 'dinamico');
export const fluxoDe = (cfg: RackConfig): ConfigFluxo => cfg[sistemaDe(cfg)];

export interface GeometriaFluxo {
  colB: number;
  colD: number;
  /** Largura de um canal e vão entre colunas (mm) */
  canal: number;
  vao: number;
  largura: number;
  /** Comprimento da pista (mm) e queda de uma ponta à outra */
  profundidade: number;
  queda: number;
  colunasX: number[];
  quadrosZ: number[];
  /** Centro de cada canal (x) */
  canaisX: number[];
  /** Altura de entrada (lado alto) de cada nível */
  niveis: number[];
  /** Início (z) de cada palete ao longo da pista */
  paletesZ: number[];
  posicoes: number;
}

export function geometriaFluxo(cfg: RackConfig): GeometriaFluxo {
  const f = fluxoDe(cfg);
  const pc = perfilColuna(cfg.coluna.perfilId);
  const pal = cfg.palete;
  const canal = pal.largura + 2 * FOLGA_CANAL;
  const vao = f.canais * canal + FOLGA_CANAL;
  // entrada e saída: 300 mm (dinâmico: freio de saída e separador)
  const pontas = sistemaDe(cfg) === 'dinamico' ? 450 : 300;
  const profundidade = f.profundidadePaletes * (pal.profundidade + FOLGA_PISTA) + pontas;
  const nQuadros = Math.max(2, Math.ceil(profundidade / f.passoProfundidade) + 1);
  const passo = profundidade / (nQuadros - 1);
  const colunasX = Array.from({ length: f.modulos + 1 }, (_, i) => i * (vao + pc.b));
  return {
    colB: pc.b,
    colD: pc.d,
    canal,
    vao,
    largura: colunasX[colunasX.length - 1] + pc.b,
    profundidade,
    queda: (profundidade * f.inclinacao) / 100,
    colunasX,
    quadrosZ: Array.from({ length: nQuadros }, (_, k) => k * passo),
    canaisX: colunasX.slice(0, -1).flatMap((x) => Array.from({ length: f.canais }, (_, k) => x + pc.b + FOLGA_CANAL / 2 + (k + 0.5) * canal)),
    niveis: f.niveis.map((n) => n.altura),
    paletesZ: Array.from({ length: f.profundidadePaletes }, (_, k) => pontas / 2 + k * (pal.profundidade + FOLGA_PISTA)),
    posicoes: f.modulos * f.canais * f.profundidadePaletes * f.niveis.length,
  };
}

/** Altura da pista no ponto z (desce com a inclinação a partir do lado alto) */
export const alturaNaPista = (cfg: RackConfig, nivel: number, z: number): number => nivel - (z * fluxoDe(cfg).inclinacao) / 100;

export interface VerificacaoFluxo {
  avisos: Aviso[];
  ok: boolean;
  /** Longarina mais carregada (linha de quadros interna) */
  longarina: ResultadoLongarina & { cargaKg: number };
  coluna: ResultadoColuna;
}

export function verificarFluxo(cfg: RackConfig): VerificacaoFluxo {
  const f = fluxoDe(cfg);
  const sis = sistemaDe(cfg);
  const g = geometriaFluxo(cfg);
  const pal = cfg.palete;
  const avisos: Aviso[] = [];
  // carga de um nível de um módulo, repartida pelas longarinas internas (as das pontas levam meio trecho)
  const porNivel = f.canais * f.profundidadePaletes * f.cargaPalete;
  const cargaViga = porNivel / Math.max(1, g.quadrosZ.length - 1);
  const pl = perfilLongarina(f.longarinaId);
  const rl = verificarLongarina(pl, f.espessura, aco(cfg.longarinaAcoId).fy, g.vao, 2 * cargaViga);
  const longarina = { ...rl, cargaKg: Math.round(cargaViga) };
  if (!rl.ok) avisos.push({ nivel: 'erro', texto: `Longarina ${codigoLongarina(f.longarinaId, f.espessura)} com ${(rl.aproveitamento * 100).toFixed(0)}% de aproveitamento (≈ ${Math.round(cargaViga)} kg em ${g.vao} mm; capacidade ≈ ${Math.round(rl.capacidade / 2)} kg).` });
  // coluna interna: em cada nível recebe meia longarina de cada módulo vizinho
  const equivalente: RackConfig = {
    ...cfg,
    dimensoes: { ...cfg.dimensoes, altura: f.altura },
    planos: f.niveis.map((n) => ({ id: n.id, altura: n.altura, carga: 2 * cargaViga, longarinaId: f.longarinaId, espessura: f.espessura, picking: false })),
  };
  const coluna = verificarColuna(equivalente);
  if (!coluna.ok) avisos.push({ nivel: 'erro', texto: `Coluna ${codigoColuna(cfg.coluna.perfilId, cfg.coluna.espessura)} com ${(coluna.aproveitamento * 100).toFixed(0)}% de aproveitamento (≈ ${coluna.capacidadeKg} kg por coluna).` });
  // inclinação recomendada
  const [imin, imax] = sis === 'dinamico' ? [3, 5] : [2, 4];
  if (f.inclinacao < imin || f.inclinacao > imax) avisos.push({ nivel: 'alerta', texto: `Inclinação de ${f.inclinacao}%: o usual no ${NOME_SISTEMA[sis].toLowerCase()} é de ${imin}% a ${imax}% (com palete e roletes do fabricante).` });
  if (sis === 'pushBack' && f.profundidadePaletes > 5) avisos.push({ nivel: 'alerta', texto: `Push back com ${f.profundidadePaletes} paletes por canal: o usual é até 5.` });
  if (sis === 'dinamico' && f.profundidadePaletes > 6 && f.cargaPalete > 800) avisos.push({ nivel: 'alerta', texto: 'Canal longo com palete pesado: confirme os freios e o separador de saída com o fabricante dos roletes.' });
  // alturas: a carga cabe entre os níveis (as pistas são paralelas) e o nível de baixo não encosta no piso
  const ESPESSURA_PISTA = 150;
  g.niveis.forEach((y, i) => {
    const prox = g.niveis[i + 1];
    if (prox !== undefined && prox - y - ESPESSURA_PISTA - pal.alturaCarga < 75) avisos.push({ nivel: 'erro', texto: `Entre os níveis de ${y} e ${prox} mm a carga de ${pal.alturaCarga} mm não cabe (pista + folga de ${ESPESSURA_PISTA + 75} mm).` });
  });
  const baixo = (g.niveis[0] ?? 0) - g.queda;
  if (baixo < 100) avisos.push({ nivel: 'erro', texto: `Com ${f.inclinacao}% de inclinação o primeiro nível desce ${Math.round(g.queda)} mm e chega a ${Math.round(baixo)} mm do piso na saída (mínimo 100 mm): suba o primeiro nível.` });
  const topo = g.niveis[g.niveis.length - 1] ?? 0;
  if (topo + 200 > f.altura) avisos.push({ nivel: 'erro', texto: `O último nível (${topo} mm na entrada) está acima do topo das colunas (${f.altura} mm).` });
  if (f.altura > cfg.checklist.peDireito) avisos.push({ nivel: 'erro', texto: `Colunas de ${f.altura} mm passam do pé-direito (${cfg.checklist.peDireito} mm).` });
  else if (topo + ESPESSURA_PISTA + pal.alturaCarga > cfg.checklist.peDireito) avisos.push({ nivel: 'alerta', texto: 'A carga do último nível passa do pé-direito na entrada.' });
  avisos.push({ nivel: 'alerta', texto: `${NOME_SISTEMA[sis]}: pré-dimensionamento simplificado. Roletes, freios${sis === 'pushBack' ? ', carrinhos' : ''} e a estabilidade do conjunto são do projeto executivo e do fabricante.` });
  return { avisos, ok: !avisos.some((a) => a.nivel === 'erro'), longarina, coluna };
}

export interface QuantitativosFluxo {
  posicoes: number;
  cargaTotal: number;
  pesoAco: number;
  itens: ItemQuantitativo[];
}

export function quantitativosFluxo(cfg: RackConfig): QuantitativosFluxo {
  const f = fluxoDe(cfg);
  const sis = sistemaDe(cfg);
  const g = geometriaFluxo(cfg);
  const pc = perfilColuna(cfg.coluna.perfilId);
  const pl = perfilLongarina(f.longarinaId);
  const linhasX = g.colunasX.length;
  const linhasZ = g.quadrosZ.length;
  const colunas = linhasX * linhasZ;
  const nNiveis = g.niveis.length;
  const canaisNiveis = f.modulos * f.canais * nNiveis;
  const longarinas = f.modulos * nNiveis * linhasZ;
  const pesoColunas = colunas * pesoColunaM(pc, cfg.coluna.espessura) * (f.altura / 1000);
  const pesoLong = longarinas * pesoLongarinaM(pl, f.espessura) * (g.vao / 1000);
  const comp = `${Math.round(g.profundidade)} mm`;
  const itens: ItemQuantitativo[] = [
    { item: 'Coluna', descricao: `${codigoColuna(cfg.coluna.perfilId, cfg.coluna.espessura)} · ${f.altura} mm · ${cfg.coluna.acoId}`, quantidade: colunas, unidade: 'un', chave: 'colunaKg', pesoKg: pesoColunas },
    { item: 'Quadro (lateral)', descricao: `travamento ao longo da pista, a cada ${Math.round(g.quadrosZ[1] - g.quadrosZ[0])} mm`, quantidade: linhasX * (linhasZ - 1), unidade: 'un', chave: null },
    { item: 'Longarina', descricao: `${codigoLongarina(f.longarinaId, f.espessura)} · L ${g.vao} mm (uma por linha de quadros e nível)`, quantidade: longarinas, unidade: 'un', chave: 'longarinaKg', pesoKg: pesoLong },
  ];
  if (sis === 'dinamico') {
    itens.push(
      { item: 'Pista de roletes', descricao: `${comp}, ${f.inclinacao}% (duas por canal)`, quantidade: 2 * canaisNiveis, unidade: 'un', chave: 'pistaRoletes' },
      { item: 'Rolete freio', descricao: 'um a cada dois paletes, por pista', quantidade: 2 * canaisNiveis * Math.ceil(f.profundidadePaletes / 2), unidade: 'un', chave: 'freio' },
      { item: 'Separador de saída', descricao: 'retém o 2º palete enquanto o 1º é retirado', quantidade: canaisNiveis, unidade: 'un', chave: 'separador' },
      { item: 'Guia de entrada', descricao: 'centraliza o palete no canal', quantidade: canaisNiveis, unidade: 'un', chave: 'guiaEntrada' },
    );
  } else {
    itens.push(
      { item: 'Trilho do push back', descricao: `${comp}, ${f.inclinacao}% (par por canal)`, quantidade: 2 * canaisNiveis, unidade: 'un', chave: 'trilhoPushBack' },
      { item: 'Carrinho', descricao: `${f.profundidadePaletes - 1} por canal (o último palete apoia nos trilhos)`, quantidade: (f.profundidadePaletes - 1) * canaisNiveis, unidade: 'un', chave: 'carrinho' },
      { item: 'Batente frontal', descricao: 'um por canal', quantidade: canaisNiveis, unidade: 'un', chave: 'batente' },
    );
  }
  itens.push(
    { item: 'Sapata', descricao: cfg.estrutura.sapata, quantidade: colunas, unidade: 'un', chave: 'sapata' },
    { item: 'Chumbador', descricao: '', quantidade: colunas * 2, unidade: 'un', chave: 'chumbador' },
  );
  if (cfg.checklist.protetorGuardRail) itens.push({ item: 'Protetor de coluna', descricao: sis === 'dinamico' ? 'Na carga e na retirada' : 'No corredor', quantidade: linhasX * (sis === 'dinamico' ? 2 : 1), unidade: 'un', chave: 'protetor' });
  return { posicoes: g.posicoes, cargaTotal: g.posicoes * f.cargaPalete, pesoAco: Math.round(pesoColunas + pesoLong), itens };
}

// ---------------------------------------------------------------- vistas 2D

const n = (v: number) => (Math.round(v * 10) / 10).toString();
const ret = (x: number, y: number, w: number, h: number, cls: string) => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" class="${cls}"/>`;
const lin = (x1: number, y1: number, x2: number, y2: number, cls: string) => `<line x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" class="${cls}"/>`;
const txt = (x: number, y: number, t: string, fs: number, cls = 'd-txt', ancora = 'middle', rot = 0) =>
  `<text x="${n(x)}" y="${n(y)}" font-size="${n(fs)}" text-anchor="${ancora}" class="${cls}"${rot ? ` transform="rotate(${rot} ${n(x)} ${n(y)})"` : ''}>${t}</text>`;
const cotaH = (x1: number, x2: number, y: number, r: string, fs: number) => lin(x1, y, x2, y, 'd-cota') + lin(x1, y - fs * 0.45, x1, y + fs * 0.45, 'd-cota') + lin(x2, y - fs * 0.45, x2, y + fs * 0.45, 'd-cota') + txt((x1 + x2) / 2, y - fs * 0.45, r, fs, 'd-cota-txt');
const cotaV = (y1: number, y2: number, x: number, r: string, fs: number) => lin(x, y1, x, y2, 'd-cota') + lin(x - fs * 0.45, y1, x + fs * 0.45, y1, 'd-cota') + lin(x - fs * 0.45, y2, x + fs * 0.45, y2, 'd-cota') + txt(x - fs * 0.45, (y1 + y2) / 2, r, fs, 'd-cota-txt', 'middle', -90);
const svg = (cfg: RackConfig, vb: number[], corpo: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" class="desenho" viewBox="${vb.map(n).join(' ')}" preserveAspectRatio="xMidYMid meet" style="--c-col:${cfg.cores.coluna};--c-long:${cfg.cores.longarina};--c-trav:${cfg.cores.travamento};--c-carga:${cfg.cores.carga}">${corpo}</svg>`;

/** Frontal: o lado da carga (largura × altura), um palete por canal e nível. */
function frontalFluxo(cfg: RackConfig): string {
  const f = fluxoDe(cfg);
  const g = geometriaFluxo(cfg);
  const pal = cfg.palete;
  const H = f.altura;
  const L = g.largura;
  const fs = Math.max(L, H * 1.4) / 52;
  let s = lin(-fs * 4, 0, L + fs * 4, 0, 'd-piso');
  for (const x of g.canaisX)
    for (const y of g.niveis) {
      s += ret(x - pal.largura / 2 + 30, -(y + 150 + pal.alturaCarga - 144), pal.largura - 60, pal.alturaCarga - 144, 'd-carga');
      s += ret(x - pal.largura / 2, -(y + 150), pal.largura, 144, 'd-palete');
      s += ret(x - pal.largura / 2 + 40, -(y + 150) + 144, pal.largura - 80, 30, 'd-long');
    }
  g.colunasX.forEach((x, i) => {
    s += ret(x, -H, g.colB, H, 'd-col');
    if (i < g.colunasX.length - 1) for (const y of g.niveis) s += ret(x + g.colB, -y, g.vao, perfilLongarina(f.longarinaId).h, 'd-long');
  });
  g.niveis.forEach((y, i) => (s += lin(L + fs * 0.5, -y, L + fs * 1.6, -y, 'd-cota') + txt(L + fs * 2, -y + fs * 0.35, `N${i + 1}  +${y}`, fs * 0.9, 'd-txt', 'start')));
  s += cotaV(0, -H, -fs * 2.5, `${H}`, fs);
  s += cotaH(g.colunasX[0] + g.colB, g.colunasX[1], fs * 2.6, `vão ${g.vao} (${f.canais} canal(is))`, fs);
  s += cotaH(0, L, fs * 5.2, `${f.modulos} módulo(s) — ${Math.round(L)}`, fs);
  return svg(cfg, [-fs * 6, -H - fs * 3, L + fs * 16, H + fs * 10], s);
}

/** Lateral: ao longo do canal, com as pistas inclinadas e os paletes. */
function lateralFluxo(cfg: RackConfig): string {
  const f = fluxoDe(cfg);
  const sis = sistemaDe(cfg);
  const g = geometriaFluxo(cfg);
  const pal = cfg.palete;
  const H = f.altura;
  const P = g.profundidade;
  const fs = Math.max(P, H * 1.4) / 52;
  const k = f.inclinacao / 100;
  let s = lin(-fs * 4, 0, P + fs * 4, 0, 'd-piso');
  for (const y of g.niveis) {
    s += lin(0, -y - 140, P, -(y - P * k) - 140, 'd-pista');
    for (const z of g.paletesZ) {
      const base = y + 150 - (z + pal.profundidade / 2) * k;
      s += `<g transform="rotate(${n((Math.atan(k) * 180) / Math.PI)} ${n(z + pal.profundidade / 2)} ${n(-base)})">${ret(z + 30, -(base + pal.alturaCarga - 144) - 144 + 144, pal.profundidade - 60, pal.alturaCarga - 144, 'd-carga')}${ret(z, -base - 144, pal.profundidade, 144, 'd-palete')}</g>`;
    }
  }
  for (const z of g.quadrosZ) s += ret(z - g.colD / 2, -H, g.colD, H, 'd-col');
  s += txt(-fs * 1.2, -fs * 0.6, sis === 'dinamico' ? 'CARGA ▶' : 'CARGA E RETIRADA ▶', fs * 0.9, 'd-txt-cod', 'end');
  if (sis === 'dinamico') s += txt(P + fs * 1.2, -fs * 0.6, '▶ RETIRADA', fs * 0.9, 'd-txt-cod', 'start');
  s += cotaV(0, -H, -fs * 2.5, `${H}`, fs);
  s += cotaH(0, P, fs * 2.6, `${f.profundidadePaletes} paletes — ${Math.round(P)} · ${f.inclinacao}% (queda ${Math.round(g.queda)})`, fs);
  return svg(cfg, [-fs * 9, -H - fs * 3, P + fs * 18, H + fs * 10], s);
}

/** Planta: módulos e canais vistos de cima. */
function plantaFluxo(cfg: RackConfig): string {
  const f = fluxoDe(cfg);
  const sis = sistemaDe(cfg);
  const g = geometriaFluxo(cfg);
  const pal = cfg.palete;
  const L = g.largura;
  const P = g.profundidade;
  const fs = Math.max(L, P * 1.2) / 50;
  let s = '';
  for (const x of g.canaisX) for (const z of g.paletesZ) s += ret(x - pal.largura / 2, z, pal.largura, pal.profundidade, 'd-mod');
  for (const x of g.colunasX) {
    s += lin(x + g.colB / 2, 0, x + g.colB / 2, P, 'd-trav');
    for (const z of g.quadrosZ) s += ret(x, z - g.colD / 2, g.colB, g.colD, 'd-col');
  }
  for (const z of g.quadrosZ) for (let i = 0; i < f.modulos; i++) s += lin(g.colunasX[i] + g.colB, z, g.colunasX[i + 1], z, 'd-long');
  s += txt(L / 2, -fs * 1.2, sis === 'dinamico' ? '▼ CARGA' : '▼ CARGA E RETIRADA', fs, 'd-txt-cod');
  if (sis === 'dinamico') s += txt(L / 2, P + fs * 2, '▼ RETIRADA (picking)', fs, 'd-txt-cod');
  s += cotaH(0, L, -fs * 3, `${Math.round(L)}`, fs);
  s += cotaV(0, P, -fs * 2.5, `${Math.round(P)}`, fs);
  return svg(cfg, [-fs * 6, -fs * 5.5, L + fs * 12, P + fs * 10], s);
}

export type VistaFluxo = 'frontal' | 'lateral' | 'planta';
export const desenhoFluxo = (vista: VistaFluxo, cfg: RackConfig): string => (vista === 'frontal' ? frontalFluxo(cfg) : vista === 'lateral' ? lateralFluxo(cfg) : plantaFluxo(cfg));

export function renderVistaFluxo(vista: VistaFluxo, cfg: RackConfig): string {
  const f = fluxoDe(cfg);
  const g = geometriaFluxo(cfg);
  const titulos = { frontal: 'Vista frontal (lado da carga)', lateral: 'Vista lateral (ao longo do canal)', planta: 'Planta baixa' };
  const fichas = [`Módulos <b>${f.modulos}</b>`, `Canais <b>${f.modulos * f.canais}</b>`, `Paletes por canal <b>${f.profundidadePaletes}</b>`, `Posições <b>${g.posicoes.toLocaleString('pt-BR')}</b>`];
  return `<div class="rc-v2d-topo"><h2>${titulos[vista]}</h2><div class="rc-fichas">${fichas.map((x) => `<span>${x}</span>`).join('')}</div><small>${NOME_SISTEMA[sistemaDe(cfg)]} · inclinação ${f.inclinacao}% · cotas em mm</small><button type="button" class="rc-btn rc-btn-mini" data-baixar-svg title="Baixa esta vista como arquivo SVG">Baixar SVG</button></div><div class="rc-v2d-desenho">${desenhoFluxo(vista, cfg)}</div>`;
}

/** Ajusta os níveis ao palete do projeto quando não cabem (carga + 250 mm entre eles; o primeiro acima do piso na saída). */
export function ajustarFluxoAoPalete(cfg: RackConfig, novoId: () => string): string[] {
  const f = fluxoDe(cfg);
  const erros = verificarFluxo(cfg).avisos.filter((a) => a.nivel === 'erro').map((a) => a.texto);
  if (!erros.some((e) => e.startsWith('Entre os níveis') || e.includes('do piso na saída') || e.includes('acima do topo'))) return [];
  const g = geometriaFluxo(cfg);
  const passo = Math.ceil((cfg.palete.alturaCarga + 250) / 50) * 50;
  const primeiro = Math.ceil((g.queda + 150) / 50) * 50;
  const topoMax = Math.min(f.altura - 300, cfg.checklist.peDireito - cfg.palete.alturaCarga - 250);
  const alturas: number[] = [];
  for (let y = primeiro; y <= topoMax && alturas.length < 8; y += passo) alturas.push(y);
  if (!alturas.length) return [];
  f.niveis = alturas.map((altura) => ({ id: novoId(), altura }));
  return [`${alturas.length} nível(is) a cada ${passo} mm`];
}

/** Encaixa o dinâmico / push back num espaço (largura × profundidade, mm): módulos e paletes por canal. */
export function encaixarFluxo(cfg: RackConfig, largura: number, profundidade: number): { modulos: number; paletes: number } | null {
  const f = fluxoDe(cfg);
  const sis = sistemaDe(cfg);
  const pc = perfilColuna(cfg.coluna.perfilId);
  const vao = f.canais * (cfg.palete.largura + 2 * FOLGA_CANAL) + FOLGA_CANAL;
  const modulos = Math.floor((largura - pc.b) / (vao + pc.b));
  const pontas = sis === 'dinamico' ? 450 : 300;
  const max = sis === 'pushBack' ? 6 : 20;
  const paletes = Math.min(max, Math.floor((profundidade - pontas) / (cfg.palete.profundidade + FOLGA_PISTA)));
  if (modulos < 1 || paletes < 2) return null;
  f.modulos = Math.min(60, modulos);
  f.profundidadePaletes = paletes;
  return { modulos: f.modulos, paletes };
}
