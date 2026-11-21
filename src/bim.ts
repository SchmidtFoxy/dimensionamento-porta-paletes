// Peças da estrutura uma a uma (para o BIM e para a montagem em 3D): cada peça é uma caixa com posição,
// medidas e giro, mais o que ela é (perfil, espessura, aço, peso, bloco, módulo) e em que etapa da
// montagem entra. Medidas em mm no sistema do layout: x ao longo das fileiras, y para cima, z na
// profundidade (o mesmo da planta; o 3D só desloca para o centro).

import { acessorios, geometria, planosDoVao } from './calculo.ts';
import { pesoColunaM, pesoLongarinaM } from './calculo.ts';
import { codigoColuna, codigoLongarina, perfilColuna, perfilLongarina } from './catalogo.ts';
import type { RackConfig } from './modelo.ts';

export type ClassePeca =
  | 'sapata'
  | 'coluna'
  | 'travessa'
  | 'diagonal'
  | 'longarina'
  | 'distanciador'
  | 'travSuperior'
  | 'travX'
  | 'piso'
  | 'tela'
  | 'protetor'
  | 'guardRail'
  | 'limitador'
  // drive-in, dinâmico e push back
  | 'braco'
  | 'trilho'
  | 'guiaPiso'
  | 'vigaTopo'
  | 'pista'
  // mezanino
  | 'pilar'
  | 'vigaPrincipal'
  | 'vigaSecundaria'
  | 'pisoMezanino'
  | 'escada'
  | 'degrau'
  | 'guardaCorpo'
  | 'portao'
  // autoportante
  | 'terca'
  | 'telha';

/** Seção transversal para o BIM (sem ela, a peça sai como retângulo cheio) */
export type Secao =
  | { forma: 'C'; t: number; aba: number }
  | { forma: 'tubo'; t: number }
  | { forma: 'I'; tw: number; tf: number };

export interface EtapaMontagem {
  titulo: string;
  texto: string;
}

export interface PecaBim {
  classe: ClassePeca;
  /** Nome para a lista (ex.: "Coluna", "Longarina") */
  nome: string;
  /** Perfil / especificação (ex.: "B#2,25", "LC120#1,5") */
  perfil: string;
  aco: string;
  /** Espessura da chapa (mm), nas peças de perfil dobrado */
  espessura?: number;
  secao?: Secao;
  /** Onde fica (ex.: "Linha 2, quadro 3"), quando não há bloco/módulo */
  descricao?: string;
  /** Cor própria (hex), quando a classe não basta (piso do mezanino, pista do push back) */
  cor?: number;
  /** Conjunto montado de que a peça faz parte (ex.: "Quadro B1-Q05"): vira um IfcElementAssembly */
  conjunto?: string;
  /** Centro (mm) */
  c: [number, number, number];
  /** Medidas da caixa antes do giro (mm) */
  s: [number, number, number];
  /** Giro em torno do eixo X (diagonais do quadro) ou Z (travamento em X), em radianos */
  rotX?: number;
  rotZ?: number;
  /** Comprimento da peça (mm) */
  comprimento: number;
  pesoKg: number | null;
  bloco: number;
  /** Módulo (vão) ou quadro, conforme a peça; -1 quando não se aplica */
  modulo: number;
  /** Etapa da montagem (índice em ETAPAS_MONTAGEM) */
  etapa: number;
  /** Grupo dentro da etapa: as peças do mesmo grupo entram juntas (um quadro, as longarinas de um vão…) */
  grupo: number;
}

export const ETAPAS_MONTAGEM: EtapaMontagem[] = [
  { titulo: 'Marcação e sapatas', texto: 'Marque no piso o eixo de cada quadro e posicione as sapatas.' },
  { titulo: 'Quadros', texto: 'Monte cada quadro deitado no chão (colunas, travessas e diagonais) e levante-o no lugar, fileira por fileira.' },
  { titulo: 'Longarinas do primeiro nível', texto: 'Trave cada par de quadros com as longarinas do primeiro nível, com as travas de segurança, antes de seguir para o próximo vão.' },
  { titulo: 'Demais níveis', texto: 'Suba as longarinas dos outros níveis, de baixo para cima, nas cotas do projeto.' },
  { titulo: 'Distanciadores', texto: 'Ligue as fileiras costas com costas com os distanciadores.' },
  { titulo: 'Travamentos', texto: 'Instale o travamento superior sobre os corredores e o travamento em X nos módulos indicados.' },
  { titulo: 'Pisos e telas', texto: 'Coloque as bandejas, o OSB e as telas de fundo dos módulos indicados.' },
  { titulo: 'Proteções e chumbação', texto: 'Prumo e nível conferidos, chumbe as sapatas e instale protetores, guard rails e limitadores.' },
];

