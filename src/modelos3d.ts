// Modelos 3D dos veículos e pessoas da simulação, montados com caixas e cilindros.
// Funções puras: recebem o estado (altura do garfo, passo da caminhada...) e devolvem as peças
// no referencial do próprio objeto. Metros; frente = +X; origem no chão, no centro do objeto
// (no caminhão, na traseira da carreta).

import type { Acabamento } from './cargas.ts';
import { type Quat, type V3, quatEixo } from './motor/matematica.ts';

export interface Parte {
  forma: 'caixa' | 'cilindro';
  acabamento: Acabamento;
  cor: number;
  /** Centro da peça */
  pos: V3;
  /** Tamanho (cilindro: diâmetro, comprimento, diâmetro) */
  tam: V3;
  rot?: Quat;
}

const caixa = (acabamento: Acabamento, cor: number, pos: V3, tam: V3, rot?: Quat): Parte => ({ forma: 'caixa', acabamento, cor, pos, tam, rot });
/** Roda: cilindro deitado com o eixo em Z */
const EIXO_Z = quatEixo([1, 0, 0], Math.PI / 2);
const roda = (pos: V3, diam: number, larg: number): Parte => ({ forma: 'cilindro', acabamento: 'fosco', cor: 0x1c1f24, pos, tam: [diam, larg, diam], rot: EIXO_Z });
const cil = (acabamento: Acabamento, cor: number, pos: V3, tam: V3, rot?: Quat): Parte => ({ forma: 'cilindro', acabamento, cor, pos, tam, rot });

const CINZA = 0x2b2f36;
const ACO = 0x6b7480;
const PELE = 0xd9a77e;

/** Operador em pé ou sentado (sem animação), para ir dentro das empilhadeiras. */
function operador(x: number, yPe: number, colete: number): Parte[] {
  return [
    caixa('fosco', 0x2b3a55, [x, yPe + 0.35, 0], [0.22, 0.7, 0.34]),
    caixa('fosco', colete, [x, yPe + 0.98, 0], [0.24, 0.56, 0.4]),
    cil('fosco', PELE, [x, yPe + 1.38, 0], [0.2, 0.24, 0.2]),
    cil('plastico', 0xf2f2f0, [x, yPe + 1.52, 0], [0.24, 0.1, 0.24]),
  ];
}

/** Mastro, carro e garfos. `x` = face do mastro; `g` = altura dos garfos; `alturaMastro` = mastro recolhido. */
function mastro(x: number, g: number, alturaMastro: number, larg: number): Parte[] {
  const interno = Math.max(alturaMastro - 0.1, g + 1.05);
  return [
    ...[-1, 1].map((s) => caixa('metal', ACO, [x, alturaMastro / 2 + 0.05, (s * larg) / 2], [0.09, alturaMastro, 0.1])),
    ...[-1, 1].map((s) => caixa('metal', 0x8a939e, [x + 0.06, interno / 2 + 0.08, (s * (larg - 0.1)) / 2], [0.07, interno, 0.08])),
    caixa('metal', CINZA, [x + 0.13, g + 0.32, 0], [0.06, 0.62, larg + 0.05]),
    // grade de encosto da carga
    caixa('metal', CINZA, [x + 0.13, g + 1.0, 0], [0.03, 0.7, larg - 0.1]),
    ...[-1, 1].map((s) => caixa('metal', 0x3a3f47, [x + 0.7, g + 0.025, s * 0.27], [1.1, 0.05, 0.11])),
  ];
}

/** Distância da origem da retrátil ao centro do palete nos garfos (com o mastro recolhido) */
export const GARFO_RETRATIL = 1.3;
/** Distância da origem da contrabalançada ao centro do palete nos garfos */
export const GARFO_CONTRA = 1.55;

