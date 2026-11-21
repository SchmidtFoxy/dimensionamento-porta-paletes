// Tipos de módulo do projeto: cada combinação diferente de vão e níveis ganha um código (A01, A02, B01…),
// como nas listas de montagem dos fabricantes. A letra separa a "família" do módulo (largura do vão, tipo
// normal/túnel/especial e paletes por nível) e o número separa as variações de níveis dentro da família
// (alturas, longarinas e palete no piso). Cada tipo tem a sua vista frontal (vistas2d.ts).
// Conta por fileira: um bloco duplo tem os módulos das duas costas. O primeiro módulo de cada fileira é
// "inicial" (leva dois quadros); os demais são de "continuação" (aproveitam o quadro do vizinho).
// Sem DOM.

import { geometria, pesoColunaM, pesoLongarinaM, pisoNoVao, planosBaseDoVao, planosDoVao, type VaoGeo } from './calculo.ts';
import { codigoColuna, codigoLongarina, perfilColuna, perfilLongarina } from './catalogo.ts';
import { PISOS_NIVEL, pisoDaPosicao, type PisoNivel, type Plano, type RackConfig, type TipoModulo } from './modelo.ts';

export interface TipoDeModulo {
  codigo: string;
  letra: string;
  numero: number;
  largura: number;
  tipo: TipoModulo;
  semCarga: boolean;
  paletes: number;
  piso: boolean;
  /** Níveis de longarina do módulo, de baixo para cima */
  planos: Plano[];
  /** Número de cada nível no bloco (N1, N2…), na mesma ordem de `planos` */
  numerosNiveis: number[];
  /** Módulos deste tipo no projeto (somando as costas dos blocos duplos) */
  quantidade: number;
  iniciais: number;
  continuacoes: number;
  /** Posições-palete de um módulo deste tipo */
  posicoesPorModulo: number;
  /** Blocos (índices) onde o tipo aparece */
  blocos: number[];
  /** Altura das colunas (mm) */
  altura: number;
  /** Travamento em X no fundo */
  travX: boolean;
  /** Bandeja / OSB de cada nível (mesma ordem de `planos`; null = só longarinas) */
  pisos: (PisoNivel | null)[];
  /** Tela de fundo */
  tela: 'nylon' | 'metalica' | null;
  /** Protetor de coluna forçado no módulo (null = como no projeto) */
  protetor: boolean | null;
  /** Travamento superior forçado no módulo (null = como no projeto) */
  travSuperior: boolean | null;
  /** Um vão deste tipo (para desenhar) */
  exemplo: VaoGeo;
}

export interface TiposDoProjeto {
  tipos: TipoDeModulo[];
  /** Código do módulo `mod` do bloco `bloco` ('' se não existir) */
  codigoDe(bloco: number, mod: number): string;
}

const letraDe = (i: number): string => (i < 26 ? String.fromCharCode(65 + i) : letraDe(Math.floor(i / 26) - 1) + String.fromCharCode(65 + (i % 26)));

