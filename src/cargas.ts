// Peças que formam um palete e a carga em cima dele, para a cena 3D. Funções puras (sem DOM):
// cada palete vira uma lista de caixas e cilindros com posição, tamanho, acabamento e cor.
// Medidas em mm; origem no centro da base do palete (y = 0 no piso do palete).

import { geometria, pisoNoVao, planosDoVao, xsPaletes } from './calculo.ts';
import { type CargaPosicao, type RackConfig, type TipoCarga, trocaDaPosicao } from './modelo.ts';

export type Acabamento = 'fosco' | 'pintado' | 'metal' | 'plastico' | 'filme';

export interface Peca {
  forma: 'caixa' | 'cilindro';
  acabamento: Acabamento;
  /** Centro da peça */
  x: number;
  y: number;
  z: number;
  /** Tamanho. Cilindro: sx = sz = diâmetro, sy = comprimento */
  sx: number;
  sy: number;
  sz: number;
  /** Cilindro deitado ao longo de X (bobinas); sem isso fica em pé */
  deitadoX?: boolean;
  /** Giro em torno do eixo vertical (rad) */
  giroY?: number;
  /** Cor sRGB 0xRRGGBB */
  cor: number;
}

/** Número pseudoaleatório estável (0..1) a partir de índices: a mesma posição sempre sorteia igual. */
export function sorteio(...k: number[]): number {
  let h = 0x811c9dc5;
  for (const v of k) {
    h ^= (v | 0) + 0x9e3779b9;
    h = Math.imul(h, 0x01000193);
    h ^= h >>> 13;
  }
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Escurece/clareia uma cor sRGB por um fator. */
export function tom(cor: number, f: number): number {
  const c = (d: number) => Math.min(255, Math.max(0, Math.round(((cor >> d) & 255) * f)));
  return (c(16) << 16) | (c(8) << 8) | c(0);
}

const MADEIRA = 0xb48c5c;

/** Palete de madeira (tipo PBR): tábuas de baixo, blocos, travessas e tábuas de cima. */
export function pecasPalete(w: number, d: number, alturaPalete: number, detalhado: boolean, semente: number): Peca[] {
  const k = alturaPalete / 144; // proporções do PBR de 144 mm
  const t = 22 * k;
  const b = 78 * k;
  const p: Peca[] = [];
  const madeira = (f: number) => tom(MADEIRA, 0.86 + f * 0.22);
  const tabua = (x: number, y: number, z: number, sx: number, sy: number, sz: number, i: number, escuro = 1): void => {
    p.push({ forma: 'caixa', acabamento: 'fosco', x, y, z, sx, sy, sz, cor: tom(madeira(sorteio(semente, i)), escuro) });
  };
  const xs = [-w / 2 + 50, 0, w / 2 - 50];
  const zs = [-d / 2 + 50, 0, d / 2 - 50];
  if (!detalhado) {
    tabua(0, alturaPalete - t / 2, 0, w, t, d, 1);
    xs.forEach((x, i) => tabua(x, (alturaPalete - t) / 2, 0, 100, alturaPalete - t, d, 10 + i, 0.85));
    return p;
  }
  zs.forEach((z, i) => tabua(0, t / 2, z, w, t, 100, i));
  let n = 10;
  for (const x of xs) for (const z of zs) tabua(x, t + b / 2, z, 100, b, 100, n++, 0.82);
  xs.forEach((x, i) => tabua(x, t + b + t / 2, 0, 100, t, d, 30 + i));
  const nTop = 5;
  const larg = (d - (nTop - 1) * 40) / nTop;
  for (let i = 0; i < nTop; i++) tabua(0, alturaPalete - t / 2, -d / 2 + larg / 2 + i * (larg + 40), w, t, larg, 40 + i);
  return p;
}

/** Tipo efetivo da posição (no "misto", sorteado por posição). */
export function tipoDaPosicao(tipo: TipoCarga, semente: number): Exclude<TipoCarga, 'misto'> {
  if (tipo !== 'misto') return tipo;
  const r = sorteio(semente, 77);
  return r < 0.45 ? 'caixas' : r < 0.65 ? 'sacaria' : r < 0.8 ? 'tambores' : r < 0.92 ? 'ibc' : 'bobinas';
}

/**
 * Carga sobre o palete. `base` = altura do palete; `alturaTotal` = palete + carga (cfg.palete.alturaCarga).
 * `corCarga` é a cor escolhida para a carga (usada no papelão e no bloco único).
 */
export function pecasCarga(tipo: Exclude<TipoCarga, 'misto'>, w: number, d: number, base: number, alturaTotal: number, corCarga: number, detalhado: boolean, semente: number): Peca[] {
  const H = Math.max(100, alturaTotal - base);
  const p: Peca[] = [];
  const caixa = (acabamento: Acabamento, x: number, y: number, z: number, sx: number, sy: number, sz: number, cor: number, giroY = 0): void => {
    p.push({ forma: 'caixa', acabamento, x, y, z, sx, sy, sz, cor, giroY });
  };
  const cil = (acabamento: Acabamento, x: number, y: number, z: number, diam: number, comp: number, cor: number, deitadoX = false): void => {
    p.push({ forma: 'cilindro', acabamento, x, y, z, sx: diam, sy: comp, sz: diam, cor, deitadoX });
  };

  switch (tipo) {
    case 'caixa':
      caixa('fosco', 0, base + H / 2, 0, w - 60, H, d - 60, corCarga);
      break;

    case 'caixas': {
      const W = w - 20;
      const D = d - 20;
      const nx = Math.max(1, Math.round(W / (detalhado ? 400 : 600)));
      const nz = Math.max(1, Math.round(D / (detalhado ? 300 : 600)));
      const ny = Math.max(1, Math.round(H / (detalhado ? 280 : 450)));
      const cx = W / nx;
      const cz = D / nz;
      const cy = H / ny;
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++)
          for (let k = 0; k < nz; k++) {
            // a camada de cima às vezes vem incompleta
            if (j === ny - 1 && ny > 1 && sorteio(semente, i, j, k) < 0.22) continue;
            const f = 0.88 + sorteio(semente, i, k, j, 5) * 0.22;
            caixa('fosco', -W / 2 + cx * (i + 0.5), base + cy * (j + 0.5), -D / 2 + cz * (k + 0.5), cx - 8, cy - 6, cz - 8, tom(corCarga, f));
          }
      // filme stretch envolvendo as camadas completas
      const hf = ny > 1 ? H - cy : H;
      if (detalhado) caixa('filme', 0, base + hf / 2 + 2, 0, W + 14, hf + 4, D + 14, 0xe8eef5);
      break;
    }

    case 'sacaria': {
      const camadas = Math.max(1, Math.floor(H / 150));
      const hc = H / camadas;
      const cores = [0xe9e3d2, 0xd9c7a0, 0xf1efe8];
      const corSaco = cores[Math.floor(sorteio(semente, 3) * cores.length)];
      for (let j = 0; j < camadas; j++) {
        const aoLongoX = j % 2 === 0;
        const n = aoLongoX ? Math.max(2, Math.round(w / 420)) : Math.max(2, Math.round(d / 420));
        for (let i = 0; i < n; i++) {
          const giro = (sorteio(semente, i, j) - 0.5) * 0.07;
          const f = 0.94 + sorteio(semente, j, i, 9) * 0.1;
          const y = base + hc * (j + 0.5);
          if (aoLongoX) caixa('fosco', -w / 2 + (w / n) * (i + 0.5), y, 0, w / n - 24, hc - 10, d - 40, tom(corSaco, f), giro);
          else caixa('fosco', 0, y, -d / 2 + (d / n) * (i + 0.5), w - 40, hc - 10, d / n - 24, tom(corSaco, f), giro);
        }
      }
      break;
    }

    case 'tambores': {
      const diam = Math.min(590, Math.min(w, d) / 2 - 20);
      const andares = H >= 1850 ? 2 : 1;
      const alt = Math.min(880, H / andares - 20);
      const nx = Math.max(1, Math.floor(w / (diam + 10)));
      const nz = Math.max(1, Math.floor(d / (diam + 10)));
      const cores = [0x1f5fa8, 0x1f5fa8, 0x2d7a3e, 0xc23b22, 0x2b2f36];
      for (let a = 0; a < andares; a++)
        for (let i = 0; i < nx; i++)
          for (let k = 0; k < nz; k++) {
            const cor = cores[Math.floor(sorteio(semente, a, i, k) * cores.length)];
            const x = -((nx - 1) * (diam + 10)) / 2 + i * (diam + 10);
            const z = -((nz - 1) * (diam + 10)) / 2 + k * (diam + 10);
            const y0 = base + a * (alt + 20);
            cil('pintado', x, y0 + alt / 2, z, diam, alt, cor);
            if (detalhado) {
              // aros e tampa
              for (const f of [0.33, 0.66]) cil('pintado', x, y0 + alt * f, z, diam + 12, 18, tom(cor, 0.75));
              cil('metal', x, y0 + alt + 4, z, diam - 30, 8, 0x9aa3ad);
            }
          }
      break;
    }

    case 'ibc': {
      const lx = Math.min(w, 1000) - 20;
      const lz = Math.min(d, 1200) - 20;
      const alt = Math.min(H, 1160);
      caixa('plastico', 0, base + alt / 2, 0, lx - 50, alt - 40, lz - 50, 0xf3f2ea);
      if (detalhado) {
        const e = 18;
        const cinza = 0x9aa3ad;
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) caixa('metal', (sx * (lx - e)) / 2, base + alt / 2, (sz * (lz - e)) / 2, e, alt, e, cinza);
        for (const f of [-1 / 3, 1 / 3]) {
          for (const sz of [-1, 1]) caixa('metal', f * lx, base + alt / 2, (sz * (lz - e)) / 2, e, alt, e, cinza);
          for (const sx of [-1, 1]) caixa('metal', (sx * (lx - e)) / 2, base + alt / 2, f * lz, e, alt, e, cinza);
        }
        for (const y of [e / 2, alt / 2, alt - e / 2]) {
          for (const sz of [-1, 1]) caixa('metal', 0, base + y, (sz * (lz - e)) / 2, lx, e, e, cinza);
          for (const sx of [-1, 1]) caixa('metal', (sx * (lx - e)) / 2, base + y, 0, e, e, lz, cinza);
        }
        cil('plastico', 0, base + alt + 15, 0, 160, 40, 0xdfe3e8);
      }
      break;
    }

    case 'bobinas': {
      const diam = Math.min(d * 0.92, H * 0.96);
      const comp = w * 0.84;
      const aco = tom(0xa7b0ba, 0.92 + sorteio(semente, 4) * 0.14);
      // berço de madeira para a bobina não rolar
      for (const sz of [-1, 1]) caixa('fosco', 0, base + 40, (sz * diam) / 3.2, comp, 80, 90, MADEIRA);
      cil('metal', 0, base + diam / 2, 0, diam, comp, aco, true);
      cil('metal', 0, base + diam / 2, 0, diam * 0.36, comp + 6, 0x3b4048, true);
      break;
    }
  }
  return p;
}

