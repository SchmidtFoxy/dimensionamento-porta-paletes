// Banco de produtos (dados e contas, sem tela): as páginas do "livro" com cada peça que a empresa produz,
// agrupadas em capítulos, e as contas passo a passo de peso e capacidade das colunas e longarinas (as mesmas
// do pré-cálculo, com os números de cada espessura), para o material didático de src/bancoProdutosTela.ts.

import type { ClassePeca, PecaBim, Secao } from './bim.ts';
import { pecasDoProjeto } from './bimProdutos.ts';
import { BANCO_PECAS, type FichaPeca, fichaDaClasse } from './bancoPecas.ts';
import { CONSTANTES_CALCULO, areaColuna, areaLongarina, resistenciaColuna, verificarLongarina } from './calculo.ts';
import { PERFIS_COLUNA, PERFIS_LONGARINA, type PerfilColuna, type PerfilLongarina } from './catalogo.ts';
import type { Produto, RackConfig } from './modelo.ts';

export type TipoPagina = 'capa' | 'coluna' | 'longarina' | 'peca' | 'aco';

export interface PaginaBanco {
  id: string;
  capitulo: string;
  titulo: string;
  tipo: TipoPagina;
  /** Perfil (páginas de coluna e longarina) */
  perfilId?: string;
  /** Ficha didática da peça */
  ficha?: FichaPeca;
}

/** Capítulos, na ordem do livro */
export const CAPITULOS = ['Início', 'Colunas', 'Longarinas', 'Base e fixação', 'Quadro e travamentos', 'Níveis e acessórios', 'Drive-in', 'Dinâmico e push back', 'Mezanino', 'Cobertura (autoportante)', 'Aço e cálculo'] as const;

const CAPITULO_DA_CLASSE: Partial<Record<ClassePeca, string>> = {
  sapata: 'Base e fixação',
  travessa: 'Quadro e travamentos',
  diagonal: 'Quadro e travamentos',
  distanciador: 'Quadro e travamentos',
  travSuperior: 'Quadro e travamentos',
  travX: 'Quadro e travamentos',
  piso: 'Níveis e acessórios',
  tela: 'Níveis e acessórios',
  protetor: 'Níveis e acessórios',
  guardRail: 'Níveis e acessórios',
  limitador: 'Níveis e acessórios',
  braco: 'Drive-in',
  trilho: 'Drive-in',
  guiaPiso: 'Drive-in',
  vigaTopo: 'Drive-in',
  pista: 'Dinâmico e push back',
  pilar: 'Mezanino',
  vigaPrincipal: 'Mezanino',
  vigaSecundaria: 'Mezanino',
  pisoMezanino: 'Mezanino',
  escada: 'Mezanino',
  degrau: 'Mezanino',
  guardaCorpo: 'Mezanino',
  portao: 'Mezanino',
  terca: 'Cobertura (autoportante)',
  telha: 'Cobertura (autoportante)',
};

/** Capítulo de uma ficha (as que não aparecem no 3D vão pelo nome e pelos produtos) */
export function capituloDaFicha(f: FichaPeca): string {
  if (f.classe === 'coluna') return 'Colunas';
  if (f.classe === 'longarina') return 'Longarinas';
  if (f.classe) return CAPITULO_DA_CLASSE[f.classe] ?? 'Níveis e acessórios';
  if (/chumbador/i.test(f.nome)) return 'Base e fixação';
  if (f.produtos.every((p) => p === 'dinamico' || p === 'pushBack')) return 'Dinâmico e push back';
  return 'Níveis e acessórios';
}

