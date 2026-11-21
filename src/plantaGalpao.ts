// Planta do galpão em SVG: paredes, docas, áreas (picking, recebimento, expedição), pilares, estantes
// de picking e as fileiras da estrutura. Usada no modo rápido para mostrar, ao vivo, como a estrutura
// ocupa o prédio e para comparar os arranjos. O desenho fica sempre com o comprimento do galpão na
// horizontal: assim "fileiras no comprimento" e "fileiras na largura" aparecem diferentes de verdade.
// Sem DOM: devolve o texto do SVG.

import { geometria } from './calculo.ts';
import { cenario } from './cenario.ts';
import type { RackConfig } from './modelo.ts';

const n = (v: number) => (Math.round(v * 10) / 10).toString();

export interface OpcoesPlanta {
  /** Miniatura: sem textos nem divisões de módulos */
  mini?: boolean;
}

/** O cenário pôs as fileiras ao longo da largura do galpão (o prédio aparece girado na cena)? */
export function fileirasNaLargura(cfg: RackConfig): boolean {
  if (cfg.galpao.orientacao !== 'auto') return cfg.galpao.orientacao === 'largura';
  const { comprimento: C, largura: L } = cfg.galpao;
  if (C === L || !cfg.cenario.galpao) return false;
  const x = cenario(cfg).medidas.x;
  return Math.abs(x - L) < Math.abs(x - C);
}

export function svgPlantaGalpao(cfg: RackConfig, o: OpcoesPlanta = {}): string {
  const cen = cenario(cfg);
  const g = geometria(cfg);
  const girado = cen.ativo && fileirasNaLargura(cfg);
  // cena (x, z) → desenho (u, v), com o comprimento do galpão na horizontal
  const uv = (x: number, z: number): [number, number] => (girado ? [z, x] : [x, z]);
  const ret = (x0: number, z0: number, x1: number, z1: number, cls: string): string => {
    const [a, b] = uv(x0, z0);
    const [c, d] = uv(x1, z1);
    return `<rect class="${cls}" x="${n(Math.min(a, c))}" y="${n(Math.min(b, d))}" width="${n(Math.abs(c - a))}" height="${n(Math.abs(d - b))}"/>`;
  };
  const prof = cfg.dimensoes.profundidade;
  const ox = -g.comprimento / 2;
  const oz = -g.larguraTotal / 2;

  // limites do desenho
  const lim = cen.ativo ? cen.interno : { x0: ox, x1: -ox, z0: oz, z1: -oz };
  const [u0, v0] = uv(lim.x0, lim.z0);
  const [u1, v1] = uv(lim.x1, lim.z1);
  const U0 = Math.min(u0, u1);
  const V0 = Math.min(v0, v1);
  const W = Math.abs(u1 - u0);
  const H = Math.abs(v1 - v0);
  const fs = Math.max(W, H) / (o.mini ? 26 : 38);
  const parede = Math.max(W, H) / 120;
  let s = '';

  if (cen.ativo) {
    s += `<rect class="p-piso" x="${n(U0)}" y="${n(V0)}" width="${n(W)}" height="${n(H)}"/>`;
    for (const z of cen.zonas) s += ret(z.x0, z.z0, z.x1, z.z1, `p-zona p-${z.tipo}`);
    for (const e of cen.estantes) s += ret(e.x0, e.z0, e.x1, e.z1, 'p-estante');
    for (const b of cen.bancadas) s += ret(b.x0, b.z0, b.x1, b.z1, 'p-estante');
  }

  // fileiras da estrutura (com a divisão dos módulos na planta grande)
  for (const f of g.fileiras) {
    const z0 = oz + f.z0;
    s += ret(ox, z0, ox + f.comprimento, z0 + prof, 'p-fileira');
    if (!o.mini && f.vaos.length <= 80)
      for (const qx of f.quadrosX.slice(1, -1)) {
        const [a, b] = uv(ox + qx + g.colB / 2, z0);
        const [c, d] = uv(ox + qx + g.colB / 2, z0 + prof);
        s += `<line class="p-divisa" x1="${n(a)}" y1="${n(b)}" x2="${n(c)}" y2="${n(d)}"/>`;
      }
    for (const v of f.vaos) if (v.tipo === 'tunel') s += ret(ox + v.x, z0, ox + v.x + v.largura, z0 + prof, 'p-tunel');
  }

  if (cen.ativo) {
    const tp = cen.tamPilar;
    for (const p of cen.pilares) s += ret(p.x - tp / 2, p.z - tp / 2, p.x + tp / 2, p.z + tp / 2, 'p-pilar');
    s += `<rect class="p-parede" x="${n(U0)}" y="${n(V0)}" width="${n(W)}" height="${n(H)}" stroke-width="${n(parede)}"/>`;
    // docas: portas na parede, com a marca do caminhão do lado de fora
    for (const d of cen.docas) {
      const zf = d.z + d.lado * parede * 0.5;
      s += ret(d.x - d.largura / 2, zf - parede * 0.9, d.x + d.largura / 2, zf + parede * 0.9, 'p-doca');
      s += ret(d.x - d.largura * 0.4, zf + d.lado * parede * 1.6, d.x + d.largura * 0.4, zf + d.lado * (parede * 1.6 + d.largura * 1.6), 'p-caminhao');
    }
    if (!o.mini) {
      const t = (x: number, z: number, texto: string, cls = 'p-txt') => {
        const [a, b] = uv(x, z);
        return `<text class="${cls}" x="${n(a)}" y="${n(b + fs * 0.35)}" font-size="${n(fs)}" text-anchor="middle">${texto}</text>`;
      };
      for (const z of cen.zonas) if (Math.min(z.x1 - z.x0, z.z1 - z.z0) > fs * 2.2) s += t((z.x0 + z.x1) / 2, (z.z0 + z.z1) / 2, z.nome);
      const m = (v: number) => `${(Math.round(v / 100) / 10).toLocaleString('pt-BR')} m`;
      s += `<text class="p-cota" x="${n(U0 + W / 2)}" y="${n(V0 - fs * 0.9)}" font-size="${n(fs)}" text-anchor="middle">${m(W)}</text>`;
      s += `<text class="p-cota" x="${n(U0 - fs * 0.9)}" y="${n(V0 + H / 2)}" font-size="${n(fs)}" text-anchor="middle" transform="rotate(-90 ${n(U0 - fs * 0.9)} ${n(V0 + H / 2)})">${m(H)}</text>`;
    }
  }

  const mx = o.mini ? fs * 0.6 : fs * 2.4;
  const myTopo = o.mini ? fs * 0.6 : fs * 2.4;
  // espaço para os caminhões do lado de fora
  const fora = cen.ativo && cen.docas.length ? (cen.docas[0].largura * 1.6 + parede * 2) : 0;
  const vb = [U0 - mx - (girado ? fora : 0), V0 - myTopo - (girado ? 0 : fora), W + mx * 2 + (girado ? fora * 2 : 0), H + myTopo + mx + (girado ? 0 : fora * 2)];
  return `<svg xmlns="http://www.w3.org/2000/svg" class="rc-planta-galpao" viewBox="${vb.map(n).join(' ')}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Planta do galpão">${s}</svg>`;
}

