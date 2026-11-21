// Relatório para impressão / "Salvar como PDF": monta uma página clara com os dados do projeto,
// a verificação, os quantitativos e as vistas, e chama a impressão do navegador.
// O relatório é um elemento temporário no <body>; as regras @media print do estilo.css escondem
// o restante da página enquanto ele existe.

import { geometria, orcamento, quantitativos, verificar } from './calculo.ts';
import { LOGO_PNG_BASE64, RODAPE_EMPRESA } from './modelos/identidade.ts';
import { aco, codigoColuna, codigoLongarina, origemCatalogo } from './catalogo.ts';
import type { RackConfig } from './modelo.ts';
import { h } from './painel.ts';
import { desenhoTipoAutonomo, svgAutonomo, type Vista2D } from './vistas2d.ts';
import { resumoTipo, tiposDeModulo } from './tiposModulo.ts';

const mm = (v: number) => `${v.toLocaleString('pt-BR')} mm`;
const pct = (v: number) => `${(v * 100).toFixed(0)}%`;
const simNao = (v: boolean) => (v ? 'Sim' : 'Não');
const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export function tabela(cabecalho: string[], linhas: (string | number)[][], numericas: number[] = []): HTMLElement {
  return h(
    'table',
    {},
    h('thead', {}, h('tr', {}, ...cabecalho.map((c, i) => h('th', { class: numericas.includes(i) ? 'num' : '' }, c)))),
    h('tbody', {}, ...linhas.map((l) => h('tr', {}, ...l.map((c, i) => h('td', { class: numericas.includes(i) ? 'num' : '' }, String(c)))))),
  );
}

export function pares(itens: [string, string][]): HTMLElement {
  return h('dl', { class: 'rel-pares' }, ...itens.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]));
}

function figura(titulo: string, vista: Vista2D, cfg: RackConfig, bloco = 0): HTMLElement {
  const caixa = h('div', { class: 'rel-desenho' });
  caixa.innerHTML = svgAutonomo(vista, cfg, bloco); // SVG gerado pelo próprio configurador
  return h('figure', { class: 'rel-figura' }, h('figcaption', {}, titulo), caixa);
}

