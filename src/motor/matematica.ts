// Matemática 3D do motor: vetores, quatérnios, matrizes 4x4 (coluna-maior, como o WebGL espera)
// e cores. Funções puras sobre arrays simples, sem dependências.

export type V3 = [number, number, number];
export type Quat = [number, number, number, number];
export type M4 = Float32Array;

export const somar = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const subtrair = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const escalar = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const produtoEscalar = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const vetorial = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const comprimento = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export const interpolar = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export function normalizar(a: V3): V3 {
  const c = comprimento(a);
  return c > 0 ? [a[0] / c, a[1] / c, a[2] / c] : [0, 0, 0];
}

export const QUAT_ID: Quat = [0, 0, 0, 1];
/** Rotação de `angulo` radianos em torno de um eixo unitário. */
export function quatEixo(eixo: V3, angulo: number): Quat {
  const s = Math.sin(angulo / 2);
  return [eixo[0] * s, eixo[1] * s, eixo[2] * s, Math.cos(angulo / 2)];
}
/** Composição: aplica `b` e depois `a`. */
export function quatMult(a: Quat, b: Quat): Quat {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}
export function girar(q: Quat, v: V3): V3 {
  const u: V3 = [q[0], q[1], q[2]];
  const t = escalar(vetorial(u, v), 2);
  return somar(somar(v, escalar(t, q[3])), vetorial(u, t));
}

// ---------------------------------------------------------------- coordenadas esféricas
// Mesma convenção das câmeras orbitais: fi = ângulo a partir do eixo +Y, teta = giro em torno de Y
// a partir de +Z.
export interface Esferica {
  raio: number;
  teta: number;
  fi: number;
}
export function esfericaDe(v: V3): Esferica {
  const raio = comprimento(v);
  if (!raio) return { raio: 0, teta: 0, fi: 0 };
  return { raio, teta: Math.atan2(v[0], v[2]), fi: Math.acos(Math.min(1, Math.max(-1, v[1] / raio))) };
}
export function vetorDe(e: Esferica): V3 {
  const s = Math.sin(e.fi) * e.raio;
  return [s * Math.sin(e.teta), Math.cos(e.fi) * e.raio, s * Math.cos(e.teta)];
}

// ---------------------------------------------------------------- matrizes
export function perspectiva(fovY: number, aspecto: number, perto: number, longe: number): M4 {
  const f = 1 / Math.tan(fovY / 2);
  const nf = 1 / (perto - longe);
  const m = new Float32Array(16);
  m[0] = f / aspecto;
  m[5] = f;
  m[10] = (longe + perto) * nf;
  m[11] = -1;
  m[14] = 2 * longe * perto * nf;
  return m;
}

export function ortografica(esq: number, dir: number, baixo: number, cima: number, perto: number, longe: number): M4 {
  const m = new Float32Array(16);
  m[0] = 2 / (dir - esq);
  m[5] = 2 / (cima - baixo);
  m[10] = -2 / (longe - perto);
  m[12] = -(dir + esq) / (dir - esq);
  m[13] = -(cima + baixo) / (cima - baixo);
  m[14] = -(longe + perto) / (longe - perto);
  m[15] = 1;
  return m;
}

/** Matriz de vista de uma câmera em `olho` olhando para `alvo`. */
export function olharPara(olho: V3, alvo: V3, cima: V3 = [0, 1, 0]): M4 {
  let z = normalizar(subtrair(olho, alvo));
  if (!comprimento(z)) z = [0, 0, 1];
  let x = normalizar(vetorial(cima, z));
  if (!comprimento(x)) x = normalizar(vetorial([0, 0, 1], z)); // olhando reto para cima/baixo
  const y = vetorial(z, x);
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -produtoEscalar(x, olho), -produtoEscalar(y, olho), -produtoEscalar(z, olho), 1]);
}

export function multiplicar(a: M4, b: M4): M4 {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}

export function inverter(m: M4): M4 {
  const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = m;
  const b00 = a00 * a11 - a01 * a10;
  const b01 = a00 * a12 - a02 * a10;
  const b02 = a00 * a13 - a03 * a10;
  const b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11;
  const b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30;
  const b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30;
  const b09 = a21 * a32 - a22 * a31;
  const b10 = a21 * a33 - a23 * a31;
  const b11 = a22 * a33 - a23 * a32;
  let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (!det) return new Float32Array(16);
  det = 1 / det;
  return new Float32Array([
    (a11 * b11 - a12 * b10 + a13 * b09) * det,
    (a02 * b10 - a01 * b11 - a03 * b09) * det,
    (a31 * b05 - a32 * b04 + a33 * b03) * det,
    (a22 * b04 - a21 * b05 - a23 * b03) * det,
    (a12 * b08 - a10 * b11 - a13 * b07) * det,
    (a00 * b11 - a02 * b08 + a03 * b07) * det,
    (a32 * b02 - a30 * b05 - a33 * b01) * det,
    (a20 * b05 - a22 * b02 + a23 * b01) * det,
    (a10 * b10 - a11 * b08 + a13 * b06) * det,
    (a01 * b08 - a00 * b10 - a03 * b06) * det,
    (a30 * b04 - a31 * b02 + a33 * b00) * det,
    (a21 * b02 - a20 * b04 - a23 * b00) * det,
    (a11 * b07 - a10 * b09 - a12 * b06) * det,
    (a00 * b09 - a01 * b07 + a02 * b06) * det,
    (a31 * b01 - a30 * b03 - a32 * b00) * det,
    (a20 * b03 - a21 * b01 + a22 * b00) * det,
  ]);
}

/** Aplica a matriz a um ponto (com divisão perspectiva). */
export function transformarPonto(m: M4, p: V3): V3 {
  const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15] || 1;
  return [(m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w, (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w, (m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]) / w];
}

// ---------------------------------------------------------------- caixas e raios
export interface Caixa {
  min: V3;
  max: V3;
}
/** Distância ao longo do raio até a caixa (método das placas), ou null se não cruzar. */
export function raioCaixa(origem: V3, direcao: V3, c: Caixa): number | null {
  let t0 = -Infinity;
  let t1 = Infinity;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(direcao[i]) < 1e-12) {
      if (origem[i] < c.min[i] || origem[i] > c.max[i]) return null;
      continue;
    }
    let a = (c.min[i] - origem[i]) / direcao[i];
    let b = (c.max[i] - origem[i]) / direcao[i];
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a);
    t1 = Math.min(t1, b);
    if (t0 > t1) return null;
  }
  if (t1 < 0) return null;
  return Math.max(0, t0);
}

// ---------------------------------------------------------------- cores
const paraLinear = (c: number): number => (c < 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** Cor CSS (#rgb, #rrggbb) ou número 0xRRGGBB, convertida para RGB linear (0..1), como a iluminação usa. */
export function corLinear(c: number | string): V3 {
  let hex: number;
  if (typeof c === 'number') hex = c;
  else {
    let s = c.trim().replace(/^#/, '');
    if (s.length === 3) s = s.replace(/./g, (d) => d + d);
    hex = /^[0-9a-f]{6}$/i.test(s) ? parseInt(s, 16) : 0x888888;
  }
  return [paraLinear(((hex >> 16) & 255) / 255), paraLinear(((hex >> 8) & 255) / 255), paraLinear((hex & 255) / 255)];
}
/** Mesma cor, mas em sRGB (para a cor de fundo do canvas, que não passa pela iluminação). */
export function corSrgb(c: number | string): V3 {
  const l = corLinear(c);
  return l.map((v) => (v < 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)) as V3;
}