/** Empilhadeira retrátil (trabalha nos corredores). `avanco` = quanto o mastro avançou (m). */
export function retratil(garfo: number, avanco: number, cor = 0xf2b705): Parte[] {
  const a = avanco;
  return [
    caixa('pintado', cor, [-0.35, 0.5, 0], [1.3, 0.8, 1.12]),
    caixa('pintado', CINZA, [-0.65, 1.0, 0], [0.7, 0.22, 1.05]),
    // pernas de apoio à frente
    ...[-1, 1].map((s) => caixa('pintado', 0x3a3f47, [0.75, 0.13, s * 0.46], [1.5, 0.18, 0.16])),
    ...[-1, 1].map((s) => roda([1.35, 0.14, s * 0.46], 0.26, 0.12)),
    roda([-0.75, 0.18, 0.3], 0.36, 0.2),
    roda([-0.75, 0.18, -0.3], 0.36, 0.2),
    // proteção do operador
    ...[-0.95, -0.25].flatMap((x) => [-1, 1].map((s) => caixa('metal', CINZA, [x, 1.55, s * 0.5], [0.06, 1.3, 0.06]))),
    caixa('metal', CINZA, [-0.6, 2.22, 0], [0.82, 0.06, 1.1]),
    cil('plastico', 0xff8a00, [-0.6, 2.32, 0.35], [0.12, 0.12, 0.12]),
    ...operador(-0.6, 0.62, 0xf6a21a),
    ...mastro(0.2 + a, garfo, 2.5, 0.78),
  ];
}

/** Empilhadeira contrabalançada (trabalha nas docas). */
export function contrabalancada(garfo: number, cor = 0xd9481c): Parte[] {
  return [
    caixa('pintado', cor, [-0.1, 0.62, 0], [1.6, 0.75, 1.15]),
    caixa('pintado', CINZA, [-1.05, 0.62, 0], [0.4, 0.85, 1.15]),
    caixa('fosco', 0x22262c, [-0.3, 1.08, 0], [0.5, 0.18, 0.55]),
    roda([0.45, 0.3, 0.5], 0.6, 0.24),
    roda([0.45, 0.3, -0.5], 0.6, 0.24),
    roda([-0.75, 0.26, 0.5], 0.52, 0.2),
    roda([-0.75, 0.26, -0.5], 0.52, 0.2),
    ...[-0.75, 0.4].flatMap((x) => [-1, 1].map((s) => caixa('metal', CINZA, [x, 1.55, s * 0.52], [0.07, 1.25, 0.07]))),
    caixa('metal', CINZA, [-0.18, 2.2, 0], [1.25, 0.06, 1.12]),
    cil('plastico', 0xff8a00, [-0.7, 2.3, 0.4], [0.12, 0.12, 0.12]),
    ...operador(-0.35, 0.95, 0xd8f23a).map((p, i) => (i === 0 ? { ...p, pos: [p.pos[0] + 0.15, p.pos[1] + 0.15, 0] as V3, tam: [0.45, 0.3, 0.36] as V3 } : p)),
    ...mastro(0.78, garfo, 2.3, 0.82),
  ];
}

/** Caminhão (cavalo + carreta baú). Origem na traseira da carreta, no chão. */
export function caminhao(portaAberta: boolean, corCabine = 0x2d6cdf): Parte[] {
  const C = 13.6;
  const partes: Parte[] = [
    caixa('pintado', 0xeceff3, [C / 2, 2.6, 0], [C, 2.75, 2.5]),
    caixa('pintado', 0x1f4fa3, [C / 2, 2.0, 0], [C - 0.6, 0.32, 2.52]),
    caixa('metal', CINZA, [C / 2, 1.1, 0], [C, 0.22, 2.2]),
    caixa('metal', 0x3a3f47, [0.1, 0.95, 0], [0.12, 0.2, 2.45]),
    // rodas da carreta e do cavalo
    ...[1.3, 2.6, 3.9].flatMap((x) => [-1, 1].map((s) => roda([x, 0.5, s * 0.95], 1.0, 0.5))),
    ...[C + 0.9, C + 3.1].flatMap((x) => [-1, 1].map((s) => roda([x, 0.5, s * 0.95], 1.0, 0.45))),
    // cavalo
    caixa('metal', CINZA, [C + 1.6, 0.95, 0], [3.6, 0.3, 2.1]),
    caixa('pintado', corCabine, [C + 2.8, 2.05, 0], [2.2, 2.4, 2.45]),
    caixa('plastico', 0x1a2230, [C + 3.91, 2.55, 0], [0.04, 0.95, 2.15]),
    caixa('metal', 0xc8ced6, [C + 3.95, 0.85, 0], [0.12, 0.35, 2.45]),
  ];
  if (portaAberta)
    // portas traseiras abertas, encostadas nas laterais
    for (const s of [-1, 1]) partes.push(caixa('pintado', 0xdfe3e8, [0.62, 2.6, s * 1.29], [1.22, 2.6, 0.04]));
  else partes.push(caixa('pintado', 0xdfe3e8, [-0.02, 2.6, 0], [0.04, 2.65, 2.48]));
  return partes;
}