export function montarRelatorio(cfg: RackConfig, imagem3d: string | null): HTMLElement {
  const g = geometria(cfg);
  const q = quantitativos(cfg);
  const v = verificar(cfg);
  const [a, m, d] = cfg.projeto.data.split('-');
  const pal = cfg.palete;
  const ck = cfg.checklist;
  const e = cfg.estrutura;
  const orc = orcamento(cfg);
  const { tipos } = tiposDeModulo(cfg);

  // frontais: o primeiro bloco e os que têm módulo túnel/especial (até 4 desenhos)
  const frontais = [...new Set([0, ...cfg.layout.blocos.map((b, i) => (b.especiais.length ? i : -1)).filter((i) => i >= 0)])].slice(0, 4);

  return h(
    'div',
    { class: 'rc-relatorio' },
    h(
      'header',
      { class: 'rel-topo' },
      LOGO_PNG_BASE64 ? h('img', { class: 'rel-logo', src: `data:image/png;base64,${LOGO_PNG_BASE64}`, alt: '' }) : null,
      h('h1', {}, 'Porta-paletes — relatório de pré-dimensionamento'),
      pares([
        ['Projeto', cfg.projeto.nome],
        ['Cliente', cfg.projeto.cliente || '—'],
        ['Data', `${d}/${m}/${a}`],
        ['Revisão', cfg.projeto.revisao || '—'],
      ]),
    ),
    h('p', { class: `rel-veredito ${v.ok ? 'ok' : 'erro'}` }, v.ok ? 'Pré-dimensionamento atendido' : 'Há itens reprovados no pré-dimensionamento'),
    imagem3d ? h('img', { class: 'rel-3d', src: imagem3d, alt: 'Vista 3D da estrutura' }) : null,

    h('h2', {}, 'Resumo'),
    pares([
      ['Blocos / fileiras', `${cfg.layout.blocos.length} / ${q.fileiras}`],
      ['Módulos', `${q.modulosTotal}${q.tuneis || q.especiais ? ` (túnel: ${q.tuneis}, especial: ${q.especiais})` : ''}`],
      ['Posições-palete', String(q.posicoesPalete)],
      ['Carga total armazenada', `${(q.cargaTotal / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} t`],
      ['Área ocupada', `${mm(g.comprimento)} × ${mm(g.larguraTotal)}`],
      ['Aço estimado (colunas + longarinas)', `${q.pesoAco.toLocaleString('pt-BR')} kg`],
    ]),

    h('h2', {}, 'Dados da estrutura'),
    pares([
      ['Altura do montante', mm(cfg.dimensoes.altura)],
      ['Profundidade', mm(cfg.dimensoes.profundidade)],
      ['Comprimento do plano (vão)', mm(cfg.dimensoes.vao)],
      ['Coluna', `${codigoColuna(cfg.coluna.perfilId, cfg.coluna.espessura)} · ${aco(cfg.coluna.acoId).nome}`],
      ['Sapata / travessa', `${e.sapata} / ${e.travessa}`],
      ['Distanciadores na altura', String(e.distanciadoresAltura)],
      ['Travamentos na altura', `${e.distanciadoresAltura < 5 ? e.travamentoNdaMenor5 : e.travamentoNdaMaior5}`],
      ['Trav. superior / limitador de fundo', `${simNao(e.travSuperior)} / ${simNao(e.limitadorFundo)}`],
      ['Corredor / espaçador', `${mm(cfg.layout.corredor)} / ${mm(cfg.layout.espacador)}`],
      ['Pé-direito disponível', mm(ck.peDireito)],
      ['Palete (L × P × A com carga)', `${pal.largura} × ${pal.profundidade} × ${pal.alturaCarga} mm`],
      ['Paletes por nível / uso do piso', `${pal.porNivel} / ${simNao(pal.usarPiso)}`],
      ['Acabamento', ck.acabamento === 'pintado' ? 'Pintado' : 'Galvanizado'],
    ]),

    h('h2', {}, 'Blocos'),
    tabela(
      ['Bloco', 'Tipo', 'Módulos', 'Comprimento', 'Módulos fora do padrão'],
      cfg.layout.blocos.map((b, i) => [
        i + 1,
        b.tipo === 'dupla' ? 'Duplo' : 'Simples',
        b.modulos,
        mm(g.blocos[i].comprimento),
        b.especiais.map((x) => `M${x.indice + 1} ${x.tipo === 'tunel' ? 'túnel' : `especial ${x.vao} mm${x.semCarga ? ' (livre)' : ''}`}${x.obs ? ` — ${x.obs}` : ''}`).join('; ') || '—',
      ]),
      [2, 3],
    ),

    h('h2', {}, 'Planos de carga'),
    tabela(
      ['Nível', 'Cota (mm)', 'Passo (mm)', 'Carga (kg)', 'Longarina', 'Picking', 'Aproveitamento'],
      cfg.planos.map((p, i) => [i + 1, p.altura, p.altura - (i ? cfg.planos[i - 1].altura : 0), p.carga, codigoLongarina(p.longarinaId, p.espessura), simNao(p.picking), pct(v.planos[i].aproveitamento)]),
      [1, 2, 3, 6],
    ),
    ...v.conjuntos.flatMap((k) => {
      const planos = cfg.conjuntos.find((c) => c.id === k.id)!.planos;
      return [
        h('h3', {}, `Níveis — ${k.nome}`),
        tabela(
          ['Nível', 'Cota (mm)', 'Passo (mm)', 'Carga (kg)', 'Longarina', 'Picking', 'Aproveitamento'],
          planos.map((p, i) => [i + 1, p.altura, p.altura - (i ? planos[i - 1].altura : 0), p.carga, codigoLongarina(p.longarinaId, p.espessura), simNao(p.picking), pct(k.planos[i].aproveitamento)]),
          [1, 2, 3, 6],
        ),
      ];
    }),
    h('p', {}, `Coluna: ${Math.round(v.coluna.cargaKg).toLocaleString('pt-BR')} kg de ${v.coluna.capacidadeKg.toLocaleString('pt-BR')} kg por coluna — aproveitamento ${pct(v.coluna.aproveitamento)}.`),
    v.avisos.length ? h('ul', { class: 'rel-avisos' }, ...v.avisos.map((x) => h('li', {}, `${x.nivel === 'erro' ? 'REPROVADO' : 'Atenção'}: ${x.texto}`))) : null,

    h('h2', {}, 'Quantitativos'),
    tabela(
      ['Item', 'Especificação', 'Qtd.'],
      q.itens.map((it) => [it.item, it.descricao, it.quantidade]),
      [2],
    ),

    ...(orc.total > 0
      ? [
          h('h2', {}, 'Orçamento estimado'),
          tabela(
            ['Item', 'Base', 'Unitário', 'Total'],
            orc.linhas.filter((l) => l.total > 0).map((l) => [l.item, `${l.base.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ${l.unidade}`, brl(l.unitario), brl(l.total)]),
            [1, 2, 3],
          ),
          h('p', { class: 'rel-total' }, `Total estimado: ${brl(orc.total)}`),
        ]
      : []),

    h('h2', { class: 'rel-quebra' }, 'Desenhos (cotas em mm)'),
    figura('Planta baixa', 'planta', cfg),
    figura('Vista lateral', 'lateral', cfg),
    ...frontais.map((i) => figura(`Vista frontal — bloco ${i + 1}`, 'frontal', cfg, i)),

    h('h2', { class: 'rel-quebra' }, 'Tipos de módulo'),
    tabela(
      ['Código', 'Descrição', 'Qtd.', 'Iniciais', 'Continuação', 'Posições/módulo'],
      tipos.map((t) => [t.codigo, resumoTipo(t), t.quantidade, t.iniciais, t.continuacoes, t.posicoesPorModulo]),
      [2, 3, 4, 5],
    ),
    ...tipos.map((t) => {
      const c = h('div', { class: 'rel-desenho' });
      c.innerHTML = desenhoTipoAutonomo(cfg, t.codigo); // SVG gerado pelo próprio configurador
      return h('figure', { class: 'rel-figura' }, h('figcaption', {}, `${t.codigo} — frontal e lateral`), c);
    }),

    h(
      'p',
      { class: 'rel-legal' },
      `Pré-dimensionamento simplificado. Catálogo de perfis: ${origemCatalogo()}. Não substitui o cálculo conforme NBR 15524 / NBR 14762 nem a validação de um engenheiro responsável.`,
    ),
    RODAPE_EMPRESA.length ? h('footer', { class: 'rel-rodape' }, ...RODAPE_EMPRESA.map((linha) => h('div', {}, linha))) : null,
  );
}

/** Abre a impressão do navegador com o relatório (lá o usuário escolhe a impressora ou "Salvar como PDF"). */
export function imprimirRelatorio(cfg: RackConfig, imagem3d: string | null): void {
  document.querySelectorAll('body > .rc-relatorio').forEach((x) => x.remove());
  const rel = montarRelatorio(cfg, imagem3d);
  document.body.append(rel);
  document.body.classList.add('rc-imprimindo');
  const limpar = () => {
    document.body.classList.remove('rc-imprimindo');
    rel.remove();
    window.removeEventListener('afterprint', limpar);
  };
  window.addEventListener('afterprint', limpar);
  // dá um quadro para a imagem 3D e os SVGs entrarem no layout antes de abrir a impressão
  const img = rel.querySelector('img');
  const abrir = () => setTimeout(() => window.print(), 50);
  if (img && !img.complete) img.addEventListener('load', abrir, { once: true });
  else abrir();
}
