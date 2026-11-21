// Cenário em volta da estrutura: galpão, zonas (picking, recebimento, expedição), docas, pilares,
// estantes de picking e faixas do piso. Funções puras, sem DOM; a cena 3D só desenha o resultado.
//
// Sistema de coordenadas (mm) igual ao da cena 3D: a estrutura fica centrada na origem, X ao longo
// das fileiras, Z de um bloco para o outro (+Z = frente, do lado do último bloco). Y = altura.

import { geometria } from './calculo.ts';
import { MODELOS_GALPAO, type ModeloGalpao, type RackConfig } from './modelo.ts';

export interface Retangulo {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export interface Zona extends Retangulo {
  tipo: 'picking' | 'recebimento' | 'expedicao' | 'armazenagem';
  nome: string;
}

export interface Doca {
  /** Centro da porta no eixo X */
  x: number;
  largura: number;
  altura: number;
  /** Z da face interna da parede das docas */
  z: number;
  /** +1: a parede das docas fica em +Z (pátio para +Z); -1: em -Z */
  lado: 1 | -1;
}

export interface Estante extends Retangulo {
  altura: number;
  niveis: number;
}

export interface Cenario {
  ativo: boolean;
  /** Face interna das paredes */
  interno: Retangulo;
  espessuraParede: number;
  alturaParede: number;
  /** Quanto o piso do galpão fica acima do pátio (altura da doca) */
  alturaDoca: number;
  tamPilar: number;
  pilares: { x: number; z: number }[];
  docas: Doca[];
  zonas: Zona[];
  estantes: Estante[];
  bancadas: Retangulo[];
  /** Área ocupada por cada bloco da estrutura */
  blocos: Retangulo[];
  /** Faixas amarelas do piso (segmentos) */
  faixas: [number, number, number, number][];
  /** Faixas de pedestre (verdes) */
  pedestre: Retangulo[];
  /** Posições X das tesouras do telhado */
  tesouras: number[];
  /** O galpão informado era menor que o necessário e foi ampliado */
  ampliado: boolean;
  /** Medidas finais do galpão (interno), no eixo das fileiras e no transversal */
  medidas: { x: number; z: number };
}

const LARGURA_DOCA = 3000;
const ALTURA_PORTA = 3200;
const ALTURA_DOCA = 1200;

/** Aplica um modelo pronto de galpão ao projeto (medidas, pé-direito, docas, picking, pilares). */
/** `seguirEstrutura`: o pé-direito não fica abaixo da estrutura atual (no modo rápido a estrutura é refeita depois, então usa o do modelo). */
export function aplicarModeloGalpao(cfg: RackConfig, id: ModeloGalpao, seguirEstrutura = true): void {
  const m = MODELOS_GALPAO[id];
  cfg.galpao.comprimento = m.comprimento;
  cfg.galpao.largura = m.largura;
  // o pé-direito do modelo nunca fica abaixo da coluna nem do topo da carga do último nível (com folga)
  const topoCarga = (cfg.planos[cfg.planos.length - 1]?.altura ?? 0) + cfg.palete.alturaCarga;
  cfg.checklist.peDireito = seguirEstrutura ? Math.max(m.peDireito, cfg.dimensoes.altura + 1000, Math.ceil((topoCarga + 500) / 500) * 500) : m.peDireito;
  Object.assign(cfg.cenario, { galpao: true, modelo: id, docas: m.docas, areaDocas: m.areaDocas, picking: m.picking, larguraPicking: m.larguraPicking, vaoPilares: m.vaoPilares, divisaoDocas: 50, folgaFundo: 0, folgaEsquerda: 0, folgaDireita: 0 });
}

/** Distribui n posições ao longo de [a, b] (inclusive as pontas), com espaçamento próximo de `passo`. */
function linha(a: number, b: number, passo: number): number[] {
  const n = Math.max(1, Math.round((b - a) / passo));
  return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
}

const dentro = (x: number, z: number, r: Retangulo, folga = 0): boolean => x > r.x0 - folga && x < r.x1 + folga && z > r.z0 - folga && z < r.z1 + folga;

export function cenario(cfg: RackConfig): Cenario {
  const g = geometria(cfg);
  const c = cfg.cenario;
  const L = g.comprimento;
  const W = g.larguraTotal;
  const cor = cfg.layout.corredor;
  const recuo = Math.max(300, cfg.galpao.recuo);
  const s: 1 | -1 = c.ladoDocas === 'fundo' ? -1 : 1;

  // blocos da estrutura no sistema da cena
  const blocos: Retangulo[] = g.blocos.map((b) => ({ x0: -L / 2, x1: -L / 2 + b.comprimento, z0: -W / 2 + b.z0, z1: -W / 2 + b.z0 + b.prof }));

  // Tudo é calculado num referencial "local" em que as docas ficam em +Z; no fim, z = s * zLocal.
  const zFrenteEstrutura = W / 2; // em local, a face da estrutura voltada para as docas
  const zFundoEstrutura = -W / 2;
  const larguraPicking = c.picking ? c.larguraPicking : 0;
  const xMinNec = -L / 2 - cor - (c.picking ? larguraPicking + recuo : 0) - c.folgaEsquerda;
  const xMaxNec = L / 2 + cor + c.folgaDireita;
  const zMinNec = zFundoEstrutura - recuo - c.folgaFundo;
  const zMaxNec = zFrenteEstrutura + cor + c.areaDocas;
  const necX = xMaxNec - xMinNec;
  const necZ = zMaxNec - zMinNec;

  // medidas informadas: qual delas fica no sentido das fileiras
  let gx = cfg.galpao.comprimento;
  let gz = cfg.galpao.largura;
  const trocar = (): void => {
    [gx, gz] = [gz, gx];
  };
  if (cfg.galpao.orientacao === 'largura') trocar();
  else if (cfg.galpao.orientacao === 'auto') {
    const cabe = (a: number, b: number) => a >= necX && b >= necZ;
    const sobra = (a: number, b: number) => Math.max(necX, a) * Math.max(necZ, b) - a * b;
    if ((!cabe(gx, gz) && cabe(gz, gx)) || (!cabe(gx, gz) && !cabe(gz, gx) && sobra(gz, gx) < sobra(gx, gz))) trocar();
  }
  const X = Math.max(gx, necX);
  const Z = Math.max(gz, necZ);
  const ampliado = gx < necX - 1 || gz < necZ - 1;

  const x0 = xMinNec;
  const x1 = x0 + X;
  const z0l = zMinNec;
  const z1l = z0l + Z; // a sobra no sentido transversal aumenta a área das docas

  const zonasL: Zona[] = [];
  if (c.picking) zonasL.push({ tipo: 'picking', nome: 'Picking', x0: x0 + recuo, x1: x0 + recuo + larguraPicking, z0: zFundoEstrutura, z1: zFrenteEstrutura });
  const zDocas0 = zFrenteEstrutura + cor;
  // divisão entre recebimento e expedição ao longo da frente das docas
  const xMeio = x0 + recuo + (X - 2 * recuo) * (c.divisaoDocas / 100);
  zonasL.push({ tipo: 'recebimento', nome: 'Recebimento', x0: x0 + recuo, x1: xMeio - 300, z0: zDocas0, z1: z1l - recuo });
  zonasL.push({ tipo: 'expedicao', nome: 'Expedição', x0: xMeio + 300, x1: x1 - recuo, z0: zDocas0, z1: z1l - recuo });

  // estantes de picking: fileiras ao longo de Z, alternando estante dupla (1200) e corredor (2000)
  const estantesL: Estante[] = [];
  const bancadasL: Retangulo[] = [];
  const zp = zonasL.find((z) => z.tipo === 'picking');
  if (zp) {
    const zi = zp.z0 + 1500;
    const zf = zp.z1 - 3500; // deixa espaço para as bancadas de embalagem, do lado das docas
    for (let x = zp.x0 + 1500; x + 1200 <= zp.x1 - 600 && zf - zi > 2000; x += 1200 + 2200) estantesL.push({ x0: x, x1: x + 1200, z0: zi, z1: zf, altura: 2400, niveis: 5 });
    const nb = Math.max(1, Math.floor((zp.x1 - zp.x0 - 1000) / 3200));
    for (let i = 0; i < nb; i++) {
      const bx = zp.x0 + 800 + i * 3200;
      bancadasL.push({ x0: bx, x1: bx + 2000, z0: zp.z1 - 2400, z1: zp.z1 - 1600 });
    }
  }

  // docas na parede da frente (local +Z)
  const docas: Doca[] = [];
  const nD = c.docas;
  if (nD > 0) {
    const a = x0 + 2500;
    const b = x1 - 2500;
    const passo = (b - a) / nD;
    const larg = Math.min(LARGURA_DOCA, passo - 600);
    if (larg >= 1800) for (let i = 0; i < nD; i++) docas.push({ x: a + passo * (i + 0.5), largura: larg, altura: ALTURA_PORTA, z: s * z1l, lado: s });
  }

  // pilares: nas paredes sempre; por dentro só onde não batem na estrutura, nas estantes ou nas portas
  const tamPilar = 400;
  const pilares: { x: number; z: number }[] = [];
  const tesouras: number[] = [];
  if (c.vaoPilares > 0) {
    const xs = linha(x0, x1, c.vaoPilares);
    const zs = linha(z0l, z1l, c.vaoPilares);
    tesouras.push(...xs);
    const blocosL = blocos.map((r) => (s === 1 ? r : { ...r, z0: -r.z1, z1: -r.z0 }));
    const livre = (x: number, z: number): boolean =>
      !blocosL.some((r) => dentro(x, z, r, 450)) && !estantesL.some((r) => dentro(x, z, r, 600)) && !bancadasL.some((r) => dentro(x, z, r, 600));
    for (const x of xs)
      for (const z of zs) {
        const naParede = x === x0 || x === x1 || z === z0l || z === z1l;
        // na parede das docas, só entre as portas
        if (z === z1l && docas.some((d) => Math.abs(d.x - x) < d.largura / 2 + tamPilar)) continue;
        if (naParede || livre(x, z)) pilares.push({ x: Math.min(x1 - tamPilar / 2, Math.max(x0 + tamPilar / 2, x)), z: Math.min(z1l - tamPilar / 2, Math.max(z0l + tamPilar / 2, z)) });
      }
  } else tesouras.push(...linha(x0, x1, 8000));

  // faixas amarelas (já no sistema da cena): contorno de cada bloco e de cada zona
  const faixas: [number, number, number, number][] = [];
  const contorno = (r: Retangulo, f = 0): void => {
    const a = r.x0 - f;
    const b = r.x1 + f;
    const p = r.z0 - f;
    const q = r.z1 + f;
    faixas.push([a, p, b, p], [b, p, b, q], [b, q, a, q], [a, q, a, p]);
  };
  const zonasG = zonasL.map((z) => (s === 1 ? z : { ...z, z0: -z.z1, z1: -z.z0 }));
  for (const b of blocos) contorno(b, 150);
  for (const z of zonasG) contorno(z);
  // vagas no piso em frente de cada porta
  for (const d of docas) {
    const zi = d.z - d.lado * 4500;
    faixas.push([d.x - d.largura / 2 - 200, d.z, d.x - d.largura / 2 - 200, zi], [d.x + d.largura / 2 + 200, d.z, d.x + d.largura / 2 + 200, zi]);
  }

  const flip = <T extends Retangulo>(r: T): T => (s === 1 ? r : { ...r, z0: -r.z1, z1: -r.z0 });
  const pedestre: Retangulo[] = zp ? [flip({ x0: zp.x1 + 200, x1: zp.x1 + 1400, z0: zFundoEstrutura, z1: zDocas0 })] : [];

  return {
    // no autoportante a própria estrutura é o prédio: não há galpão em volta
    ativo: c.galpao && cfg.produto !== 'autoportante',
    interno: flip({ x0, x1, z0: z0l, z1: z1l }),
    espessuraParede: 200,
    alturaParede: Math.max(cfg.checklist.peDireito + 800, cfg.dimensoes.altura + 1500),
    alturaDoca: ALTURA_DOCA,
    tamPilar,
    pilares: pilares.map((p) => ({ x: p.x, z: s * p.z })),
    docas,
    zonas: zonasG,
    estantes: estantesL.map(flip),
    bancadas: bancadasL.map(flip),
    blocos,
    faixas,
    pedestre,
    tesouras,
    ampliado,
    medidas: { x: X, z: Z },
  };
}
