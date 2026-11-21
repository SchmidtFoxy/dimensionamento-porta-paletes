// Conteúdo da proposta comercial, montado a partir do projeto, do orçamento e dos dados da empresa.
// Função pura: devolve uma lista de blocos (títulos, parágrafos, tabelas, imagens) que viram tanto
// o PDF (impressão do navegador) quanto o Word (.docx), com o mesmo texto nos dois.

import { geometria, orcamento, orcamentoDe, quantitativos } from './calculo.ts';
import { resumoProduto } from './produtos.ts';
import { codigoColuna, codigoLongarina } from './catalogo.ts';
import type { Empresa } from './empresa.ts';
import type { RackConfig } from './modelo.ts';
import { prazoMontagem } from './bimProdutos.ts';
import { resumoTipo, tiposDeModulo } from './tiposModulo.ts';

export type ChaveImagem = 'galpao' | 'planta' | 'desenho' | 'implantacao';

export type BlocoProposta =
  | { tipo: 'titulo'; texto: string }
  | { tipo: 'subtitulo'; texto: string }
  | { tipo: 'lista'; itens: string[]; marcar?: boolean }
  | { tipo: 'paragrafo'; texto: string; fraco?: boolean }
  | { tipo: 'pares'; itens: [string, string][] }
  | { tipo: 'tabela'; cabecalho: string[]; linhas: string[][]; numericas: number[]; totais: [string, string][]; larguras?: number[] }
  | { tipo: 'imagem'; chave: ChaveImagem | string; legenda: string }
  | { tipo: 'assinaturas'; pessoas: [string, string][] }
  | { tipo: 'quebra' };

export interface DocumentoProposta {
  titulo: string;
  /** Dados da capa: cliente, A/C, projeto, data, validade */
  capa: [string, string][];
  blocos: BlocoProposta[];
  /** Linha do rodapé (empresa e contatos) */
  rodape: string;
  empresa: Empresa;
}

export const brl = (v: number): string => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const n = (v: number, casas = 0): string => v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
const mm = (v: number): string => `${n(v)} mm`;
const dataBr = (d: Date): string => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;

export interface TotaisProposta {
  itens: { item: string; quantidade: string; unidade: string; unitario: number; total: number }[];
  extras: { descricao: string; valor: number }[];
  subtotal: number;
  desconto: number;
  total: number;
}

/** Itens do orçamento + extras, desconto e total da proposta. */
export function totaisProposta(cfg: RackConfig): TotaisProposta {
  // produtos novos: todos os itens entram (os sem preço cadastrável saem com traço)
  const r = resumoProduto(cfg);
  const orc = r ? orcamentoDe(cfg, r.itens, true) : orcamento(cfg);
  const itens = orc.linhas.map((l) => ({ item: l.item, quantidade: l.unidade === 'kg' ? n(l.base, 1) : n(l.base), unidade: l.unidade, unitario: l.unitario, total: l.total }));
  const extras = cfg.proposta.extras.filter((x) => x.descricao || x.valor);
  const subtotal = Math.round((orc.total + extras.reduce((s, x) => s + x.valor, 0)) * 100) / 100;
  const desconto = Math.round(subtotal * (cfg.proposta.desconto / 100) * 100) / 100;
  return { itens, extras, subtotal, desconto, total: Math.round((subtotal - desconto) * 100) / 100 };
}

/** Número da proposta: o informado, ou um gerado pela data do projeto e a revisão. */
export function numeroProposta(cfg: RackConfig): string {
  if (cfg.proposta.numero.trim()) return cfg.proposta.numero.trim();
  return `PC-${cfg.projeto.data.replace(/-/g, '')}${cfg.projeto.revisao ? `-R${cfg.projeto.revisao}` : ''}`;
}