// cores fixas para a planta fora do app (proposta em PDF e Word): sem as variáveis do tema
const ESTILO_AUTONOMO =
  'text{font-family:"Segoe UI",Arial,sans-serif}.p-piso{fill:#f4f6f9}.p-parede{fill:none;stroke:#4b5563}' +
  '.p-fileira{fill:#2f6fd6;fill-opacity:.88}.p-divisa{stroke:rgba(255,255,255,.6);stroke-width:1;vector-effect:non-scaling-stroke}' +
  '.p-tunel{fill:#f2b705}.p-zona{fill-opacity:.22}.p-picking{fill:#14b8a6}.p-recebimento{fill:#3b82f6}.p-expedicao{fill:#f97316}' +
  '.p-estante{fill:#0f766e;fill-opacity:.7}.p-pilar{fill:#4b5563}.p-doca{fill:#f2b705}.p-caminhao{fill:#9ca3af}' +
  '.p-txt{fill:#1f2937;font-weight:600}.p-cota{fill:#4b5563}';

/** Planta independente (fundo branco e cores embutidas), para virar imagem na proposta. */
export function svgPlantaGalpaoAutonomo(cfg: RackConfig): string {
  const svg = svgPlantaGalpao(cfg);
  const vb = (svg.match(/viewBox="([^"]+)"/)?.[1] ?? '0 0 100 100').split(' ').map(Number);
  const fim = svg.indexOf('>') + 1;
  return svg.slice(0, fim) + `<style>${ESTILO_AUTONOMO}</style><rect x="${vb[0]}" y="${vb[1]}" width="${vb[2]}" height="${vb[3]}" fill="#fff"/>` + svg.slice(fim);
}

/** Ponto da cena (x, z) em mm para o desenho da planta (u, v). */
export function cenaParaPlanta(cfg: RackConfig, x: number, z: number): { u: number; v: number } {
  return cfg.cenario.galpao && fileirasNaLargura(cfg) ? { u: z, v: x } : { u: x, v: z };
}

/** Ponto do desenho da planta (u, v) para o sistema da cena (x, z), em mm. */
export function plantaParaCena(cfg: RackConfig, u: number, v: number): { x: number; z: number } {
  return cfg.cenario.galpao && fileirasNaLargura(cfg) ? { x: v, z: u } : { x: u, z: v };
}
