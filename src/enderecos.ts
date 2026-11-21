// Endereçamento do armazém, no padrão usado pelos WMS: Rua – Prédio – Nível – Apartamento.
//  - Rua: cada corredor por onde se chega às posições, numerado de 01 em diante (de frente para o fundo).
//  - Prédio: cada módulo ao longo da rua; o lado da frente da rua fica com os ímpares e o lado do fundo
//    com os pares (1, 3, 5... de um lado; 2, 4, 6... do outro), da esquerda para a direita.
//  - Nível: 1 é o mais baixo (o piso, quando há paletes no chão).
//  - Apartamento: a posição dentro do nível, da esquerda para a direita.
// Exemplo: 02-015-3-1 = rua 2, prédio 15, nível 3, apartamento 1.

import { geometria, pisoNoVao, planosDoVao, xsPaletes } from './calculo.ts';
import type { RackConfig } from './modelo.ts';

export interface Rua {
  numero: number;
  /** Centro do corredor no eixo da profundidade (mm, com o layout centrado na origem) */
  z: number;
  /** Início e fim do corredor no comprimento (mm, centrado na origem) */
  x0: number;
  x1: number;
}

export interface Endereco {
  codigo: string;
  rua: number;
  predio: number;
  nivel: number;
  apto: number;
  fileira: number;
  bloco: number;
  blocoId: string;
  mod: number;
  /** Id do nível no projeto ('piso' ou o id do plano de longarinas) */
  nivelId: string;
  /** Altura de apoio do palete (mm) */
  altura: number;
}

const dois = (n: number) => String(n).padStart(2, '0');
const tres = (n: number) => String(n).padStart(3, '0');

export const codigoEndereco = (rua: number, predio: number, nivel: number, apto: number): string => `${dois(rua)}-${tres(predio)}-${nivel}-${apto}`;

/** Corredor (índice de 0 a nº de blocos) por onde se chega a cada fileira; o 0 fica antes do 1º bloco. */
function corredorDaFileira(cfg: RackConfig, fi: number): number {
  const g = geometria(cfg);
  const f = g.fileiras[fi];
  const nb = g.blocos.length;
  if (f.dupla) return f.primeiraDoBloco ? f.bloco : f.bloco + 1;
  // fileira simples: prefere o corredor interno depois dela; no último bloco, o de antes
  if (f.bloco + 1 < nb) return f.bloco + 1;
  return f.bloco > 0 ? f.bloco : 0;
}

/** Ruas, prédios e as posições de cada módulo com seus códigos. */
export function enderecamento(cfg: RackConfig): { ruas: Rua[]; enderecos: Endereco[]; predioDe: (fileira: number, mod: number) => { rua: number; predio: number } | null } {
  const g = geometria(cfg);
  const oz = -g.larguraTotal / 2;
  const corredor = cfg.layout.corredor;
  // centro de cada corredor possível (antes do 1º bloco, entre blocos e depois do último)
  const zCorredor = (k: number): number => {
    if (k === 0) return oz + (g.blocos[0]?.z0 ?? 0) - corredor / 2;
    const b = g.blocos[k - 1];
    return oz + b.z0 + b.prof + (b.corredorApos || corredor) / 2;
  };
  const porFileira = g.fileiras.map((_, fi) => corredorDaFileira(cfg, fi));
  const usados = [...new Set(porFileira)].sort((a, b) => a - b);
  const numero = new Map(usados.map((k, i) => [k, i + 1]));
  const ruas: Rua[] = usados.map((k) => ({ numero: numero.get(k)!, z: zCorredor(k), x0: -g.comprimento / 2, x1: g.comprimento / 2 }));

  const predioDe = (fi: number, mod: number): { rua: number; predio: number } | null => {
    const f = g.fileiras[fi];
    if (!f) return null;
    const k = porFileira[fi];
    const rua = numero.get(k)!;
    // fileira na frente da rua (menor z que o corredor): ímpares; no fundo: pares
    const frente = oz + f.z0 < zCorredor(k);
    return { rua, predio: mod * 2 + (frente ? 1 : 2) };
  };

  const enderecos: Endereco[] = [];
  g.fileiras.forEach((f, fi) => {
    const blocoId = cfg.layout.blocos[f.bloco].id;
    for (const v of f.vaos) {
      if (!v.paletes) continue;
      const p = predioDe(fi, v.indice)!;
      const niveis = [...(pisoNoVao(cfg, v) ? [{ id: 'piso', altura: 0 }] : []), ...planosDoVao(cfg, v).map((pl) => ({ id: pl.id, altura: pl.altura }))];
      niveis.forEach((n, ni) =>
        xsPaletes(cfg, v).forEach((_, slot) =>
          enderecos.push({ codigo: codigoEndereco(p.rua, p.predio, ni + 1, slot + 1), rua: p.rua, predio: p.predio, nivel: ni + 1, apto: slot + 1, fileira: fi, bloco: f.bloco, blocoId, mod: v.indice, nivelId: n.id, altura: n.altura }),
        ),
      );
    }
  });
  enderecos.sort((a, b) => a.rua - b.rua || a.predio - b.predio || a.nivel - b.nivel || a.apto - b.apto);
  return { ruas, enderecos, predioDe };
}

/** Lista de endereços em CSV (separador ";", como o Excel em português abre direto). */
export function enderecosCsv(cfg: RackConfig): string {
  const { enderecos } = enderecamento(cfg);
  const linhas = ['Endereço;Rua;Prédio;Nível;Apartamento;Bloco;Módulo;Altura de apoio (mm)'];
  for (const e of enderecos) linhas.push([e.codigo, e.rua, e.predio, e.nivel, e.apto, e.blocoId, e.mod + 1, e.altura].join(';'));
  return '﻿' + linhas.join('\r\n') + '\r\n';
}