/** Peças do porta-paletes (e do autoportante, sem a cobertura) */
export function pecasPortaPaletes(cfg: RackConfig): PecaBim[] {
  const g = geometria(cfg);
  const pc = perfilColuna(cfg.coluna.perfilId);
  const prof = cfg.dimensoes.profundidade;
  const colCod = codigoColuna(cfg.coluna.perfilId, cfg.coluna.espessura);
  const acoCol = cfg.coluna.acoId;
  const travessa = cfg.estrutura.travessa;
  const pecas: PecaBim[] = [];
  let grupo = 0;
  const pesoCol = pesoColunaM(pc, cfg.coluna.espessura);

  // sapatas e quadros
  for (const f of g.fileiras) {
    const zf = f.z0;
    f.quadrosX.forEach((qx, q) => {
      const H = f.alturasQuadros[q];
      const x = qx + g.colB / 2;
      const zs = [zf + g.colD / 2, zf + prof - g.colD / 2];
      for (const z of zs) pecas.push({ classe: 'sapata', nome: 'Sapata', perfil: cfg.estrutura.sapata, aco: '', c: [x, 4, z], s: [g.colB + 70, 8, g.colD + 70], comprimento: g.colB + 70, pesoKg: null, bloco: f.bloco, modulo: q, etapa: 0, grupo });
      const gq = ++grupo;
      const conjunto = `Quadro B${f.bloco + 1}-Q${String(q + 1).padStart(2, '0')}${g.fileiras.filter((x) => x.bloco === f.bloco).length > 1 ? (f.primeiraDoBloco ? 'a' : 'b') : ''}`;
      for (const z of zs) pecas.push({ classe: 'coluna', nome: 'Coluna', conjunto, perfil: colCod, aco: acoCol, espessura: cfg.coluna.espessura, secao: { forma: 'C', t: cfg.coluna.espessura, aba: Math.min(25, g.colD / 3) }, c: [x, H / 2, z], s: [g.colB, H, g.colD], comprimento: H, pesoKg: (pesoCol * H) / 1000, bloco: f.bloco, modulo: q, etapa: 1, grupo: gq });
      const span = prof - 2 * g.colD;
      const zMeio = zf + prof / 2;
      const y0 = 150;
      const y1 = H - 150;
      for (const y of [y0, y1]) pecas.push({ classe: 'travessa', nome: 'Travessa horizontal', conjunto, perfil: travessa, aco: '', c: [x, y, zMeio], s: [30, 30, span], comprimento: span, pesoKg: null, bloco: f.bloco, modulo: q, etapa: 1, grupo: gq });
      const n = Math.max(1, Math.round((H - 300) / cfg.coluna.passoTravamento));
      const ph = (y1 - y0) / n;
      for (let i = 0; i < n; i++) {
        const dz = i % 2 === 0 ? span : -span;
        const comp = Math.hypot(ph, span);
        pecas.push({ classe: 'diagonal', nome: 'Diagonal', conjunto, perfil: travessa, aco: '', c: [x, y0 + (i + 0.5) * ph, zMeio], s: [26, 26, comp], rotX: -Math.atan2(ph, dz), comprimento: comp, pesoKg: null, bloco: f.bloco, modulo: q, etapa: 1, grupo: gq });
      }
    });
    grupo++;
  }

  // longarinas: o primeiro nível vão a vão, depois os outros de baixo para cima
  for (const f of g.fileiras) {
    for (const v of f.vaos) {
      const planos = planosDoVao(cfg, v);
      planos.forEach((p, k) => {
        const pl = perfilLongarina(p.longarinaId);
        const y = p.altura - pl.h / 2;
        const gl = k === 0 ? ++grupo : 0;
        for (const z of [f.z0 + pl.b / 2, f.z0 + prof - pl.b / 2])
          pecas.push({ classe: 'longarina', nome: 'Longarina', perfil: codigoLongarina(p.longarinaId, p.espessura), aco: cfg.longarinaAcoId, espessura: p.espessura, secao: { forma: 'tubo', t: p.espessura }, c: [v.x + v.largura / 2, y, z], s: [v.largura, pl.h, pl.b], comprimento: v.largura, pesoKg: (pesoLongarinaM(pl, p.espessura) * v.largura) / 1000, bloco: f.bloco, modulo: v.indice, etapa: k === 0 ? 2 : 3, grupo: gl });
      });
    }
  }
  // demais níveis: um grupo por nível (por altura), na ordem de subida
  const alturas = [...new Set(pecas.filter((p) => p.etapa === 3).map((p) => Math.round(p.c[1])))].sort((a, b) => a - b);
  const base3 = grupo + 1;
  for (const p of pecas) if (p.etapa === 3) p.grupo = base3 + alturas.indexOf(Math.round(p.c[1])) * (g.blocos.length + 1) + p.bloco;
  grupo = base3 + alturas.length * (g.blocos.length + 1);

  // distanciadores entre as fileiras costas com costas
  const nDist = cfg.estrutura.distanciadoresAltura;
  for (const f of g.fileiras) {
    if (!(f.dupla && f.primeiraDoBloco)) continue;
    const e = cfg.layout.espacador;
    f.quadrosX.forEach((qx, q) => {
      const H = f.alturasQuadros[q];
      const gd = ++grupo;
      for (let k = 0; k < nDist; k++) pecas.push({ classe: 'distanciador', nome: 'Distanciador', perfil: `${e} mm`, aco: '', c: [qx + g.colB / 2, (H * (k + 0.5)) / nDist, f.z0 + prof + e / 2], s: [30, 30, e], comprimento: e, pesoKg: null, bloco: f.bloco, modulo: q, etapa: 4, grupo: gd });
    });
  }

  // acessórios (as caixas já vêm no sistema do layout)
  const ac = acessorios(cfg);
  const caixa = (classe: ClassePeca, nome: string, etapa: number, b: { x: number; y: number; z: number; sx: number; sy: number; sz: number }, perfil = '') =>
    pecas.push({ classe, nome, perfil, aco: '', c: [b.x, b.y, b.z], s: [b.sx, b.sy, b.sz], comprimento: Math.max(b.sx, b.sy, b.sz), pesoKg: null, bloco: -1, modulo: -1, etapa, grupo: ++grupo });
  for (const b of ac.travSuperiores) caixa('travSuperior', 'Travamento superior', 5, b);
  for (const t of ac.travX) {
    const w = t.x1 - t.x0;
    const hh = t.y1 - t.y0;
    const comp = Math.hypot(w, hh);
    const ang = Math.atan2(hh, w);
    const gx = ++grupo;
    for (const r of [ang, -ang]) pecas.push({ classe: 'travX', nome: 'Travamento em X', perfil: travessa, aco: '', c: [(t.x0 + t.x1) / 2, (t.y0 + t.y1) / 2, t.z], s: [comp, 28, 28], rotZ: r, comprimento: comp, pesoKg: null, bloco: -1, modulo: -1, etapa: 5, grupo: gx });
  }
  const NOME_PISO = { aramado: 'Bandeja aramada', metalico: 'Bandeja metálica', osb: 'Piso OSB' } as const;
  for (const p of ac.pisos) caixa('piso', NOME_PISO[p.tipo], 6, p);
  for (const b of ac.telas) caixa('tela', 'Tela de fundo', 6, b);
  for (const b of ac.protetores) caixa('protetor', 'Protetor de coluna', 7, b);
  for (const b of ac.guardRails) caixa('guardRail', 'Guard rail', 7, b);
  for (const b of ac.limitadores) caixa('limitador', 'Limitador de fundo', 7, b);
  return pecas;
}