const slug = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Todas as páginas do livro: capa, um perfil de coluna e de longarina por página, cada peça e o capítulo do aço */
export function paginasBanco(): PaginaBanco[] {
  const r: PaginaBanco[] = [{ id: 'capa', capitulo: 'Início', titulo: 'Como usar este banco', tipo: 'capa' }];
  for (const p of PERFIS_COLUNA) r.push({ id: `coluna-${slug(p.id)}`, capitulo: 'Colunas', titulo: `Coluna ${p.nome} (${p.b}×${p.d})`, tipo: 'coluna', perfilId: p.id, ficha: fichaDaClasse('coluna') });
  for (const p of PERFIS_LONGARINA) r.push({ id: `longarina-${slug(p.id)}`, capitulo: 'Longarinas', titulo: `Longarina ${p.nome}`, tipo: 'longarina', perfilId: p.id, ficha: fichaDaClasse('longarina') });
  const pecas = BANCO_PECAS.filter((f) => f.classe !== 'coluna' && f.classe !== 'longarina').map((f) => ({ f, cap: capituloDaFicha(f) }));
  for (const cap of CAPITULOS) for (const { f } of pecas.filter((x) => x.cap === cap)) r.push({ id: slug(f.nome), capitulo: cap, titulo: f.nome, tipo: 'peca', ficha: f });
  r.push({ id: 'aco-e-calculo', capitulo: 'Aço e cálculo', titulo: 'Aço, peso e capacidade: como as contas são feitas', tipo: 'aco' });
  return r;
}

/** Uma peça de exemplo da classe, tirada do projeto montado como um dos produtos que a usam */
export function amostraDaClasse(cfg: RackConfig, classe: ClassePeca, produtos: Produto[], cache = new Map<Produto, PecaBim[]>()): { peca: PecaBim; produto: Produto } | null {
  for (const produto of produtos) {
    let pecas = cache.get(produto);
    if (!pecas) {
      const c = structuredClone(cfg);
      c.produto = produto;
      try {
        pecas = pecasDoProjeto(c);
      } catch {
        pecas = [];
      }
      cache.set(produto, pecas);
    }
    const peca = pecas.find((p) => p.classe === classe);
    if (peca) return { peca, produto };
  }
  return null;
}

// ---------------------------------------------------------------- contas passo a passo

export interface Passo {
  rotulo: string;
  formula: string;
  valor: string;
}

/** Número em pt-BR com casas fixas */
export const num = (v: number, casas = 0): string => v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
/** Número grande em notação ×10ⁿ (inércias) */
export const cientifico = (v: number): string => {
  if (!Number.isFinite(v) || v === 0) return '0';
  const e = Math.floor(Math.log10(Math.abs(v)));
  const sup = String(e).split('').map((c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(c)] ?? c).join('');
  return `${num(v / 10 ** e, 2)} × 10${sup}`;
};

const { g, e: E, densidade, gamaF } = CONSTANTES_CALCULO;

/** Peso por metro e da peça de comprimento L (mm) de uma longarina */
export function passosPesoLongarina(pl: PerfilLongarina, t: number, L: number): { passos: Passo[]; kgm: number; peso: number } {
  const real = pl.props?.[String(t)]?.area;
  const A = areaLongarina(pl, t);
  const kgm = A * densidade * 1000;
  const peso = (kgm * L) / 1000;
  return {
    kgm,
    peso,
    passos: [
      real
        ? { rotulo: 'Área da seção (catálogo)', formula: 'A informada pelo fabricante', valor: `${num(A, 1)} mm²` }
        : { rotulo: 'Área da seção (caixão de parede t)', formula: `A = 2 · t · (h + b − 2t) = 2 · ${num(t, 2)} · (${pl.h} + ${pl.b} − 2 · ${num(t, 2)})`, valor: `${num(A, 1)} mm²` },
      { rotulo: 'Peso por metro', formula: `kg/m = A · 7,85 g/cm³ = ${num(A, 1)} mm² · 0,00785 kg/(mm²·m)`, valor: `${num(kgm, 2)} kg/m` },
      { rotulo: `Peso de uma longarina de ${num(L)} mm (só o perfil)`, formula: `${num(kgm, 2)} kg/m · ${num(L / 1000, 3)} m`, valor: `${num(peso, 1)} kg` },
    ],
  };
}

