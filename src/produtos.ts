// Resumo comum dos produtos que não são porta-paletes (drive-in, dinâmico, push back, mezanino), para os
// documentos (proposta, DXF, manual técnico): nome, escopo, itens, verificação, desenhos 2D e a sequência de
// montagem. O porta-paletes e o autoportante continuam com os documentos próprios.

import { orcamento, orcamentoDe, quantitativos, verificar, type Aviso, type ItemQuantitativo } from './calculo.ts';
import { codigoColuna, codigoLongarina } from './catalogo.ts';
import { desenhoDriveIn, geometriaDriveIn, quantitativosDriveIn, trilhoDe, verificarDriveIn } from './driveIn.ts';
import { NOME_SISTEMA, desenhoFluxo, fluxoDe, geometriaFluxo, quantitativosFluxo, sistemaDe, verificarFluxo } from './fluxo.ts';
import { desenhoMezanino, geometriaMezanino, pilarDe, pisoDe, quantitativosMezanino, verificarMezanino, vigaDe } from './mezanino.ts';
import { baseadoEmPortaPaletes, type RackConfig } from './modelo.ts';

export type VistaProduto = 'frontal' | 'lateral' | 'planta';

export interface ResumoProduto {
  /** Nome do produto (ex.: "Drive-in") */
  nome: string;
  /** Linhas do escopo do fornecimento */
  escopo: [string, string][];
  itens: ItemQuantitativo[];
  avisos: Aviso[];
  ok: boolean;
  desenho(vista: VistaProduto): string;
  /** Sequência de montagem: [o que fazer, detalhe] */
  montagem: [string, string][];
  /** Inspeção final, além dos itens gerais */
  inspecao: string[];
  /** Regras de uso */
  uso: string[];
}

const mm = (v: number) => `${Math.round(v).toLocaleString('pt-BR')} mm`;
const n = (v: number, c = 0) => v.toLocaleString('pt-BR', { maximumFractionDigits: c });