export function tiposDeModulo(cfg: RackConfig): TiposDoProjeto {
  const g = geometria(cfg);
  const familias: string[] = [];
  const variacoes = new Map<string, string[]>();
  const porChave = new Map<string, TipoDeModulo>();
  const codigos = new Map<string, string>();

  for (const f of g.fileiras) {
    for (const v of f.vaos) {
      const doBloco = planosBaseDoVao(cfg, v);
      const planos = planosDoVao(cfg, v);
      const piso = pisoNoVao(cfg, v);
      const fam = `${v.tipo}|${v.largura}|${v.semCarga ? 1 : 0}|${v.paletes}`;
      const aj = v.ajuste;
      // qualquer acessório diferente no módulo vira outra variação (A01 → A02)
      const blocoId = cfg.layout.blocos[f.bloco].id;
      const pisos = planos.map((p) => pisoDaPosicao(cfg, blocoId, v.indice, p.id));
      const vari = [
        piso ? 'P' : '-',
        planos.map((p, k) => `${p.altura}:${p.longarinaId}:${p.espessura}:${pisos[k] ?? ''}`).join(','),
        v.altura,
        aj?.travX ? 'X' : '',
        aj?.tela ?? '',
        aj?.protetor ?? '',
        aj?.travSuperior ?? '',
      ].join('|');
      let fi = familias.indexOf(fam);
      if (fi < 0) fi = familias.push(fam) - 1;
      const lista = variacoes.get(fam) ?? [];
      if (!variacoes.has(fam)) variacoes.set(fam, lista);
      let vi = lista.indexOf(vari);
      if (vi < 0) vi = lista.push(vari) - 1;
      const chave = `${fam}#${vari}`;
      let t = porChave.get(chave);
      if (!t) {
        const letra = letraDe(fi);
        const numero = vi + 1;
        t = {
          codigo: `${letra}${String(numero).padStart(2, '0')}`,
          letra,
          numero,
          largura: v.largura,
          tipo: v.tipo,
          semCarga: v.semCarga,
          paletes: v.paletes,
          piso,
          planos,
          numerosNiveis: planos.map((p) => doBloco.indexOf(p) + 1),
          quantidade: 0,
          iniciais: 0,
          continuacoes: 0,
          posicoesPorModulo: v.paletes * (planos.length + (piso ? 1 : 0)),
          blocos: [],
          exemplo: v,
          altura: v.altura,
          travX: !!aj?.travX,
          pisos,
          tela: aj?.tela ?? null,
          protetor: aj?.protetor ?? null,
          travSuperior: aj?.travSuperior ?? null,
        };
        porChave.set(chave, t);
      }
      t.quantidade++;
      if (v.indice === 0) t.iniciais++;
      else t.continuacoes++;
      if (!t.blocos.includes(f.bloco)) t.blocos.push(f.bloco);
      if (f.primeiraDoBloco) codigos.set(`${f.bloco}:${v.indice}`, chave);
    }
  }
  // códigos pela quantidade: a família e a variação mais comuns ficam com A e 01 (o módulo alterado vira A02)
  const entradas = [...porChave.entries()];
  const famDe = (ch: string) => ch.slice(0, ch.indexOf('#'));
  const totalFam = (fam: string) => entradas.filter(([ch]) => famDe(ch) === fam).reduce((s, [, t]) => s + t.quantidade, 0);
  const ordemFam = [...familias].sort((a, b) => totalFam(b) - totalFam(a) || familias.indexOf(a) - familias.indexOf(b));
  ordemFam.forEach((fam, fi) => {
    entradas
      .filter(([ch]) => famDe(ch) === fam)
      .sort(([, a], [, b]) => b.quantidade - a.quantidade)
      .forEach(([, t], vi) => {
        t.letra = letraDe(fi);
        t.numero = vi + 1;
        t.codigo = `${t.letra}${String(t.numero).padStart(2, '0')}`;
      });
  });
  const tipos = [...porChave.values()].sort((a, b) => (a.letra.length - b.letra.length) || a.letra.localeCompare(b.letra) || a.numero - b.numero);
  return { tipos, codigoDe: (bloco, mod) => porChave.get(codigos.get(`${bloco}:${mod}`) ?? '')?.codigo ?? '' };
}

/** Descrição curta do tipo: "vão 2.700 · 4 níveis + piso · 2 paletes/nível". */
export function resumoTipo(t: TipoDeModulo): string {
  const vao = `vão ${t.largura.toLocaleString('pt-BR')}`;
  if (t.semCarga) return `${vao} · livre (sem longarinas)`;
  const niv = `${t.planos.length} nível(is)${t.piso ? ' + piso' : ''}`;
  const tipo = t.tipo === 'tunel' ? ' · túnel' : t.tipo === 'especial' ? ' · especial' : '';
  const extras = [
    t.travX ? 'trav. em X' : '',
    ...[...new Set(t.pisos.filter((p): p is PisoNivel => !!p))].map((p) => `${(PISOS_NIVEL.find(([k]) => k === p)?.[1] ?? '').toLowerCase()} (${t.pisos.filter((x) => x === p).length} nív.)`),
    t.tela ? `tela ${t.tela === 'nylon' ? 'de nylon' : 'metálica'}` : '',
    t.protetor === true ? 'protetor' : t.protetor === false ? 'sem protetor' : '',
    t.travSuperior === true ? 'trav. superior' : t.travSuperior === false ? 'sem trav. superior' : '',
  ].filter(Boolean);
  return `${vao} · altura ${t.altura.toLocaleString('pt-BR')} · ${niv} · ${t.paletes} palete(s)/nível${tipo}${extras.length ? ` · ${extras.join(' · ')}` : ''}`;
}

