// Mezanino: plataforma metálica com pilares numa grade, vigas principais sobre os pilares (na direção Z),
// vigas secundárias entre as principais (na direção X, espaçadas sob o piso), piso, escadas, guarda-corpo e
// portões de palete. Pré-dimensionamento simplificado: secundária, principal (flexão e flecha) e pilar
// (flambagem). Catálogo de perfis de EXEMPLO, com as propriedades calculadas pela seção.
// Coordenadas em mm: x no comprimento, z na largura, y altura.

import type { Aviso, ItemQuantitativo } from './calculo.ts';
import { PISOS_MEZANINO, type ConfigMezanino, type RackConfig } from './modelo.ts';

const G = 9.81;
const E = 200000; // MPa
const GAMA_F = 1.4;
/** Peso próprio estimado das vigas (kg/m²), somado ao do piso */
const PESO_ESTRUTURA = 25;

export interface PerfilMezanino {
  id: string;
  nome: string;
  /** Altura e largura (mm) */
  h: number;
  b: number;
  /** Área (mm²), inércia (mm⁴) e módulo resistente (mm³) */
  A: number;
  I: number;
  W: number;
  /** Peso (kg/m) e aço (fy, MPa) */
  kgm: number;
  fy: number;
}

/** Tubo quadrado b × t */
function tubo(id: string, b: number, t: number): PerfilMezanino {
  const A = 4 * b * t - 4 * t * t;
  const I = (b ** 4 - (b - 2 * t) ** 4) / 12;
  return { id, nome: `Tubo ${b}×${b}×${String(t).replace('.', ',')}`, h: b, b, A, I, W: I / (b / 2), kgm: (A * 7.85) / 1000, fy: 300 };
}
/** U enrijecido h × b × d × t (dobrado) */
function ue(id: string, h: number, b: number, d: number, t: number): PerfilMezanino {
  const A = t * (h + 2 * b + 2 * d);
  const I = (t * h ** 3) / 12 + 2 * b * t * (h / 2) ** 2 + 2 * ((t * d ** 3) / 12 + d * t * (h / 2 - d / 2) ** 2);
  return { id, nome: `Ue ${h}×${b}×${d}×${String(t).replace('.', ',')}`, h, b, A, I, W: I / (h / 2), kgm: (A * 7.85) / 1000, fy: 250 };
}
/** Perfil I laminado (valores de tabela, aproximados) */
const laminado = (id: string, nome: string, h: number, b: number, kgm: number, I: number, W: number): PerfilMezanino => ({ id, nome, h, b, A: (kgm / 7.85) * 1000, I, W, kgm, fy: 345 });

export const PILARES_MEZANINO: PerfilMezanino[] = [tubo('TQ100', 100, 3), tubo('TQ120', 120, 3.75), tubo('TQ150', 150, 4.75), tubo('TQ200', 200, 6.3)];
export const VIGAS_MEZANINO: PerfilMezanino[] = [
  ue('UE150', 150, 60, 20, 2.65),
  ue('UE200', 200, 75, 25, 2.65),
  ue('UE250', 250, 85, 25, 3),
  laminado('W200', 'W 200 × 26,6', 207, 133, 26.6, 26.1e6, 252e3),
  laminado('W250', 'W 250 × 32,7', 258, 146, 32.7, 49.4e6, 383e3),
  laminado('W310', 'W 310 × 38,7', 310, 165, 38.7, 85.8e6, 554e3),
  laminado('W360', 'W 360 × 51', 355, 171, 51, 143e6, 806e3),
];
export const pilarDe = (id: string) => PILARES_MEZANINO.find((p) => p.id === id) ?? PILARES_MEZANINO[2];
export const vigaDe = (id: string) => VIGAS_MEZANINO.find((p) => p.id === id) ?? VIGAS_MEZANINO[4];
export const pisoDe = (id: string) => PISOS_MEZANINO.find((p) => p.id === id) ?? PISOS_MEZANINO[0];

