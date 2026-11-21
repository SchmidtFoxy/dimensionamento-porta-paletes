// "Comparar soluções": para um espaço livre (comprimento × largura × pé-direito), quantas posições cabem em
// cada produto de armazenagem de paletes e com que seletividade. Cada solução é um projeto pronto (cópia do
// atual com o produto montado) que pode virar o projeto aberto. Corredor de manobra de 3,5 m na frente das
// ruas/canais (dinâmico: nos dois lados). Estimativa para conversa com o cliente, não substitui o projeto.

import { quantitativos } from './calculo.ts';
import { encaixarDriveIn, geometriaDriveIn, verificarDriveIn } from './driveIn.ts';
import { encaixarFluxo, geometriaFluxo, verificarFluxo } from './fluxo.ts';
import { novoId, type Produto, type RackConfig } from './modelo.ts';
import { montarArmazem } from './montagem.ts';
import { pecasDoProjeto, prazoMontagem } from './bimProdutos.ts';
import { verificar } from './calculo.ts';
import { PERFIS_COLUNA, PERFIS_LONGARINA } from './catalogo.ts';

export const CORREDOR_MANOBRA = 3500;

export interface Solucao {
  produto: Produto;
  nome: string;
  posicoes: number;
  /** Paletes que se pega direto, sem mexer em outro */
  acessiveis: number;
  regra: string;
  ok: boolean;
  cfg: RackConfig;
  /** Aço estrutural (colunas, longarinas, trilhos, vigas), em kg */
  acoKg?: number;
  /** Prazo de montagem de referência (dias úteis, com a equipe da proposta) */
  diasMontagem?: number;
}

/** Níveis a cada (carga + folga) até o pé-direito, começando em `primeiro` */
function niveisAte(cfg: RackConfig, primeiro: number, folga: number, topoMax: number, max: number): { id: string; altura: number }[] {
  const passo = Math.ceil((cfg.palete.alturaCarga + folga) / 50) * 50;
  const alturas: number[] = [];
  for (let y = primeiro; y <= topoMax && alturas.length < max; y += passo) alturas.push(y);
  return alturas.map((altura) => ({ id: novoId(), altura }));
}

/** Coluna mais leve que passa; se nenhuma passa, tira o nível de cima e tenta de novo */
function reforcar(c: RackConfig, niveis: { altura: number }[], passa: () => boolean): boolean {
  const opcoes = PERFIS_COLUNA.flatMap((p) => p.espessuras.map((espessura) => ({ perfilId: p.id, espessura })));
  const original = { ...c.coluna };
  while (niveis.length) {
    if (passa()) return true;
    for (const o of opcoes) {
      Object.assign(c.coluna, o);
      if (passa()) return true;
    }
    Object.assign(c.coluna, original);
    niveis.pop();
  }
  return false;
}

/** Melhor das duas orientações (o comprimento do espaço na largura das ruas ou na profundidade) */
function melhor(a: Solucao | null, b: Solucao | null): Solucao | null {
  if (!a) return b;
  if (!b) return a;
  return b.posicoes > a.posicoes ? b : a;
}

export function compararSolucoes(base: RackConfig, comprimento: number, largura: number, peDireito: number): Solucao[] {
  const copia = (produto: Produto): RackConfig => {
    const c = structuredClone(base);
    c.produto = produto;
    c.checklist.peDireito = peDireito;
    return c;
  };
  const sol: Solucao[] = [];

  // porta-paletes seletivo: a montagem automática do modo rápido num galpão do tamanho do espaço
  {
    const c = copia('portaPaletes');
    Object.assign(c.galpao, { comprimento, largura });
    c.rapido.objetivo = 'encher';
    Object.assign(c.cenario, { galpao: true, docas: 0, picking: false, areaDocas: 4000, folgaFundo: 0, folgaEsquerda: 0, folgaDireita: 0 });
    const r = montarArmazem(c);
    const q = quantitativos(c);
    if (r.posicoes > 0) sol.push({ produto: 'portaPaletes', nome: 'Porta-paletes seletivo', posicoes: q.posicoesPalete, acessiveis: q.posicoesPalete, regra: 'Acesso a todos os paletes', ok: verificar(c).ok, cfg: c });
  }

  // drive-in: corredor de manobra na frente; as ruas ocupam o resto
  const driveIn = (L: number, P: number): Solucao | null => {
    const c = copia('driveIn');
    const d = c.driveIn;
    d.altura = Math.min(14000, Math.max(2500, peDireito - 300));
    d.usarPiso = true;
    d.niveis = niveisAte(c, Math.ceil((c.palete.alturaCarga + 200) / 50) * 50, 200, Math.min(d.altura - 300, peDireito - c.palete.alturaCarga - 200), 8);
    if (!encaixarDriveIn(c, L, P - CORREDOR_MANOBRA) || !d.niveis.length) return null;
    if (!reforcar(c, d.niveis, () => verificarDriveIn(c).ok)) return null;
    const g = geometriaDriveIn(c);
    return { produto: 'driveIn', nome: 'Drive-in', posicoes: g.posicoes, acessiveis: d.ruas * g.bases.length, regra: 'Último que entra, primeiro que sai (por rua)', ok: verificarDriveIn(c).ok, cfg: c };
  };
  const di = melhor(driveIn(largura, comprimento), driveIn(comprimento, largura));
  if (di) sol.push(di);

  // dinâmico (corredor dos dois lados) e push back (um corredor)
  for (const produto of ['dinamico', 'pushBack'] as const) {
    const montar = (L: number, P: number): Solucao | null => {
      const c = copia(produto);
      const f = c[produto];
      f.altura = Math.min(14000, Math.max(2500, peDireito - 300));
      if (!encaixarFluxo(c, L, P - CORREDOR_MANOBRA * (produto === 'dinamico' ? 2 : 1))) return null;
      const queda = geometriaFluxo(c).queda;
      f.niveis = niveisAte(c, Math.ceil((queda + 150) / 50) * 50, 250, Math.min(f.altura - 300, peDireito - c.palete.alturaCarga - 250), 8);
      if (!f.niveis.length) return null;
      // longarina mais leve que aguenta a linha de paletes; depois a coluna
      const longarinas = PERFIS_LONGARINA.flatMap((p) => p.espessuras.map((espessura) => ({ longarinaId: p.id, espessura })));
      if (!verificarFluxo(c).longarina.ok) {
        const boa = longarinas.find((l) => (Object.assign(f, l), verificarFluxo(c).longarina.ok));
        if (!boa) return null;
        Object.assign(f, boa);
      }
      if (!reforcar(c, f.niveis, () => verificarFluxo(c).ok)) return null;
      const g = geometriaFluxo(c);
      return {
        produto,
        nome: produto === 'dinamico' ? 'Dinâmico' : 'Push back',
        posicoes: g.posicoes,
        acessiveis: f.modulos * f.canais * f.niveis.length,
        regra: produto === 'dinamico' ? 'Primeiro que entra, primeiro que sai' : 'Último que entra, primeiro que sai (por canal)',
        ok: verificarFluxo(c).ok,
        cfg: c,
      };
    };
    const s = melhor(montar(largura, comprimento), montar(comprimento, largura));
    if (s) sol.push(s);
  }
  // aço e prazo de montagem de cada solução, pelas peças do BIM
  for (const x of sol) {
    x.acoKg = pecasDoProjeto(x.cfg).reduce((s, p) => s + (p.pesoKg ?? 0), 0);
    x.diasMontagem = prazoMontagem(x.cfg).dias;
  }
  return sol;
}