/** Inércia, módulo resistente e capacidade por par de uma longarina num vão, com as verificações de tensão e flecha */
export function passosCapacidadeLongarina(pl: PerfilLongarina, t: number, fy: number, vao: number): { passos: Passo[]; capacidade: number } {
  const { h, b } = pl;
  const real = pl.props?.[String(t)];
  const I = real?.ix ?? (b * h ** 3 - (b - 2 * t) * (h - 2 * t) ** 3) / 12;
  const W = real?.wx ?? I / (h / 2);
  const cap = verificarLongarina(pl, t, fy, vao, 0).capacidade;
  const P = (cap * g) / 2;
  const M = (P * vao) / 8;
  const sigma = (gamaF * M) / W;
  const flecha = (5 * P * vao ** 3) / (384 * E * I);
  return {
    capacidade: cap,
    passos: [
      real?.ix
        ? { rotulo: 'Inércia (catálogo)', formula: 'Ix informada pelo fabricante', valor: `${cientifico(I)} mm⁴` }
        : { rotulo: 'Inércia do caixão', formula: `I = [b·h³ − (b−2t)·(h−2t)³] / 12`, valor: `${cientifico(I)} mm⁴` },
      { rotulo: 'Módulo resistente', formula: real?.wx ? 'Wx informado pelo fabricante' : `W = I / (h/2) = I / ${num(h / 2, 1)}`, valor: `${cientifico(W)} mm³` },
      { rotulo: `Carga por longarina com ${num(cap)} kg no par`, formula: `P = ${num(cap)} kg · ${num(g, 2)} m/s² / 2 (distribuída)`, valor: `${num(P)} N` },
      { rotulo: 'Momento no meio do vão', formula: `M = P · L / 8 = ${num(P)} · ${num(vao)} / 8`, valor: `${cientifico(M)} N·mm` },
      { rotulo: 'Tensão (com γf = 1,4)', formula: `σ = 1,4 · M / W  ≤  fy / 1,1 = ${num(fy / 1.1, 0)} MPa`, valor: `${num(sigma, 0)} MPa` },
      { rotulo: 'Flecha', formula: `f = 5 · P · L³ / (384 · E · I)  ≤  L / 200 = ${num(vao / 200, 1)} mm`, valor: `${num(flecha, 1)} mm` },
      { rotulo: 'Capacidade por par', formula: 'a maior carga que passa nas duas verificações', valor: `${num(cap)} kg` },
    ],
  };
}

/** Peso por metro e da peça de altura H (mm) de uma coluna */
export function passosPesoColuna(pc: PerfilColuna, t: number, H: number): { passos: Passo[]; kgm: number; peso: number } {
  const real = pc.props?.[String(t)]?.area;
  const A = areaColuna(pc, t);
  const kgm = A * densidade * 1000;
  const peso = (kgm * H) / 1000;
  return {
    kgm,
    peso,
    passos: [
      real
        ? { rotulo: 'Área da seção (catálogo)', formula: 'A informada pelo fabricante', valor: `${num(A, 1)} mm²` }
        : { rotulo: 'Área da chapa dobrada (C)', formula: `A = t · (b + 2d) = ${num(t, 2)} · (${pc.b} + 2 · ${pc.d})`, valor: `${num(A, 1)} mm²` },
      { rotulo: 'Peso por metro', formula: `kg/m = A · 0,00785 = ${num(A, 1)} · 0,00785`, valor: `${num(kgm, 2)} kg/m` },
      { rotulo: `Peso de uma coluna de ${num(H)} mm`, formula: `${num(kgm, 2)} kg/m · ${num(H / 1000, 3)} m`, valor: `${num(peso, 1)} kg` },
    ],
  };
}