export function conteudoProposta(cfg: RackConfig, empresa: Empresa): DocumentoProposta {
  const p = cfg.proposta;
  const g = geometria(cfg);
  const q = quantitativos(cfg);
  const t = totaisProposta(cfg);
  const [a, m, d] = cfg.projeto.data.split('-').map(Number);
  const data = new Date(a, m - 1, d);
  const validade = new Date(a, m - 1, d + p.validadeDias);
  const blocos: BlocoProposta[] = [];

  // apresentação e imagens
  if (p.apresentacao.trim()) blocos.push({ tipo: 'paragrafo', texto: p.apresentacao.trim() });
  if (p.incluirImagens) blocos.push({ tipo: 'imagem', chave: 'galpao', legenda: 'Vista 3D do armazém' });
  const prod = resumoProduto(cfg);
  if (p.incluirImagens && cfg.cenario.galpao && !prod) blocos.push({ tipo: 'imagem', chave: 'implantacao', legenda: 'Implantação no galpão: docas, áreas de recebimento, expedição e picking, e as fileiras da estrutura' });

  // escopo do fornecimento: produtos novos têm o seu
  if (prod) {
    blocos.push({ tipo: 'titulo', texto: 'Escopo do fornecimento' }, { tipo: 'pares', itens: [...prod.escopo, ['Acabamento', cfg.checklist.acabamento === 'pintado' ? 'Pintado' : 'Galvanizado']] });
    if (p.incluirImagens) blocos.push({ tipo: 'imagem', chave: 'desenho', legenda: `Planta baixa — ${prod.nome.toLowerCase()}` });
  }
  // (porta-paletes e autoportante)
  if (!prod) {
    const cargas = [...new Set([...cfg.planos, ...cfg.conjuntos.flatMap((k) => k.planos)].map((x) => x.carga))].sort((x, y) => x - y);
    const longarinas = [...new Set([...cfg.planos, ...cfg.conjuntos.flatMap((k) => k.planos)].map((x) => codigoLongarina(x.longarinaId, x.espessura)))];
    const acessorios = q.itens.filter((i) => i.chave && ['protetor', 'guardRail', 'limitador', 'travSuperior', 'telaM2', 'travX', 'bandejaAramada', 'bandejaMetalica', 'osbM2'].includes(i.chave)).map((i) => `${i.item} (${n(i.quantidade)} ${i.unidade})`);
    blocos.push(
      { tipo: 'titulo', texto: 'Escopo do fornecimento' },
      {
        tipo: 'pares',
        itens: [
          ['Sistema', 'Porta-paletes seletivo'],
          ['Layout', `${cfg.layout.blocos.length} bloco(s), ${q.fileiras} fileira(s), ${q.modulosTotal} módulos`],
          ['Posições-palete', n(q.posicoesPalete)],
          ['Níveis de carga', `${cfg.planos.length} níveis${cfg.palete.usarPiso ? ' + piso' : ''}`],
          ['Carga por nível', cargas.length > 1 ? `de ${n(cargas[0])} a ${n(cargas[cargas.length - 1])} kg (par de longarinas)` : `${n(cargas[0] ?? 0)} kg (par de longarinas)`],
          ['Carga total armazenada', `${n(q.cargaTotal / 1000, 1)} t`],
          ['Altura da estrutura', mm(cfg.dimensoes.altura)],
          ['Profundidade do quadro', mm(cfg.dimensoes.profundidade)],
          ['Vão (comprimento do nível)', mm(cfg.dimensoes.vao)],
          ['Corredores', mm(cfg.layout.corredor)],
          ['Área ocupada', `${n(g.comprimento / 1000, 2)} × ${n(g.larguraTotal / 1000, 2)} m`],
          ['Palete', `${cfg.palete.largura} × ${cfg.palete.profundidade} mm, ${cfg.palete.porNivel} por nível`],
          ['Colunas', codigoColuna(cfg.coluna.perfilId, cfg.coluna.espessura)],
          ['Longarinas', longarinas.join(', ')],
          ['Acabamento', cfg.checklist.acabamento === 'pintado' ? 'Pintado' : 'Galvanizado'],
          ['Acessórios', acessorios.join('; ') || 'Não inclusos'],
        ],
      },
    );
    // composição: cada tipo de módulo (A01, A02…) com a descrição e a quantidade
    const tipos = tiposDeModulo(cfg).tipos;
    if (tipos.length)
      blocos.push(
        { tipo: 'titulo', texto: 'Composição dos módulos' },
        {
          tipo: 'tabela',
          cabecalho: ['Tipo', 'Descrição', 'Quantidade'],
          linhas: tipos.map((x) => [x.codigo, resumoTipo(x), n(x.quantidade)]),
          numericas: [2],
          totais: [['Total de módulos', n(tipos.reduce((s, x) => s + x.quantidade, 0))]],
        },
      );
    if (p.incluirImagens) blocos.push({ tipo: 'imagem', chave: 'desenho', legenda: 'Planta baixa da estrutura (o código em cada módulo é o tipo)' });
  }

  // investimento
  const semPreco = t.total === 0;
  // item sem preço cadastrado mostra traço, não R$ 0,00
  const linhas = t.itens.map((i) => (p.detalharPrecos && !semPreco ? [i.item, i.quantidade, i.unidade, i.unitario ? brl(i.unitario) : '—', i.unitario ? brl(i.total) : '—'] : [i.item, i.quantidade, i.unidade]));
  for (const x of t.extras) linhas.push(p.detalharPrecos && !semPreco ? [x.descricao, '1', 'vb', brl(x.valor), brl(x.valor)] : [x.descricao, '1', 'vb']);
  const totais: [string, string][] = semPreco
    ? [['Total', 'a definir']]
    : [...(t.desconto ? ([['Subtotal', brl(t.subtotal)], [`Desconto (${n(p.desconto, p.desconto % 1 ? 1 : 0)}%)`, `− ${brl(t.desconto)}`]] as [string, string][]) : []), ['Total', brl(t.total)]];
  blocos.push(
    { tipo: 'quebra' },
    { tipo: 'titulo', texto: 'Investimento' },
    {
      tipo: 'tabela',
      cabecalho: p.detalharPrecos && !semPreco ? ['Item', 'Quantidade', 'Unid.', 'Unitário', 'Total'] : ['Item', 'Quantidade', 'Unid.'],
      linhas,
      numericas: p.detalharPrecos && !semPreco ? [1, 3, 4] : [1],
      totais,
    },
  );

  // condições comerciais
  const montagem = { inclusa: 'Inclusa no valor', naoInclusa: 'Não inclusa (por conta do cliente)', aParte: 'Cobrada à parte (ver investimento)' }[p.montagem];
  const frete = { incluso: 'Incluso (CIF)', fob: 'Por conta do cliente (FOB)', aParte: 'Cobrado à parte (ver investimento)' }[p.frete];
  blocos.push(
    { tipo: 'titulo', texto: 'Condições comerciais' },
    {
      tipo: 'pares',
      itens: [
        ['Pagamento', p.pagamento],
        ['Prazo de entrega', p.prazoEntrega],
        ['Montagem', montagem],
        ...(p.montagem !== 'naoInclusa' ? ([['Prazo de montagem', (() => { const pz = prazoMontagem(cfg); return `cerca de ${pz.dias} dia(s) útil(eis) no local, com equipe de ${pz.equipe} montadores (estimativa)`; })()]] as [string, string][]) : []),
        ['Frete', frete],
        ['Impostos', p.impostos],
        ['Garantia', p.garantia],
        ['Validade da proposta', `${p.validadeDias} dias (até ${dataBr(validade)})`],
      ].filter(([, v]) => v) as [string, string][],
    },
  );

  if (p.incluirImagens) blocos.push({ tipo: 'imagem', chave: 'planta', legenda: 'Vista de cima do armazém' });

  // observações, aviso técnico e aceite
  blocos.push({ tipo: 'titulo', texto: 'Observações' });
  if (p.observacoes.trim()) for (const par of p.observacoes.trim().split(/\n{2,}/)) blocos.push({ tipo: 'paragrafo', texto: par.trim() });
  blocos.push({
    tipo: 'paragrafo',
    fraco: true,
    texto:
      'O dimensionamento apresentado é preliminar e será confirmado no projeto executivo, conforme ABNT NBR 15524, após a validação do layout, das cargas e das condições do piso. Imagens meramente ilustrativas.',
  });
  blocos.push(
    { tipo: 'titulo', texto: 'Aceite' },
    { tipo: 'paragrafo', texto: 'De acordo com as condições desta proposta.' },
    {
      tipo: 'assinaturas',
      pessoas: [
        [empresa.responsavel || empresa.nome || 'Fornecedor', [empresa.cargo, empresa.nome].filter(Boolean).join(' · ') || 'Fornecedor'],
        [p.aosCuidados || cfg.projeto.cliente || 'Cliente', cfg.projeto.cliente || 'Cliente'],
      ],
    },
  );

  const capa: [string, string][] = [
    ['Cliente', cfg.projeto.cliente || '—'],
    ...(p.aosCuidados ? ([['A/C', p.aosCuidados]] as [string, string][]) : []),
    ['Projeto', cfg.projeto.nome],
    ['Data', dataBr(data)],
    ['Validade', dataBr(validade)],
  ];
  const rodape = [empresa.nome, empresa.cnpj && `CNPJ ${empresa.cnpj}`, empresa.endereco, empresa.telefone, empresa.email, empresa.site].filter(Boolean).join(' · ');
  return { titulo: `Proposta comercial nº ${numeroProposta(cfg)}`, capa, blocos, rodape, empresa };
}