export interface GeometriaMezanino {
  /** Linhas de pilares em X e em Z */
  pilaresX: number[];
  pilaresZ: number[];
  sx: number;
  sz: number;
  /** Linhas de vigas secundárias (z) */
  secundariasZ: number[];
  area: number;
  /** Escada: degraus e comprimento em planta */
  degraus: number;
  pisada: number;
  /** Guarda-corpo (mm) descontando escadas e portões */
  guardaCorpo: number;
}

export function geometriaMezanino(cfg: RackConfig): GeometriaMezanino {
  const m = cfg.mezanino;
  const nx = Math.max(1, Math.ceil(m.comprimento / m.vaoX));
  const nz = Math.max(1, Math.ceil(m.largura / m.vaoZ));
  const sx = m.comprimento / nx;
  const sz = m.largura / nz;
  const porVao = Math.max(1, Math.round(sz / m.passoSecundarias));
  const secundariasZ: number[] = [];
  for (let j = 0; j < nz; j++) for (let k = 0; k < porVao; k++) secundariasZ.push(j * sz + (k * sz) / porVao);
  secundariasZ.push(m.largura);
  const degraus = Math.ceil(m.altura / 180);
  const pisada = (degraus - 1) * 270;
  const perimetro = 2 * (m.comprimento + m.largura);
  return {
    pilaresX: Array.from({ length: nx + 1 }, (_, i) => i * sx),
    pilaresZ: Array.from({ length: nz + 1 }, (_, j) => j * sz),
    sx,
    sz,
    secundariasZ,
    area: (m.comprimento * m.largura) / 1e6,
    degraus,
    pisada,
    guardaCorpo: m.guardaCorpo ? Math.max(0, perimetro - m.escadas * 1100 - m.portoesPalete * 1600) : 0,
  };
}

export interface ResultadoPeca {
  nome: string;
  aproveitamento: number;
  /** O que mandou: tensão, flecha ou flambagem */
  criterio: string;
  ok: boolean;
}

export interface VerificacaoMezanino {
  avisos: Aviso[];
  ok: boolean;
  /** Carga total de cálculo (kg/m²): uso + piso + estrutura */
  cargaTotal: number;
  secundaria: ResultadoPeca;
  principal: ResultadoPeca;
  pilar: ResultadoPeca & { cargaKg: number };
}

/** Viga biapoiada com carga distribuída w (N/mm) no vão L: tensão e flecha (L/300) */
function viga(p: PerfilMezanino, w: number, L: number): { aproveitamento: number; criterio: string } {
  const M = (w * L * L) / 8;
  const tensao = (GAMA_F * M) / p.W / (p.fy / 1.1);
  const flecha = (5 * w * L ** 4) / (384 * E * p.I) / (L / 300);
  return tensao >= flecha ? { aproveitamento: tensao, criterio: 'tensão' } : { aproveitamento: flecha, criterio: 'flecha' };
}