/** Resumo do produto do projeto, ou null para o porta-paletes / autoportante. */
export function resumoProduto(cfg: RackConfig): ResumoProduto | null {
  if (baseadoEmPortaPaletes(cfg)) return null;
  const coluna = `${codigoColuna(cfg.coluna.perfilId, cfg.coluna.espessura)} · ${cfg.coluna.acoId}`;
  const palete = `${cfg.palete.largura} × ${cfg.palete.profundidade} mm, ${cfg.palete.alturaCarga} mm de altura`;
  if (cfg.produto === 'driveIn') {
    const d = cfg.driveIn;
    const g = geometriaDriveIn(cfg);
    const v = verificarDriveIn(cfg);
    const nome = d.tipo === 'driveIn' ? 'Drive-in' : 'Drive-through';
    return {
      nome,
      escopo: [
        ['Sistema', d.tipo === 'driveIn' ? 'Drive-in (entrada por um lado, LIFO)' : 'Drive-through (entrada pelos dois lados, FIFO)'],
        ['Ruas', `${d.ruas} × ${d.profundidadePaletes} paletes em profundidade`],
        ['Níveis', `${g.niveis.length}${d.usarPiso ? ' + piso' : ''}`],
        ['Posições-palete', n(g.posicoes)],
        ['Carga por palete', `${n(d.cargaPalete)} kg`],
        ['Área ocupada', `${n(g.largura / 1000, 2)} × ${n(g.profundidade / 1000, 2)} m`],
        ['Altura das colunas', mm(d.altura)],
        ['Colunas', coluna],
        ['Trilhos', trilhoDe(d.trilho).nome],
        ['Palete', palete],
      ],
      itens: quantitativosDriveIn(cfg).itens,
      avisos: v.avisos,
      ok: v.ok,
      desenho: (vista) => desenhoDriveIn(vista, cfg),
      montagem: [
        ['Marque no piso', 'os eixos das linhas de colunas e dos quadros, a partir da referência da planta, e confira o esquadro.'],
        ['Monte os quadros', 'de cada linha de colunas ao longo da rua (colunas + travamento), deitados, com os parafusos só encostados.'],
        ['Levante e escore', 'as linhas de colunas da primeira rua; coloque as vigas de topo dessa rua.'],
        ['Fixe os braços', 'em cada coluna, nas alturas dos níveis da tabela, e encaixe os trilhos com as travas.'],
        ...(d.tipo === 'driveIn' && d.contraventamentoFundo ? ([['Contraventamento do fundo', 'instale o X no fundo das ruas indicadas antes de seguir para a próxima.']] as [string, string][]) : []),
        ['Continue rua por rua', 'conferindo prumo, alinhamento e a largura livre de cada rua.'],
        ['Chumbe', 'todas as sapatas com o torque do fabricante e instale as guias de piso dos dois lados de cada rua.'],
        ['Protetores e placas', 'nas entradas das ruas: protetores de coluna e a placa de capacidade por nível.'],
      ],
      inspecao: ['Largura livre de cada rua igual à do projeto em toda a profundidade', 'Trilhos nivelados e travados em todos os braços', 'Guias de piso fixadas'],
      uso: [
        `Até ${n(d.cargaPalete)} kg por palete; o palete precisa apoiar nos dois trilhos.`,
        'Empilhadeira entra na rua devagar e alinhada pelas guias de piso; nunca force a estrutura.',
        d.tipo === 'driveIn' ? 'Carregue do fundo para a frente e de baixo para cima; retire na ordem inversa.' : 'Carregue por um lado e retire pelo outro, sem atravessar a rua carregado.',
      ],
    };
  }
  if (cfg.produto === 'mezanino') {
    const m = cfg.mezanino;
    const g = geometriaMezanino(cfg);
    const v = verificarMezanino(cfg);
    return {
      nome: 'Mezanino',
      escopo: [
        ['Sistema', 'Mezanino metálico'],
        ['Medidas', `${mm(m.comprimento)} × ${mm(m.largura)} — ${n(g.area, 1)} m²`],
        ['Piso acabado', mm(m.altura)],
        ['Sobrecarga de uso', `${n(m.carga)} kg/m²`],
        ['Piso', pisoDe(m.piso).nome],
        ['Pilares', `${g.pilaresX.length * g.pilaresZ.length} — ${pilarDe(m.pilar).nome}`],
        ['Vigas', `principais ${vigaDe(m.vigaPrincipal).nome}; secundárias ${vigaDe(m.vigaSecundaria).nome}`],
        ['Acessos', `${m.escadas} escada(s), ${m.portoesPalete} portão(ões) de palete${m.guardaCorpo ? ', guarda-corpo com rodapé' : ''}`],
      ],
      itens: quantitativosMezanino(cfg).itens,
      avisos: v.avisos,
      ok: v.ok,
      desenho: (vista) => desenhoMezanino(vista, cfg),
      montagem: [
        ['Marque e chumbe', 'as placas de base nos eixos dos pilares da planta (nível do piso conferido).'],
        ['Levante os pilares', 'e escore; confira prumo e a altura do topo.'],
        ['Monte as vigas principais', 'sobre os pilares, com as ligações parafusadas só encostadas.'],
        ['Monte as secundárias', 'entre as principais no espaçamento da planta; esquadre e aperte todas as ligações.'],
        ['Contraventamento', 'conforme o projeto executivo, antes de carregar o piso.'],
        ['Piso', `instale ${pisoDe(m.piso).nome.toLowerCase()} fixando em todas as vigas de apoio.`],
        ['Escadas, guarda-corpo e portões', 'com rodapé em todo o perímetro aberto; teste o portão de palete.'],
        ['Placa de carga', `visível no acesso: ${n(m.carga)} kg/m².`],
      ],
      inspecao: ['Todas as ligações parafusadas e torqueadas', 'Piso fixado sem folgas nem degraus', 'Guarda-corpo, rodapé e portões firmes; escada com corrimão'],
      uso: [`Sobrecarga máxima de ${n(m.carga)} kg/m², distribuída.`, 'Não concentre paletes ou máquinas fora do previsto no projeto.', 'Mantenha os portões de palete fechados quando não estiverem em uso.'],
    };
  }
  // dinâmico / push back
  const f = fluxoDe(cfg);
  const sis = sistemaDe(cfg);
  const g = geometriaFluxo(cfg);
  const v = verificarFluxo(cfg);
  return {
    nome: NOME_SISTEMA[sis],
    escopo: [
      ['Sistema', sis === 'dinamico' ? 'Dinâmico — fluxo por gravidade (FIFO)' : 'Push back — carrinhos (LIFO)'],
      ['Módulos e canais', `${f.modulos} × ${f.canais} = ${f.modulos * f.canais} canais`],
      ['Paletes por canal', String(f.profundidadePaletes)],
      ['Níveis', String(g.niveis.length)],
      ['Posições-palete', n(g.posicoes)],
      ['Carga por palete', `${n(f.cargaPalete)} kg`],
      ['Inclinação', `${f.inclinacao}%`],
      ['Área ocupada', `${n(g.largura / 1000, 2)} × ${n(g.profundidade / 1000, 2)} m`],
      ['Colunas', coluna],
      ['Longarinas', codigoLongarina(f.longarinaId, f.espessura)],
      ['Palete', palete],
    ],
    itens: quantitativosFluxo(cfg).itens,
    avisos: v.avisos,
    ok: v.ok,
    desenho: (vista) => desenhoFluxo(vista, cfg),
    montagem: [
      ['Marque no piso', 'os eixos das linhas de colunas e dos quadros ao longo dos canais.'],
      ['Monte e levante os quadros', 'enfileirados ao longo do canal, com o travamento.'],
      ['Longarinas', `em cada linha de quadros, nas alturas de entrada da tabela, descendo ${f.inclinacao}% até a saída (confira com nível digital).`],
      [sis === 'dinamico' ? 'Pistas de roletes' : 'Trilhos e carrinhos', sis === 'dinamico' ? 'fixe as pistas com os freios e instale o separador na saída e a guia na entrada.' : 'fixe os trilhos, monte os carrinhos na ordem do fabricante e o batente frontal.'],
      ['Chumbe', 'todas as sapatas e instale os protetores de coluna.'],
      ['Teste cada canal', 'com um palete real antes de liberar: ele deve correr sem travar e parar no lugar certo.'],
    ],
    inspecao: [`Inclinação de ${f.inclinacao}% conferida em todos os canais`, sis === 'dinamico' ? 'Freios e separadores funcionando' : 'Carrinhos correndo livres e voltando sozinhos', 'Teste com palete real aprovado em todos os canais'],
    uso: [
      `Até ${n(f.cargaPalete)} kg por palete, em bom estado e com a base indicada pelo fabricante.`,
      sis === 'dinamico' ? 'Carregue só pelo lado alto e retire pelo baixo; não empurre paletes canal acima.' : 'Empurre devagar ao carregar; o palete novo empurra os de trás.',
      'Não suba nos canais nem tente destravar paletes com a empilhadeira.',
    ],
  };
}