export interface PecaDoTipo {
  item: string;
  descricao: string;
  /** Quantidade num módulo inicial (primeiro da fileira: dois quadros) */
  inicial: number;
  /** Quantidade num módulo de continuação (aproveita o quadro do vizinho) */
  continuacao: number;
  /** Total no projeto para este tipo */
  total: number;
}

/**
 * Peças de um módulo do tipo (lista de montagem / produção): quadros, colunas, sapatas, chumbadores e as
 * longarinas por perfil e comprimento. Totais = iniciais × inicial + continuações × continuação.
 */
export function pecasDoTipo(cfg: RackConfig, t: TipoDeModulo): { pecas: PecaDoTipo[]; pesoContinuacaoKg: number } {
  const { altura, profundidade } = cfg.dimensoes;
  const linha = (item: string, descricao: string, inicial: number, continuacao: number): PecaDoTipo => ({
    item,
    descricao,
    inicial,
    continuacao,
    total: t.iniciais * inicial + t.continuacoes * continuacao,
  });
  const pecas: PecaDoTipo[] = [
    linha('Quadro', `${t.altura} × ${profundidade} mm`, 2, 1),
    linha('Coluna', codigoColuna(cfg.coluna.perfilId, cfg.coluna.espessura), 4, 2),
    linha('Sapata', cfg.estrutura.sapata, 4, 2),
    linha('Chumbador', '', 8, 4),
  ];
  const grupos = new Map<string, number>();
  for (const p of t.planos) {
    const chave = `${codigoLongarina(p.longarinaId, p.espessura)} · ${t.largura} mm`;
    grupos.set(chave, (grupos.get(chave) ?? 0) + 2);
  }
  for (const [descricao, n] of grupos) pecas.push(linha('Longarina', descricao, n, n));
  if (t.travX) pecas.push(linha('Travamento em X', 'fundo do módulo', 1, 1));
  for (const [tipo, nome] of PISOS_NIVEL) {
    const n = t.pisos.filter((p) => p === tipo).length;
    if (n) pecas.push(linha(nome, tipo === 'osb' ? `${t.largura} × ${profundidade} mm` : `${profundidade} mm`, n, n));
  }
  if (t.tela) pecas.push(linha(t.tela === 'nylon' ? 'Tela de nylon' : 'Tela metálica', `${t.largura} × ${t.altura} mm (fundo)`, 1, 1));
  // aço de um módulo de continuação: um quadro (duas colunas) e as longarinas
  const pc = perfilColuna(cfg.coluna.perfilId);
  const kgColunas = 2 * pesoColunaM(pc, cfg.coluna.espessura) * (t.altura / 1000);
  const kgLongarinas = t.planos.reduce((s, p) => s + 2 * pesoLongarinaM(perfilLongarina(p.longarinaId), p.espessura) * (t.largura / 1000), 0);
  return { pecas, pesoContinuacaoKg: Math.round(kgColunas + kgLongarinas) };
}

/**
 * Lista de peças por tipo de módulo, em CSV (separador ";", abre no Excel): para a fábrica separar e
 * para o montador conferir. Uma linha por peça de cada tipo, com inicial, continuação e total.
 */
export function pecasPorTipoCsv(cfg: RackConfig): string {
  const linhas = ['Tipo;Descrição;Módulos;Iniciais;Continuação;Peça;Especificação;Por módulo inicial;Por módulo de continuação;Total'];
  const campo = (v: string | number) => {
    const t = String(v);
    return /[;"\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  for (const t of tiposDeModulo(cfg).tipos)
    for (const p of pecasDoTipo(cfg, t).pecas)
      linhas.push([t.codigo, resumoTipo(t), t.quantidade, t.iniciais, t.continuacoes, p.item, p.descricao, p.inicial, p.continuacao, p.total].map(campo).join(';'));
  return '﻿' + linhas.join('\r\n') + '\r\n';
}

/** Cores para distinguir os tipos (3D com "Tipos" ligado, legenda e planta). */
export const CORES_TIPO = ['#f26a1b', '#2f6fd6', '#16a34a', '#a855f7', '#e11d48', '#0891b2', '#ca8a04', '#db2777', '#65a30d', '#7c3aed', '#0d9488', '#ea580c'];
export const corDoTipo = (indice: number): string => CORES_TIPO[indice % CORES_TIPO.length];