/** Resistência de uma coluna para um trecho livre, passo a passo */
export function passosCapacidadeColuna(pc: PerfilColuna, t: number, fy: number, trecho: number, passo: number): { passos: Passo[]; capacidade: number } {
  const r = resistenciaColuna(pc, t, fy, trecho, passo);
  const Nex = (Math.PI ** 2 * E * r.ix) / (1.2 * trecho) ** 2;
  const Ney = (Math.PI ** 2 * E * r.iy) / passo ** 2;
  return {
    capacidade: r.capacidadeKg,
    passos: [
      { rotulo: 'Área efetiva (furos e flambagem local)', formula: pc.props?.[String(t)]?.areaEfetiva ? 'Aef informada pelo fabricante' : `Aef = 0,85 · A = 0,85 · ${num(r.area, 1)}`, valor: `${num(r.areaEfetiva, 1)} mm²` },
      { rotulo: 'Inércias', formula: 'Ix (sentido do corredor) e Iy (plano do quadro)', valor: `${cientifico(r.ix)} / ${cientifico(r.iy)} mm⁴` },
      { rotulo: `Flambagem no corredor (trecho livre ${num(trecho)} mm, K = 1,2)`, formula: 'Nex = π² · E · Ix / (K · L)²', valor: `${num(Nex / 1000, 1)} kN` },
      { rotulo: `Flambagem no quadro (travamento a cada ${num(passo)} mm)`, formula: 'Ney = π² · E · Iy / L²', valor: `${num(Ney / 1000, 1)} kN` },
      { rotulo: 'Esbeltez reduzida', formula: 'λ₀ = √(Aef · fy / Ne), com Ne o menor dos dois', valor: num(r.lambda0, 2) },
      { rotulo: 'Fator de redução', formula: r.lambda0 <= 1.5 ? 'χ = 0,658^(λ₀²)' : 'χ = 0,877 / λ₀²', valor: num(r.chi, 3) },
      { rotulo: 'Resistência de cálculo', formula: `NRd = χ · Aef · fy / 1,2  (fy = ${fy} MPa)`, valor: `${num(r.nRd / 1000, 1)} kN` },
      { rotulo: 'Capacidade por coluna', formula: `NRd / (1,4 · ${num(g, 2)})`, valor: `${num(r.capacidadeKg)} kg` },
    ],
  };
}

/** Área estimada de uma seção da peça (mm²), pela forma: tubo/caixão, C ou I */
export function areaDaSecao(s: Secao, alt: number, larg: number): number {
  if (s.forma === 'tubo') return 2 * s.t * (alt + larg - 2 * s.t);
  if (s.forma === 'C') return s.t * (alt + 2 * larg + 2 * s.aba);
  return 2 * larg * s.tf + (alt - 2 * s.tf) * s.tw;
}

/** Medidas de uma peça de exemplo: comprimento (a maior), altura e largura da seção */
export function medidasDaPeca(p: PecaBim): { comprimento: number; secao: [number, number] } {
  const [a, b, c] = [...p.s].sort((x, y) => y - x);
  return { comprimento: p.comprimento || a, secao: [b, c] };
}

/** Página do livro de uma ficha (coluna e longarina: a do primeiro perfil) */
export function idPaginaDaFicha(f: FichaPeca): string {
  if (f.classe === 'coluna') return `coluna-${slug(PERFIS_COLUNA[0]?.id ?? '')}`;
  if (f.classe === 'longarina') return `longarina-${slug(PERFIS_LONGARINA[0]?.id ?? '')}`;
  return slug(f.nome);
}

/** O projeto aberto usa este perfil? Devolve as chapas usadas (a mais comum primeiro) e um texto curto */
export function usoDoPerfil(cfg: RackConfig, pg: PaginaBanco): { espessuras: number[]; texto: string } | null {
  if (!pg.perfilId || !pg.ficha?.produtos.includes(cfg.produto)) return null;
  const chapa = (t: number) => `#${num(t, 2)}`;
  if (pg.tipo === 'coluna') return pg.perfilId === cfg.coluna.perfilId ? { espessuras: [cfg.coluna.espessura], texto: `Colunas do projeto aberto, chapa ${chapa(cfg.coluna.espessura)}` } : null;
  if (pg.tipo !== 'longarina') return null;
  const planos = [...cfg.planos, ...cfg.conjuntos.flatMap((k) => k.planos)].filter((p) => p.longarinaId === pg.perfilId);
  if (!planos.length) return null;
  const conta = new Map<number, number>();
  for (const p of planos) conta.set(p.espessura, (conta.get(p.espessura) ?? 0) + 1);
  const espessuras = [...conta.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t);
  return { espessuras, texto: `${planos.length} nível(is) do projeto aberto, chapa ${espessuras.map(chapa).join(', ')}` };
}
