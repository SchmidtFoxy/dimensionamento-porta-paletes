// Geometrias unitárias do motor (centradas na origem, tamanho 1). Cada instância as escala,
// gira e posiciona, então uma caixa serve para coluna, longarina, palete, parede...

export interface Geometria {
  posicoes: Float32Array<ArrayBuffer>;
  normais: Float32Array<ArrayBuffer>;
  indices: Uint16Array<ArrayBuffer>;
}

/** Cubo de lado 1, faces com normais próprias (cantos vivos). */
export function caixa(): Geometria {
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  // [normal, eixo u, eixo v] de cada face
  const faces: [number[], number[], number[]][] = [
    [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
    [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
    [[0, 1, 0], [1, 0, 0], [0, 0, -1]],
    [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
    [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
  ];
  for (const [n, u, v] of faces) {
    const base = pos.length / 3;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      for (let k = 0; k < 3; k++) pos.push(n[k] * 0.5 + u[k] * a * 0.5 + v[k] * b * 0.5);
      nor.push(...n);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return { posicoes: new Float32Array(pos), normais: new Float32Array(nor), indices: new Uint16Array(idx) };
}

/** Cilindro de diâmetro 1 e altura 1 em pé (eixo Y), com tampas. */
export function cilindro(lados = 20): Geometria {
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= lados; i++) {
    const a = (i / lados) * Math.PI * 2;
    const x = Math.sin(a);
    const z = Math.cos(a);
    pos.push(x * 0.5, -0.5, z * 0.5, x * 0.5, 0.5, z * 0.5);
    nor.push(x, 0, z, x, 0, z);
    if (i < lados) {
      const b = i * 2;
      idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    }
  }
  for (const y of [-0.5, 0.5]) {
    const centro = pos.length / 3;
    pos.push(0, y, 0);
    nor.push(0, Math.sign(y), 0);
    for (let i = 0; i <= lados; i++) {
      const a = (i / lados) * Math.PI * 2;
      pos.push(Math.sin(a) * 0.5, y, Math.cos(a) * 0.5);
      nor.push(0, Math.sign(y), 0);
      if (i < lados) idx.push(...(y > 0 ? [centro, centro + 1 + i, centro + 2 + i] : [centro, centro + 2 + i, centro + 1 + i]));
    }
  }
  return { posicoes: new Float32Array(pos), normais: new Float32Array(nor), indices: new Uint16Array(idx) };
}