/** Uma posição de palete do projeto, no sistema da cena 3D (mm; estrutura centrada na origem). */
export interface PosicaoPalete {
  /** Identifica a posição (fileira, módulo, nível e lugar no nível) */
  chave: string;
  /** Centro do palete em X e Z; y = base do palete (altura do nível) */
  x: number;
  y: number;
  z: number;
  semente: number;
  /** Índice da fileira em geometria().fileiras */
  fileira: number;
  bloco: number;
  blocoId: string;
  mod: number;
  /** 'piso' ou id do nível */
  nivel: string;
  /** Carga inicial: troca do usuário, ou o padrão sorteado pela ocupação ('vazio' = sem palete) */
  tipo: CargaPosicao;
}

/** Todas as posições de palete, com a carga que cada uma começa tendo. */
export function posicoesPalete(cfg: RackConfig): PosicaoPalete[] {
  const g = geometria(cfg);
  const ox = -g.comprimento / 2;
  const oz = -g.larguraTotal / 2;
  const prof = cfg.dimensoes.profundidade;
  const lista: PosicaoPalete[] = [];
  if (!cfg.palete.mostrar) return lista;
  g.fileiras.forEach((f, fi) => {
    const zMeio = oz + f.z0 + prof / 2;
    const blocoId = cfg.layout.blocos[f.bloco].id;
    for (const v of f.vaos) {
      if (!v.paletes) continue;
      const niveis = [...(pisoNoVao(cfg, v) ? ['piso'] : []), ...planosDoVao(cfg, v).map((p) => p.id)];
      const alturas = [...(pisoNoVao(cfg, v) ? [0] : []), ...planosDoVao(cfg, v).map((p) => p.altura)];
      niveis.forEach((nivel, ni) =>
        xsPaletes(cfg, v).forEach((px, slot) => {
          const semente = Math.floor(sorteio(fi, v.indice, ni, slot) * 1e9);
          const troca = cfg.palete.trocas.length ? trocaDaPosicao(cfg, blocoId, v.indice, nivel) : null;
          const tipo: CargaPosicao = troca ? troca.tipo : sorteio(semente, 1) * 100 < cfg.palete.ocupacao ? cfg.palete.tipoCarga : 'vazio';
          lista.push({ chave: `${fi}:${v.indice}:${ni}:${slot}`, x: ox + v.x + px + cfg.palete.largura / 2, y: alturas[ni], z: zMeio, semente, fileira: fi, bloco: f.bloco, blocoId, mod: v.indice, nivel, tipo });
        }),
      );
    }
  });
  return lista;
}