/** Altura da caçamba do caminhão (o piso da carreta fica na altura da doca) */
export const ALTURA_CARRETA = 1.2;
/** Comprimento total do caminhão (carreta + cavalo) */
export const COMPRIMENTO_CAMINHAO = 17.6;

/** Pessoa com colete. `passo` é a fase da caminhada (rad); parada, fica com os braços abaixados. */
export function pessoa(passo: number, andando: boolean, colete = 0xf6a21a, abaixada = false): Parte[] {
  const amp = andando ? 0.5 : 0;
  const a = Math.sin(passo) * amp;
  const quadril = 0.9;
  const ombro = 1.42;
  const membro = (z: number, ang: number, pivo: number, comp: number, larg: number, cor: number): Parte => {
    const q = quatEixo([0, 0, 1], ang);
    // gira em torno da articulação (pivô no topo da peça)
    return caixa('fosco', cor, [Math.sin(ang) * (comp / 2), pivo - Math.cos(ang) * (comp / 2), z], [larg, comp, larg + 0.02], q);
  };
  const inclinar = abaixada ? 0.35 : 0;
  const q = quatEixo([0, 0, 1], -inclinar);
  return [
    membro(0.1, a, quadril, 0.88, 0.14, 0x2b3a55),
    membro(-0.1, -a, quadril, 0.88, 0.14, 0x2b3a55),
    caixa('fosco', colete, [inclinar * 0.25, 1.17, 0], [0.24, 0.58, 0.42], q),
    membro(0.27, -a * 0.8 - inclinar * 1.6, ombro, 0.6, 0.09, colete),
    membro(-0.27, a * 0.8 - inclinar * 1.6, ombro, 0.6, 0.09, colete),
    cil('fosco', PELE, [inclinar * 0.45, 1.6, 0], [0.2, 0.24, 0.2]),
    cil('plastico', 0xf2f2f0, [inclinar * 0.5, 1.74, 0], [0.23, 0.1, 0.23]),
  ];
}

/** Carrinho de picking (empurrado à frente da pessoa) com algumas caixas. */
export function carrinho(cheio: number): Parte[] {
  const p: Parte[] = [
    caixa('metal', ACO, [0, 0.32, 0], [0.9, 0.04, 0.55]),
    caixa('metal', ACO, [0, 0.78, 0], [0.9, 0.04, 0.55]),
    ...[-0.42, 0.42].flatMap((x) => [-0.25, 0.25].map((z) => caixa('metal', ACO, [x, 0.55, z], [0.03, 0.5, 0.03]))),
    caixa('metal', CINZA, [-0.46, 0.98, 0], [0.03, 0.3, 0.5]),
    ...[-0.35, 0.35].flatMap((x) => [-0.22, 0.22].map((z) => roda([x, 0.07, z], 0.12, 0.04))),
  ];
  const cores = [0xc9a877, 0x2f6fb3, 0xd23c2d, 0xb8955f];
  for (let i = 0; i < Math.min(4, cheio); i++) p.push(caixa('fosco', cores[i], [-0.2 + (i % 2) * 0.4, i < 2 ? 0.46 : 0.92, 0], [0.34, 0.24, 0.42]));
  return p;
}