/** Números de qualquer produto para comparar projetos: posições, carga, aço, valor e se atende. */
export function numerosProduto(cfg: RackConfig): { nome: string; posicoes: number; cargaTotal: number; pesoAco: number; total: number; ok: boolean; resumo: string } {
  const r = resumoProduto(cfg);
  if (!r) {
    const q = quantitativos(cfg);
    return { nome: cfg.produto === 'autoportante' ? 'Autoportante' : 'Porta-paletes', posicoes: q.posicoesPalete, cargaTotal: q.cargaTotal, pesoAco: q.pesoAco, total: orcamento(cfg).total, ok: verificar(cfg).ok, resumo: `${q.fileiras} fileiras · ${q.modulosTotal} módulos` };
  }
  const q = cfg.produto === 'driveIn' ? quantitativosDriveIn(cfg) : cfg.produto === 'mezanino' ? null : quantitativosFluxo(cfg);
  const qm = cfg.produto === 'mezanino' ? quantitativosMezanino(cfg) : null;
  return {
    nome: r.nome,
    posicoes: q?.posicoes ?? 0,
    cargaTotal: q?.cargaTotal ?? qm!.capacidade,
    pesoAco: q?.pesoAco ?? qm!.pesoAco,
    total: orcamentoDe(cfg, r.itens).total,
    ok: r.ok,
    resumo: r.escopo[1] ? `${r.escopo[1][0]}: ${r.escopo[1][1]}` : r.nome,
  };
}

/** Lista de peças de qualquer produto em CSV (separador ";", abre no Excel), com peso e preço quando houver. */
export function listaPecasCsv(cfg: RackConfig): string {
  const itens = resumoProduto(cfg)?.itens ?? quantitativos(cfg).itens;
  const campo = (v: string | number) => {
    const t = typeof v === 'number' ? v.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) : v;
    return /[;"\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const linhas = ['Item;Especificação;Quantidade;Unidade;Peso (kg);Preço unitário (R$);Total (R$)'];
  for (const i of itens) {
    const porKg = i.chave === 'colunaKg' || i.chave === 'longarinaKg';
    const unit = i.chave ? cfg.precos[i.chave] ?? 0 : 0;
    const base = porKg ? (i.pesoKg ?? 0) : i.quantidade;
    linhas.push([i.item, i.descricao, i.quantidade, i.unidade, i.pesoKg ? Math.round(i.pesoKg) : '', unit ? `${unit}${porKg ? '/kg' : ''}` : '', unit ? Math.round(base * unit * 100) / 100 : ''].map(campo).join(';'));
  }
  return '﻿' + linhas.join('\r\n') + '\r\n';
}
