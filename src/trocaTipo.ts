// Trocar o tipo de módulos (ex.: o B01 vira A03): copia de um módulo que já é do tipo pedido o que define o
// tipo e é do módulo (normal / túnel / especial com vão e níveis próprios, altura das colunas, travamento em
// X, tela, protetor, travamento superior e o piso de cada nível). O que vem do bloco (os níveis de um módulo
// normal) não muda: se o bloco do alvo tem outros níveis, ele fica de um tipo parecido, e isso é avisado.

import { geometria, planosDoVao } from './calculo.ts';
import { ajustarModulo, ajusteDe, especialDe, pisoDaPosicao, trocarPiso, type ModuloEspecial, type AjusteModulo, type PisoNivel, type RackConfig } from './modelo.ts';
import { tiposDeModulo } from './tiposModulo.ts';

export interface RefModulo {
  bloco: number;
  mod: number;
}

/** Todos os módulos (da primeira fileira de cada bloco, como na planta) que têm o código pedido */
export function modulosDoTipo(cfg: RackConfig, codigo: string): RefModulo[] {
  const t = tiposDeModulo(cfg);
  return cfg.layout.blocos.flatMap((b, bloco) => Array.from({ length: b.modulos }, (_, mod) => ({ bloco, mod }))).filter((m) => t.codigoDe(m.bloco, m.mod) === codigo);
}

export interface ResultadoTroca {
  /** Módulos alterados */
  mudados: number;
  /** Já eram do tipo */
  iguais: number;
  /** Alterados, mas ficaram de outro tipo (níveis do bloco diferentes) */
  diferentes: RefModulo[];
}

interface DadosTipo {
  especial: ModuloEspecial | null;
  ajuste: AjusteModulo | null;
  pisos: (PisoNivel | null)[];
}

/** Faz os módulos `alvos` virarem do tipo `codigo`. Altera o projeto recebido. */
export function converterParaTipo(cfg: RackConfig, alvos: RefModulo[], codigo: string): ResultadoTroca {
  const exemplares = modulosDoTipo(cfg, codigo);
  if (!exemplares.length) return { mudados: 0, iguais: 0, diferentes: [] };
  const antes = tiposDeModulo(cfg);
  const g0 = geometria(cfg);
  const dados = new Map<string, DadosTipo>();
  const dadosDe = (ex: RefModulo): DadosTipo => {
    const chave = `${ex.bloco}:${ex.mod}`;
    let d = dados.get(chave);
    if (!d) {
      const b = cfg.layout.blocos[ex.bloco];
      const e = especialDe(b, ex.mod);
      const aj = ajusteDe(cfg, b.id, ex.mod);
      const v = g0.fileiras.find((f) => f.bloco === ex.bloco)?.vaos.find((x) => x.indice === ex.mod);
      d = { especial: e ? { ...e } : null, ajuste: aj ? { ...aj } : null, pisos: v ? planosDoVao(cfg, v).map((p) => pisoDaPosicao(cfg, b.id, ex.mod, p.id)) : [] };
      dados.set(chave, d);
    }
    return d;
  };
  // o exemplar do mesmo bloco, quando há (os níveis do bloco batem)
  const exemplarPara = (a: RefModulo) => exemplares.find((e) => e.bloco === a.bloco) ?? exemplares[0];

  let iguais = 0;
  const feitos: { alvo: RefModulo; ex: RefModulo; d: DadosTipo }[] = [];
  for (const a of alvos) {
    const b = cfg.layout.blocos[a.bloco];
    if (!b || a.mod >= b.modulos) continue;
    if (antes.codigoDe(a.bloco, a.mod) === codigo) {
      iguais++;
      continue;
    }
    const ex = exemplarPara(a);
    feitos.push({ alvo: a, ex, d: dadosDe(ex) });
  }
  // 1) tipo (especial / túnel) e ajustes do módulo
  for (const { alvo, d } of feitos) {
    const b = cfg.layout.blocos[alvo.bloco];
    b.especiais = b.especiais.filter((e) => e.indice !== alvo.mod);
    if (d.especial) b.especiais = [...b.especiais, { ...d.especial, indice: alvo.mod }].sort((p, q) => p.indice - q.indice);
    ajustarModulo(cfg, b.id, alvo.mod, (x) => {
      x.altura = d.ajuste?.altura ?? null;
      x.travX = d.ajuste?.travX ?? false;
      x.travSuperior = d.ajuste?.travSuperior ?? null;
      x.protetor = d.ajuste?.protetor ?? null;
      x.tela = d.ajuste?.tela ?? null;
    });
  }
  // 2) piso de cada nível (os níveis já são os novos: um túnel perde os de baixo)
  const g1 = geometria(cfg);
  for (const { alvo, d } of feitos) {
    const b = cfg.layout.blocos[alvo.bloco];
    const v = g1.fileiras.find((f) => f.bloco === alvo.bloco)?.vaos.find((x) => x.indice === alvo.mod);
    if (!v) continue;
    planosDoVao(cfg, v).forEach((p, k) => {
      const quer = d.pisos[k] ?? null;
      if (pisoDaPosicao(cfg, b.id, alvo.mod, p.id) !== quer) trocarPiso(cfg, 'posicao', b.id, alvo.mod, p.id, quer ?? 'nenhum');
    });
  }
  const depois = tiposDeModulo(cfg);
  const diferentes = feitos.filter(({ alvo, ex }) => depois.codigoDe(alvo.bloco, alvo.mod) !== depois.codigoDe(ex.bloco, ex.mod)).map(({ alvo }) => alvo);
  return { mudados: feitos.length, iguais, diferentes };
}
