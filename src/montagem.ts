// Montagem automática do armazém (modo rápido): a partir do galpão, do palete e de quanto se quer
// guardar, define vão, profundidade, níveis, blocos e perfis. Sem DOM; altera o projeto recebido.
//
// Regras (simples e conservadoras, ajustáveis depois no modo completo):
//  - vão: paletes por nível × largura do palete + 100 mm de folga entre eles e nas pontas;
//  - profundidade do quadro: profundidade do palete − 200 mm (o palete passa 100 mm de cada lado);
//  - níveis: passo = altura da carga + 150 mm de folga + 150 mm da longarina; o topo da carga do
//    último nível fica pelo menos 400 mm abaixo do pé-direito;
//  - layout: o calculador de módulos encaixa as fileiras na área que sobra tirando o picking, o
//    corredor das pontas e a área das docas; se o galpão não comportar, tira módulos ou blocos.

import { dimensionarAutomatico, quantitativos, verificar } from './calculo.ts';
import { calcularLayout } from './calculador.ts';
import { cenario } from './cenario.ts';
import { LIMITES, novoId, type Plano, type RackConfig } from './modelo.ts';

export interface ResultadoMontagem {
  ok: boolean;
  posicoes: number;
  niveis: number;
  avisos: string[];
}

const acima = (v: number, passo = 50): number => Math.ceil(v / passo) * passo;
const limitar = (v: number, [min, max]: readonly [number, number]): number => Math.min(max, Math.max(min, v));

/** Níveis que cabem no pé-direito para a altura de carga do projeto. */
export function niveisPeloPeDireito(cfg: RackConfig): number[] {
  const passo = acima(cfg.palete.alturaCarga + 300);
  const livre = cfg.checklist.peDireito - 400 - cfg.palete.alturaCarga;
  const n = limitar(Math.floor(livre / passo), [1, LIMITES.maxPlanos]);
  return Array.from({ length: n }, (_, k) => passo * (k + 1));
}