export function verificarMezanino(cfg: RackConfig): VerificacaoMezanino {
  const m = cfg.mezanino;
  const g = geometriaMezanino(cfg);
  const piso = pisoDe(m.piso);
  const avisos: Aviso[] = [];
  const cargaTotal = m.carga + piso.peso + PESO_ESTRUTURA;
  const q = (cargaTotal * G) / 1e6; // N/mm²
  // secundária: faixa de piso do seu espaçamento, no vão entre principais (sx)
  const passo = g.sz / Math.max(1, Math.round(g.sz / m.passoSecundarias));
  const vs = vigaDe(m.vigaSecundaria);
  const rs = viga(vs, q * passo, g.sx);
  // principal: recebe as secundárias de meio vão de cada lado (largura de influência sx), no vão sz
  const vp = vigaDe(m.vigaPrincipal);
  const rp = viga(vp, q * g.sx, g.sz);
  // pilar interno: área de influência sx × sz, flambagem com a altura do piso
  const pl = pilarDe(m.pilar);
  const N = GAMA_F * q * g.sx * g.sz;
  const Lf = m.altura;
  const Ne = (Math.PI ** 2 * E * pl.I) / Lf ** 2;
  const lambda0 = Math.sqrt((pl.A * pl.fy) / Ne);
  const chi = lambda0 <= 1.5 ? 0.658 ** (lambda0 ** 2) : 0.877 / lambda0 ** 2;
  const NRd = (chi * pl.A * pl.fy) / 1.1;
  const pilar = { nome: pl.nome, aproveitamento: N / NRd, criterio: 'flambagem', ok: N / NRd <= 1, cargaKg: Math.round((q * g.sx * g.sz) / G) };
  const secundaria = { nome: vs.nome, ...rs, ok: rs.aproveitamento <= 1 };
  const principal = { nome: vp.nome, ...rp, ok: rp.aproveitamento <= 1 };
  for (const [peca, r] of [['Viga secundária', secundaria], ['Viga principal', principal], ['Pilar', pilar]] as const)
    if (!r.ok) avisos.push({ nivel: 'erro', texto: `${peca} ${r.nome} com ${(r.aproveitamento * 100).toFixed(0)}% de aproveitamento (${r.criterio}): troque o perfil ou diminua o vão.` });
  if (vp.h < vs.h) avisos.push({ nivel: 'alerta', texto: 'A viga principal é mais baixa que a secundária: a ligação fica complicada; use principal mais alta.' });
  if (passo > piso.vaoMax) avisos.push({ nivel: 'erro', texto: `${piso.nome} vence até ${piso.vaoMax} mm entre apoios; as secundárias estão a ${Math.round(passo)} mm.` });
  const livre = m.altura - vp.h - 50;
  if (livre < 2100) avisos.push({ nivel: 'erro', texto: `Altura livre embaixo de ${livre} mm (mínimo 2.100 mm para passagem).` });
  else if (livre < 2500) avisos.push({ nivel: 'alerta', texto: `Altura livre embaixo de ${livre} mm: confira com as máquinas e portas que vão passar.` });
  if (m.altura + 1100 > cfg.checklist.peDireito) avisos.push({ nivel: 'alerta', texto: `Piso a ${m.altura} mm com guarda-corpo de 1.100 mm passa do pé-direito (${cfg.checklist.peDireito} mm).` });
  if (m.escadas === 0) avisos.push({ nivel: 'erro', texto: 'Mezanino sem escada: precisa de pelo menos uma (NR-12 / NR-8).' });
  else if (g.area > 300 && m.escadas < 2) avisos.push({ nivel: 'alerta', texto: 'Mezanino grande com uma escada só: confira as rotas de fuga com o projeto de incêndio.' });
  if (!m.guardaCorpo) avisos.push({ nivel: 'erro', texto: 'Sem guarda-corpo: é obrigatório nas bordas (NR-8 e NBR 14718), com rodapé.' });
  avisos.push({ nivel: 'alerta', texto: 'Mezanino: pré-dimensionamento simplificado (catálogo de exemplo). Ligações, contraventamento, base dos pilares e o piso de concreto são do projeto executivo.' });
  return { avisos, ok: !avisos.some((a) => a.nivel === 'erro'), cargaTotal, secundaria, principal, pilar };
}

export interface QuantitativosMezanino {
  area: number;
  capacidade: number;
  pesoAco: number;
  itens: ItemQuantitativo[];
}

