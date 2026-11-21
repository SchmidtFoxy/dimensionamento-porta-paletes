// Gera os ícones do aplicativo (PNG) em public/, sem depender de bibliotecas de imagem:
//   node ferramentas/gerar-icones.mjs
// O desenho é um porta-paletes estilizado sobre fundo em degradê, com cantos arredondados,
// sombras e brilho. É o mesmo desenho da animação de abertura (src/abertura.ts): se mudar
// as formas aqui, mude lá também.
// O fundo ocupa a imagem toda e o desenho fica na área central, para servir como ícone "maskable".

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const pasta = resolve(dirname(fileURLToPath(import.meta.url)), '../public');
mkdirSync(pasta, { recursive: true });

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

// Formas na grade de 512: retângulo arredondado com degradê vertical (cor de cima -> cor de baixo).
// [x, y, largura, altura, raio, corTopo, corBase, opacidade]
const caixa = (x, y) => [
  [x + 4, y + 8, 84, 62, 10, '#000000', '#000000', 0.28], // sombra
  [x, y, 84, 62, 9, '#f3d9ad', '#c9a36d', 1],
  [x + 36, y, 12, 62, 0, '#b8894f', '#a37741', 0.55], // fita
  [x, y, 84, 16, 9, '#ffffff', '#ffffff', 0.18], // brilho no topo
];
export const FORMAS = [
  // piso
  [86, 398, 340, 12, 6, '#aab6c8', '#7d899b', 1],
  // caixas (3 níveis × 2)
  ...[156, 246, 336].flatMap((y) => [...caixa(152, y), ...caixa(276, y)]),
  // longarinas
  [112, 222, 288, 20, 7, '#ffa257', '#ee5f12', 1],
  [112, 312, 288, 20, 7, '#ffa257', '#ee5f12', 1],
  [112, 222, 288, 6, 7, '#ffffff', '#ffffff', 0.22],
  [112, 312, 288, 6, 7, '#ffffff', '#ffffff', 0.22],
  // colunas
  ...[108, 243, 378].flatMap((x) => [
    [x + 5, 112, 26, 290, 8, '#000000', '#000000', 0.25],
    [x, 108, 26, 292, 8, '#6aa5ff', '#2456c8', 1],
    [x + 4, 112, 6, 284, 3, '#ffffff', '#ffffff', 0.28],
  ]),
].map(([x, y, w, h, r, c0, c1, a]) => ({ x, y, w, h, r, c0: hex(c0), c1: hex(c1), a }));

const FUNDO_A = hex('#24365f');
const FUNDO_B = hex('#0b101c');
const BRILHO = hex('#f26a1b');

function dentro(f, px, py) {
  // retângulo arredondado: distância ao "miolo" encolhido pelo raio
  const dx = Math.max(f.x + f.r - px, 0, px - (f.x + f.w - f.r));
  const dy = Math.max(f.y + f.r - py, 0, py - (f.y + f.h - f.r));
  return dx * dx + dy * dy <= f.r * f.r && px >= f.x && px <= f.x + f.w && py >= f.y && py <= f.y + f.h;
}

function crc32(buf) {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function bloco(tipo, dados) {
  const cab = Buffer.alloc(8);
  cab.writeUInt32BE(dados.length, 0);
  cab.write(tipo, 4, 'ascii');
  const fim = Buffer.alloc(4);
  fim.writeUInt32BE(crc32(Buffer.concat([cab.subarray(4), dados])), 0);
  return Buffer.concat([cab, dados, fim]);
}

function png(lado) {
  const AMOSTRAS = 4; // 4×4 subpixels por pixel, para bordas suaves
  const escala = 512 / lado;
  const bruto = Buffer.alloc(lado * (lado * 3 + 1));
  for (let y = 0; y < lado; y++) {
    for (let x = 0; x < lado; x++) {
      const soma = [0, 0, 0];
      for (let sy = 0; sy < AMOSTRAS; sy++) {
        for (let sx = 0; sx < AMOSTRAS; sx++) {
          const px = (x + (sx + 0.5) / AMOSTRAS) * escala;
          const py = (y + (sy + 0.5) / AMOSTRAS) * escala;
          // fundo: degradê diagonal + brilho laranja vindo de baixo
          const t = Math.min(1, Math.max(0, (px + py) / 1024));
          const g = Math.max(0, 1 - Math.hypot(px - 256, py - 560) / 330) ** 2 * 0.55;
          const cor = [0, 1, 2].map((i) => {
            const base = FUNDO_A[i] + (FUNDO_B[i] - FUNDO_A[i]) * t;
            return base + (BRILHO[i] - base) * g;
          });
          for (const f of FORMAS) {
            if (!dentro(f, px, py)) continue;
            const v = f.h ? (py - f.y) / f.h : 0;
            for (let i = 0; i < 3; i++) cor[i] += (f.c0[i] + (f.c1[i] - f.c0[i]) * v - cor[i]) * f.a;
          }
          for (let i = 0; i < 3; i++) soma[i] += cor[i];
        }
      }
      const pos = y * (lado * 3 + 1) + 1 + x * 3;
      for (let i = 0; i < 3; i++) bruto[pos + i] = Math.round(soma[i] / (AMOSTRAS * AMOSTRAS));
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(lado, 0);
  ihdr.writeUInt32BE(lado, 4);
  ihdr.set([8, 2, 0, 0, 0], 8); // 8 bits, RGB
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloco('IHDR', ihdr), bloco('IDAT', deflateSync(bruto, { level: 9 })), bloco('IEND', Buffer.alloc(0))]);
}

for (const [nome, lado] of [['icone-192.png', 192], ['icone-512.png', 512], ['icone-apple.png', 180]]) {
  writeFileSync(resolve(pasta, nome), png(lado));
  console.log(`${nome} (${lado}×${lado})`);
}