/** Texto do aviso: os blocos montados à mão não cabem no galpão informado (a planta aumenta o galpão) */
export function avisoGalpaoPequeno(cfg: RackConfig): string {
  const cen = cenario(cfg);
  const m = (v: number) => (v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  return `Os blocos não cabem no galpão de ${m(cfg.galpao.comprimento)} × ${m(cfg.galpao.largura)} m com os corredores, as docas e o picking: a planta mostra o galpão ampliado para ${m(cen.medidas.x)} × ${m(cen.medidas.z)} m. Tire módulos ou blocos, ou aumente o galpão no passo 1.`;
}

export function montarArmazem(cfg: RackConfig): ResultadoMontagem {
  const avisos: string[] = [];
  const pal = cfg.palete;
  pal.usarPiso = true;
  pal.mostrar = true;

  // vão e profundidade a partir do palete
  cfg.dimensoes.vao = limitar(acima(pal.porNivel * pal.largura + (pal.porNivel + 1) * 100), LIMITES.vao);
  cfg.dimensoes.profundidade = limitar(acima(pal.profundidade - 200), LIMITES.profundidade);

  // níveis pelo pé-direito; um conjunto só de níveis, e as trocas de carga antigas deixam de valer
  const alturas = niveisPeloPeDireito(cfg);
  const carga = limitar(cfg.rapido.pesoPalete * pal.porNivel, LIMITES.carga);
  const base = cfg.planos[0];
  cfg.planos = alturas.map(
    (altura): Plano => ({ id: novoId(), altura, carga, longarinaId: base?.longarinaId ?? 'LC120', espessura: base?.espessura ?? 1.5, picking: false }),
  );
  cfg.conjuntos = [];
  pal.trocas = [];
  const topo = alturas[alturas.length - 1];
  cfg.dimensoes.altura = limitar(Math.min(acima(topo + 600), Math.max(topo + 150, cfg.checklist.peDireito - 100)), LIMITES.altura);

  // blocos montados pela pessoa: ficam como estão (o galpão do passo 1 não refaz o arranjo)
  if (cfg.rapido.objetivo === 'blocos') {
    if (!cfg.layout.blocos.length) cfg.layout.blocos = [{ id: novoId(), tipo: 'simples', modulos: 4, especiais: [], corredorApos: null }];
    const cen = cenario(cfg);
    if (cfg.cenario.galpao && cen.ativo && cen.ampliado) avisos.push(avisoGalpaoPequeno(cfg));
  } else if (!encaixarNoGalpao(cfg, cfg.rapido.arranjo)) {
    avisos.push('O galpão é pequeno demais para a estrutura com este palete. Aumente as medidas ou diminua a área das docas e do picking.');
    return { ok: false, posicoes: 0, niveis: alturas.length, avisos };
  }

  // objetivo em posições: tira blocos do fim e depois módulos, sem ficar abaixo do pedido
  if (cfg.rapido.objetivo === 'posicoes') {
    const alvo = cfg.rapido.posicoes;
    const total = () => quantitativos(cfg).posicoesPalete;
    if (total() < alvo) avisos.push(`O galpão comporta ${total().toLocaleString('pt-BR')} posições, menos que as ${alvo.toLocaleString('pt-BR')} pedidas.`);
    else {
      while (cfg.layout.blocos.length > 1) {
        const ultimo = cfg.layout.blocos.pop()!;
        if (total() < alvo) {
          cfg.layout.blocos.push(ultimo);
          break;
        }
      }
      for (let i = 0; i < 200 && cfg.layout.blocos.some((b) => b.modulos > 1); i++) {
        const maior = cfg.layout.blocos.reduce((a, b) => (b.modulos > a.modulos ? b : a));
        maior.modulos--;
        if (total() < alvo) {
          maior.modulos++;
          break;
        }
      }
    }
  }

  if (!dimensionarAutomatico(cfg)) avisos.push('Alguma carga ficou acima do que os perfis do catálogo atendem: reduza o peso por palete ou ajuste no modo completo.');
  const v = verificar(cfg);
  for (const a of v.avisos) if (a.nivel === 'erro') avisos.push(a.texto);
  return { ok: v.ok, posicoes: quantitativos(cfg).posicoesPalete, niveis: alturas.length, avisos };
}

/**
 * Refaz só os blocos e módulos para a estrutura caber no galpão informado, descontando o picking, a área
 * das docas e os corredores das pontas. Vão, níveis, perfis e cargas ficam como estão; os módulos
 * especiais (túnel, vão livre) são mantidos onde ainda existirem. Devolve false se não couber nada.
 */
export function encaixarNoGalpao(cfg: RackConfig, preferencia: 'auto' | 'comprimento' | 'largura' = cfg.galpao.orientacao): boolean {
  if (preferencia === 'auto') {
    // tenta as duas e fica com a que guarda mais paletes
    const tentativas = (['comprimento', 'largura'] as const).map((o) => {
      const c = structuredClone(cfg);
      return encaixarEm(c, o) ? c : null;
    });
    const pos = (c: RackConfig | null) => (c ? quantitativos(c).posicoesPalete : -1);
    const melhor = pos(tentativas[1]) > pos(tentativas[0]) ? tentativas[1] : tentativas[0];
    if (!melhor) return false;
    cfg.layout.blocos = melhor.layout.blocos;
    cfg.galpao.orientacao = melhor.galpao.orientacao;
    return true;
  }
  return encaixarEm(cfg, preferencia);
}

/** Encaixe com as fileiras ao longo de uma das medidas do galpão (o cenário gira o prédio para isso). */
function encaixarEm(cfg: RackConfig, orientacao: 'comprimento' | 'largura'): boolean {
  const cor = cfg.layout.corredor;
  const c = cfg.cenario;
  cfg.galpao.orientacao = orientacao;
  // medida no sentido das fileiras (A) e a transversal (B)
  const [A, B] = orientacao === 'comprimento' ? [cfg.galpao.comprimento, cfg.galpao.largura] : [cfg.galpao.largura, cfg.galpao.comprimento];
  const util = {
    ...cfg,
    galpao: {
      ...cfg.galpao,
      orientacao: 'comprimento' as const,
      comprimento: A - (c.galpao && c.picking ? c.larguraPicking + cfg.galpao.recuo + cor : 0) - (c.galpao ? cor * 2 + c.folgaEsquerda + c.folgaDireita : 0),
      largura: B - (c.galpao ? c.areaDocas + cor + c.folgaFundo : 0),
      obstaculos: [],
    },
  };
  const res = util.galpao.comprimento > 0 && util.galpao.largura > 0 ? calcularLayout(util) : null;
  if (!res || !res.blocos.length) return false;
  const antigos = cfg.layout.blocos;
  cfg.layout.blocos = res.blocos.map((b, i) => ({
    id: antigos[i]?.id ?? novoId(),
    tipo: b.tipo,
    modulos: b.modulos,
    especiais: (antigos[i]?.especiais ?? []).filter((e) => e.indice < b.modulos),
    corredorApos: null,
    ...(antigos[i]?.conjuntoId !== undefined ? { conjuntoId: antigos[i].conjuntoId } : {}),
  }));

  // se o cenário ainda não couber no galpão informado, tira módulos (comprimento) ou blocos (largura)
  for (let i = 0; i < 400 && c.galpao; i++) {
    const cen = cenario(cfg);
    if (!cen.ampliado) break;
    const passaX = cen.medidas.x > A + 1;
    const blocos = cfg.layout.blocos;
    if (passaX && blocos.some((b) => b.modulos > 1)) blocos.forEach((b) => (b.modulos = Math.max(1, b.modulos - 1)));
    else if (blocos.length > 1) blocos.pop();
    else break;
  }
  for (const b of cfg.layout.blocos) b.especiais = b.especiais.filter((e) => e.indice < b.modulos);
  return true;
}

/**
 * A área dos porta-paletes marcada na planta (retângulo no sistema da cena, mm) vira os ajustes do
 * galpão: o que sobra na frente é a área das docas (recebimento e expedição), à esquerda o picking (e
 * folga, se sobrar), atrás e à direita, folgas. Depois disso, montar/encaixar põe a estrutura dentro.
 */
export function definirAreaEstrutura(cfg: RackConfig, r: { x0: number; x1: number; z0: number; z1: number }): void {
  const c = cfg.cenario;
  const cen = cenario(cfg);
  const I = cen.interno;
  const cor = cfg.layout.corredor;
  const recuo = Math.max(300, cfg.galpao.recuo);
  const s = c.ladoDocas === 'fundo' ? -1 : 1;
  const x0 = Math.max(I.x0, Math.min(r.x0, r.x1));
  const x1 = Math.min(I.x1, Math.max(r.x0, r.x1));
  const z0 = Math.max(I.z0, Math.min(r.z0, r.z1));
  const z1 = Math.min(I.z1, Math.max(r.z0, r.z1));
  const cem = (v: number) => Math.max(0, Math.round(v / 100) * 100);
  const frente = s === 1 ? I.z1 - z1 : z0 - I.z0;
  const fundo = s === 1 ? z0 - I.z0 : I.z1 - z1;
  c.areaDocas = limitar(cem(frente - cor), LIMITES.areaDocas);
  c.folgaFundo = limitar(cem(fundo - recuo), LIMITES.folga);
  const esq = x0 - I.x0;
  if (c.picking) {
    const base = recuo + c.larguraPicking + cor;
    if (esq < base) {
      c.larguraPicking = limitar(cem(esq - recuo - cor), LIMITES.larguraPicking);
      c.folgaEsquerda = 0;
    } else c.folgaEsquerda = limitar(cem(esq - base), LIMITES.folga);
  } else c.folgaEsquerda = limitar(cem(esq - cor), LIMITES.folga);
  c.folgaDireita = limitar(cem(I.x1 - x1 - cor), LIMITES.folga);
  c.modelo = 'personalizado';
}