export function quantitativosMezanino(cfg: RackConfig): QuantitativosMezanino {
  const m = cfg.mezanino;
  const g = geometriaMezanino(cfg);
  const pl = pilarDe(m.pilar);
  const vp = vigaDe(m.vigaPrincipal);
  const vs = vigaDe(m.vigaSecundaria);
  const piso = pisoDe(m.piso);
  const pilares = g.pilaresX.length * g.pilaresZ.length;
  const principais = g.pilaresX.length * (g.pilaresZ.length - 1);
  const secundarias = (g.pilaresX.length - 1) * g.secundariasZ.length;
  const kg = pilares * pl.kgm * (m.altura / 1000) + principais * vp.kgm * (g.sz / 1000) + secundarias * vs.kgm * (g.sx / 1000);
  const mm = (v: number) => `${Math.round(v).toLocaleString('pt-BR')} mm`;
  const itens: ItemQuantitativo[] = [
    { item: 'Pilar', descricao: `${pl.nome} · ${mm(m.altura - vp.h)}`, quantidade: pilares, unidade: 'un', chave: 'colunaKg', pesoKg: pilares * pl.kgm * (m.altura / 1000) },
    { item: 'Viga principal', descricao: `${vp.nome} · ${mm(g.sz)}`, quantidade: principais, unidade: 'un', chave: 'longarinaKg', pesoKg: principais * vp.kgm * (g.sz / 1000) },
    { item: 'Viga secundária', descricao: `${vs.nome} · ${mm(g.sx)}`, quantidade: secundarias, unidade: 'un', chave: 'longarinaKg', pesoKg: secundarias * vs.kgm * (g.sx / 1000) },
    { item: 'Piso', descricao: piso.nome, quantidade: Math.round(g.area * 10) / 10, unidade: 'm²', chave: 'pisoM2' },
    { item: 'Placa de base', descricao: 'com 4 chumbadores', quantidade: pilares, unidade: 'un', chave: 'sapata' },
    { item: 'Chumbador', descricao: '', quantidade: pilares * 4, unidade: 'un', chave: 'chumbador' },
  ];
  if (m.escadas) itens.push({ item: 'Escada', descricao: `${g.degraus} degraus, 1.000 mm de largura, com corrimão`, quantidade: m.escadas, unidade: 'un', chave: 'escada' });
  if (g.guardaCorpo) itens.push({ item: 'Guarda-corpo com rodapé', descricao: '1.100 mm de altura', quantidade: Math.round(g.guardaCorpo / 100) / 10, unidade: 'm', chave: 'guardRail' });
  if (m.portoesPalete) itens.push({ item: 'Portão de palete', descricao: 'basculante, para carga por empilhadeira', quantidade: m.portoesPalete, unidade: 'un', chave: 'portaoPalete' });
  return { area: g.area, capacidade: Math.round(g.area * m.carga), pesoAco: Math.round(kg), itens };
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

/** Elevação ao longo de X (vista = frontal) ou de Z (lateral). */
function elevacao(cfg: RackConfig, eixo: 'x' | 'z'): string {
  const m = cfg.mezanino;
  const g = geometriaMezanino(cfg);
  const pl = pilarDe(m.pilar);
  const vp = vigaDe(m.vigaPrincipal);
  const vs = vigaDe(m.vigaSecundaria);
  const L = eixo === 'x' ? m.comprimento : m.largura;
  const linhas = eixo === 'x' ? g.pilaresX : g.pilaresZ;
  const H = m.altura;
  const fs = Math.max(L, (H + 1100) * 1.6) / 50;
  let s = lin(-fs * 4, 0, L + fs * 4, 0, 'd-piso');
  // na frontal (ao longo de X) aparecem as principais em corte e a secundária de borda; na lateral, a principal
  const viga = eixo === 'x' ? vs : vp;
  s += ret(0, -H, L, viga.h, 'd-long');
  s += ret(0, -H - 40, L, 40, 'd-trav-sup-marca');
  for (const x of linhas) s += ret(x - pl.b / 2, -(H - viga.h), pl.b, H - viga.h, 'd-col');
  if (m.guardaCorpo) {
    s += lin(0, -H - 1100, L, -H - 1100, 'd-pista');
    s += lin(0, -H - 550, L, -H - 550, 'd-trav');
    for (let x = 0; x <= L; x += 1500) s += lin(Math.min(x, L), -H, Math.min(x, L), -H - 1100, 'd-trav');
  }
  // escada na borda (vista de lado na frontal)
  if (m.escadas && eixo === 'x') {
    const x0 = L + 300;
    s += lin(x0, -H, x0 + g.pisada, 0, 'd-pista');
    for (let i = 1; i < g.degraus; i++) s += lin(x0 + (i - 1) * 270, -H + (i * H) / g.degraus, x0 + i * 270, -H + (i * H) / g.degraus, 'd-trav');
  }
  s += cotaV(0, -H, -fs * 2.5, `piso ${H}`, fs);
  s += cotaV(0, -(H - vp.h - 50), -fs * 5, `livre ${H - vp.h - 50}`, fs);
  s += cotaH(0, L, fs * 2.6, `${Math.round(L)}`, fs);
  if (linhas.length > 1) s += cotaH(linhas[0], linhas[1], fs * 5.2, `vão ${Math.round(linhas[1] - linhas[0])}`, fs);
  const extra = m.escadas && eixo === 'x' ? g.pisada + 600 : 0;
  return svg(cfg, [-fs * 8, -H - 1100 - fs * 3, L + extra + fs * 14, H + 1100 + fs * 11], s);
}

/** Planta: pilares, vigas principais e secundárias, escadas e portões. */
function plantaMezanino(cfg: RackConfig): string {
  const m = cfg.mezanino;
  const g = geometriaMezanino(cfg);
  const pl = pilarDe(m.pilar);
  const L = m.comprimento;
  const W = m.largura;
  const fs = Math.max(L, W * 1.3) / 50;
  let s = ret(0, 0, L, W, 'd-mod');
  for (const z of g.secundariasZ) s += lin(0, z, L, z, 'd-trav');
  for (const x of g.pilaresX) s += lin(x, 0, x, W, 'd-pista');
  for (const x of g.pilaresX) for (const z of g.pilaresZ) s += ret(x - pl.b / 2, z - pl.b / 2, pl.b, pl.b, 'd-col');
  // escadas na borda de baixo (z = 0, para fora); portões na borda de cima
  for (let i = 0; i < m.escadas; i++) {
    const x = ((i + 1) * L) / (m.escadas + 1);
    s += ret(x - 500, -g.pisada, 1000, g.pisada, 'd-fundo-esp');
    s += txt(x, -g.pisada / 2, 'ESCADA', Math.min(fs, 250), 'd-txt-cod', 'middle', -90);
  }
  for (let i = 0; i < m.portoesPalete; i++) {
    const x = ((i + 1) * L) / (m.portoesPalete + 1);
    s += ret(x - 750, W - 60, 1500, 120, 'd-prot');
    s += txt(x, W + fs * 1.4, 'PORTÃO', Math.min(fs, 250), 'd-txt-cod');
  }
  s += cotaH(0, L, -g.pisada - fs * 2, `${L}`, fs);
  s += cotaV(0, W, -fs * 2.5, `${W}`, fs);
  return svg(cfg, [-fs * 6, -g.pisada - fs * 5, L + fs * 12, W + g.pisada + fs * 10], s);
}

export type VistaMezanino = 'frontal' | 'lateral' | 'planta';
export const desenhoMezanino = (vista: VistaMezanino, cfg: RackConfig): string => (vista === 'frontal' ? elevacao(cfg, 'x') : vista === 'lateral' ? elevacao(cfg, 'z') : plantaMezanino(cfg));

export function renderVistaMezanino(vista: VistaMezanino, cfg: RackConfig): string {
  const m = cfg.mezanino;
  const g = geometriaMezanino(cfg);
  const titulos = { frontal: 'Vista frontal (comprimento)', lateral: 'Vista lateral (largura)', planta: 'Planta baixa (estrutura do piso)' };
  const fichas = [`Área <b>${g.area.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} m²</b>`, `Carga <b>${m.carga} kg/m²</b>`, `Pilares <b>${g.pilaresX.length * g.pilaresZ.length}</b>`, `Piso a <b>${m.altura} mm</b>`];
  return `<div class="rc-v2d-topo"><h2>${titulos[vista]}</h2><div class="rc-fichas">${fichas.map((x) => `<span>${x}</span>`).join('')}</div><small>Mezanino · cotas em mm</small><button type="button" class="rc-btn rc-btn-mini" data-baixar-svg title="Baixa esta vista como arquivo SVG">Baixar SVG</button></div><div class="rc-v2d-desenho">${desenhoMezanino(vista, cfg)}</div>`;
}
