// Manual técnico: um documento só para entregar ao cliente e à obra, juntando o detalhamento (dados,
// verificação e desenhos), a especificação de cada peça (do catálogo, com peso e capacidade), os tipos de
// módulo, os quantitativos, o manual de montagem e a inspeção e manutenção. Sai pela impressão do
// navegador ("Salvar como PDF"), como o relatório. Reaproveita o relatório e o manual de montagem.

import { acessorios, capacidadeLongarina, pesoColunaM, pesoLongarinaM, quantitativos, todosPlanos, verificar } from './calculo.ts';
import { aco, codigoColuna, codigoLongarina, origemCatalogo, perfilColuna, perfilLongarina } from './catalogo.ts';
import type { Empresa } from './empresa.ts';
import { type EtapaImagem, figurasMontagem, imprimirQuandoCarregar, montarManual, tabelaPecasPorEtapa } from './manualMontagem.ts';
import { resumoProduto, type ResumoProduto } from './produtos.ts';
import { montarRelatorioDriveIn, montarRelatorioFluxo, montarRelatorioMezanino } from './relatorioDriveIn.ts';
import { PISOS_NIVEL, type RackConfig } from './modelo.ts';
import { h } from './painel.ts';
import { montarRelatorio, pares, tabela } from './relatorio.ts';
import { pecasDoTipo, resumoTipo, tiposDeModulo } from './tiposModulo.ts';

const n = (v: number, casas = 0) => v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
const mm = (v: number) => `${n(v)} mm`;

/** Filhos de um documento já montado, sem o cabeçalho (e sem o primeiro bloco de dados, se pedido). */
function corpoDe(doc: HTMLElement, pularDados = false): Element[] {
  const filhos = [...doc.children].filter((e) => !e.classList.contains('rel-topo') && e.tagName !== 'FOOTER');
  if (pularDados && filhos[0]?.classList.contains('rel-pares')) filhos.shift();
  return filhos;
}

/** Especificação das peças: o que é cada componente, com medidas, material, peso e capacidade. */
function especificacao(cfg: RackConfig): HTMLElement[] {
  const pc = perfilColuna(cfg.coluna.perfilId);
  const acoCol = aco(cfg.coluna.acoId);
  const acoLong = aco(cfg.longarinaAcoId);
  const q = quantitativos(cfg);
  const ac = acessorios(cfg);
  const longarinas = new Map<string, { id: string; t: number; comprimentos: Set<number>; cargaMax: number }>();
  for (const t of tiposDeModulo(cfg).tipos)
    for (const p of t.planos) {
      const k = codigoLongarina(p.longarinaId, p.espessura);
      const e = longarinas.get(k) ?? { id: p.longarinaId, t: p.espessura, comprimentos: new Set<number>(), cargaMax: 0 };
      e.comprimentos.add(t.largura);
      e.cargaMax = Math.max(e.cargaMax, p.carga);
      longarinas.set(k, e);
    }
  for (const p of todosPlanos(cfg)) {
    const k = codigoLongarina(p.longarinaId, p.espessura);
    if (!longarinas.has(k)) longarinas.set(k, { id: p.longarinaId, t: p.espessura, comprimentos: new Set([cfg.dimensoes.vao]), cargaMax: p.carga });
  }
  const pisos = PISOS_NIVEL.filter(([k]) => ac.pisos.some((p) => p.tipo === k));
  const qtd = (item: string) => q.itens.filter((i) => i.item === item).reduce((s, i) => s + i.quantidade, 0);

  return [
    h('h2', { class: 'rel-quebra' }, 'Especificação das peças'),
    h('p', {}, `Catálogo de perfis: ${origemCatalogo()}. Pesos aproximados pela seção; capacidades do pré-dimensionamento.`),
    h('h3', {}, 'Coluna (montante)'),
    pares([
      ['Perfil', `${pc.nome} — ${codigoColuna(cfg.coluna.perfilId, cfg.coluna.espessura)}`],
      ['Seção', `${pc.b} × ${pc.d} mm (frente × aba), chapa ${n(cfg.coluna.espessura, 2)} mm`],
      ['Aço', acoCol.nome],
      ['Peso', `${n(pesoColunaM(pc, cfg.coluna.espessura), 2)} kg/m`],
      ['Altura padrão', mm(cfg.dimensoes.altura)],
      ['Quantidade', `${n(qtd('Coluna'))} un.`],
    ]),
    h('h3', {}, 'Quadro (lateral)'),
    pares([
      ['Composição', `2 colunas + ${cfg.estrutura.travessa} (2 travessas horizontais + diagonais a cada ${mm(cfg.coluna.passoTravamento)})`],
      ['Profundidade', mm(cfg.dimensoes.profundidade)],
      ['Sapata', `${cfg.estrutura.sapata}, com 2 chumbadores por coluna`],
      ['Quantidade', `${n(qtd('Quadro (lateral)'))} quadros`],
    ]),
    h('h3', {}, 'Longarinas'),
    tabela(
      ['Código', 'Seção', 'Aço', 'Peso (kg/m)', 'Comprimentos (mm)', 'Capacidade (par)', 'Maior carga no projeto'],
      [...longarinas].map(([k, e]) => {
        const pl = perfilLongarina(e.id);
        return [k, `${pl.h} × ${pl.b} mm, chapa ${n(e.t, 2)}`, `${acoLong.nome}`, n(pesoLongarinaM(pl, e.t), 2), [...e.comprimentos].sort((a, b) => a - b).map((x) => n(x)).join(', '), `${n(capacidadeLongarina(cfg, pl, e.t))} kg`, `${n(e.cargaMax)} kg`];
      }),
      [3, 5, 6],
    ),
    h('p', {}, 'Cada longarina leva duas travas de segurança (uma em cada ponta). Capacidade do par para o maior vão do projeto, carga distribuída.'),
    h('h3', {}, 'Acessórios'),
    tabela(
      ['Item', 'Especificação', 'Quantidade'],
      [
        ...(cfg.layout.blocos.some((b) => b.tipo === 'dupla') ? [['Distanciador', `${mm(cfg.layout.espacador)} entre fileiras costas com costas, ${cfg.estrutura.distanciadoresAltura} por quadro`, `${n(qtd('Distanciador'))} un.`]] : []),
        ...(ac.protetores.length ? [['Protetor de coluna', 'Aço, 400 mm de altura, nas colunas voltadas ao corredor', `${n(ac.protetores.length)} un.`]] : []),
        ...(ac.guardRails.length ? [['Guarda-corpo de cabeceira', 'Nas pontas dos blocos, 400 mm de altura', `${n(ac.guardRails.length)} un.`]] : []),
        ...(ac.travSuperiores.length ? [['Travamento superior', `Sobre os corredores, ligando quadros alinhados (a partir de ${mm(cfg.estrutura.travSuperiorAlturaMin)}, um a cada ${cfg.estrutura.travSuperiorACada} quadros)`, `${n(ac.travSuperiores.length)} un.`]] : []),
        ...(ac.travX.length ? [['Travamento em X', 'Par de diagonais no fundo do módulo', `${n(ac.travX.length)} un.`]] : []),
        ...(ac.limitadores.length ? [['Limitador de fundo', 'Um por vão e nível', `${n(ac.limitadores.length)} un.`]] : []),
        ...pisos.map(([k, nome]) => [nome, k === 'osb' ? 'Chapa de OSB 18 mm sobre as longarinas' : `Profundidade ${mm(cfg.dimensoes.profundidade)}, uma por nível de módulo`, k === 'osb' ? `${n(qtd('Chapa de OSB'), 1)} m²` : `${n(qtd(nome))} un.`]),
        ...(ac.telasModulo.nylon ? [['Tela de fundo', 'Nylon, nos módulos indicados', `${n(ac.telasModulo.nylon, 1)} m²`]] : []),
        ...(ac.telasModulo.metalica ? [['Tela de fundo', 'Metálica, nos módulos indicados', `${n(ac.telasModulo.metalica, 1)} m²`]] : []),
        ['Placa de capacidade', 'Uma por rua, com a carga máxima por nível e por módulo', `${n(cfg.layout.blocos.length + 1)} un. (aprox.)`],
      ],
      [2],
    ),
    h('h3', {}, 'Acabamento'),
    h('p', {}, cfg.checklist.acabamento === 'pintado' ? 'Pintura eletrostática a pó nas cores do projeto.' : 'Galvanizado.'),
  ];
}

/** Peças de cada tipo de módulo (lista de montagem e produção). */
function pecasPorTipo(cfg: RackConfig): HTMLElement[] {
  const tipos = tiposDeModulo(cfg).tipos;
  return [
    h('h2', { class: 'rel-quebra' }, 'Peças por tipo de módulo'),
    h('p', {}, 'Módulo inicial: o primeiro da fileira (dois quadros). Módulo de continuação: aproveita o quadro do vizinho.'),
    ...tipos.flatMap((t) => [
      h('h3', {}, `${t.codigo} — ${resumoTipo(t)} · ${n(t.quantidade)} un.`),
      tabela(['Peça', 'Especificação', 'Inicial', 'Continuação', 'Total'], pecasDoTipo(cfg, t).pecas.map((p) => [p.item, p.descricao, n(p.inicial), n(p.continuacao), n(p.total)]), [2, 3, 4]),
    ]),
  ];
}

/** Uso, inspeção e manutenção (NBR 15524-2). */
function inspecao(cfg: RackConfig, usoProduto?: string[]): HTMLElement[] {
  const cargaMax = Math.max(0, ...todosPlanos(cfg).map((p) => p.carga));
  const lista = (itens: string[]) => h('ul', { class: 'man-checklist' }, ...itens.map((t) => h('li', {}, h('span', { class: 'man-check', 'aria-hidden': 'true' }), t)));
  return [
    h('h2', { class: 'rel-quebra' }, 'Uso, inspeção e manutenção'),
    h('h3', {}, 'Regras de uso'),
    lista(usoProduto ? [...usoProduto, 'Não subir na estrutura nem usá-la como escada; usar plataforma ou PTA.', 'Manter as placas de capacidade legíveis.'] : [
      `Não exceder a carga das placas: até ${n(cargaMax)} kg por nível (par de longarinas), distribuída sobre o palete.`,
      'Não alterar a altura dos níveis sem consultar o responsável técnico: a capacidade da coluna depende dela.',
      'Não subir na estrutura nem usá-la como escada; usar plataforma ou PTA.',
      'Paletes inteiros, sem quebra, apoiados nas duas longarinas, sem balanço lateral.',
      'Manter os corredores livres e as placas de capacidade legíveis.',
    ]),
    h('h3', {}, 'Inspeções'),
    tabela(
      ['Quando', 'Quem', 'O que ver'],
      [
        ['Diária / a cada turno', 'Operador', 'Batidas de empilhadeira, peças tortas, travas faltando, carga mal posicionada'],
        ['Semanal', 'Responsável pelo armazém', 'Prumo aparente, protetores, chumbadores soltos, placas de capacidade'],
        ['Anual', 'Profissional habilitado', 'Inspeção completa conforme NBR 15524-2, com relatório e ART'],
      ],
    ),
    h('h3', {}, 'Avaliação de danos (referência)'),
    tabela(
      ['Nível', 'Situação', 'Ação'],
      [
        ['Verde', 'Dano dentro dos limites', 'Registrar e acompanhar'],
        ['Amarelo', 'Dano acima do limite, sem risco imediato', 'Descarregar e substituir a peça o quanto antes'],
        ['Vermelho', 'Dano grave (coluna amassada, longarina deformada, solda trincada)', 'Descarregar e isolar a área imediatamente; substituir antes de voltar a usar'],
      ],
    ),
    h('p', { class: 'rel-legal' }, 'Os limites de deformação e o procedimento detalhado são os da NBR 15524-2 e do fabricante. Peças danificadas são trocadas, nunca desempenadas.'),
  ];
}

/** Manual técnico dos produtos novos (drive-in, dinâmico, push back, mezanino). */
function montarManualTecnicoProduto(cfg: RackConfig, r: ResumoProduto, imagem3d: string | null, empresa: Empresa | null, etapas3d: EtapaImagem[]): HTMLElement {
  const [a, m, d] = cfg.projeto.data.split('-');
  const secoes = ['Detalhamento: dados, verificação e desenhos', 'Lista de peças', 'Manual de montagem', 'Uso, inspeção e manutenção'];
  const lista = (itens: string[]) => h('ul', { class: 'man-checklist' }, ...itens.map((t) => h('li', {}, h('span', { class: 'man-check', 'aria-hidden': 'true' }), t)));
  const relatorio = cfg.produto === 'driveIn' ? montarRelatorioDriveIn(cfg, imagem3d) : cfg.produto === 'mezanino' ? montarRelatorioMezanino(cfg, imagem3d) : montarRelatorioFluxo(cfg, imagem3d);
  const doc = h(
    'div',
    { class: 'rc-relatorio rc-manual rc-manual-tecnico' },
    h(
      'section',
      { class: 'mt-capa' },
      empresa?.logo ? h('img', { class: 'mt-logo', src: empresa.logo, alt: '' }) : null,
      h('h1', {}, 'Manual técnico'),
      h('p', { class: 'mt-sub' }, r.nome),
      pares([
        ['Projeto', cfg.projeto.nome],
        ['Cliente', cfg.projeto.cliente || '—'],
        ['Data', `${d}/${m}/${a}`],
        ['Revisão', cfg.projeto.revisao || '—'],
        ['Situação', r.ok ? 'Pré-dimensionamento atendido' : 'Há itens reprovados — ver verificação'],
        ...(empresa?.nome ? ([['Fornecedor', [empresa.nome, empresa.cnpj && `CNPJ ${empresa.cnpj}`].filter(Boolean).join(' · ')]] as [string, string][]) : []),
      ]),
      ...(cfg.revisoes.length ? [h('h2', {}, 'Histórico de revisões'), tabela(['Rev.', 'Data', 'Descrição'], cfg.revisoes.map((x) => [String(x.numero), new Date(x.data).toLocaleDateString('pt-BR'), x.descricao]))] : []),
      h('h2', {}, 'Sumário'),
      h('ol', { class: 'mt-sumario' }, ...secoes.map((x) => h('li', {}, x))),
    ),
    h('h2', { class: 'rel-quebra mt-secao' }, `1. ${secoes[0]}`),
    ...corpoDe(relatorio),
    h('h2', { class: 'rel-quebra mt-secao' }, `2. ${secoes[1]}`),
    tabela(['', 'Peça', 'Especificação', 'Qtd.'], r.itens.map((i) => ['☐', i.item, i.descricao, `${i.quantidade.toLocaleString('pt-BR')} ${i.unidade}`]), [3]),
    h('h2', { class: 'rel-quebra mt-secao' }, `3. ${secoes[2]}`),
    h('h2', {}, 'Segurança'),
    lista([
      'Capacete, botina com biqueira, luvas e óculos; acima de 2 m, cinto preso em ponto seguro (NR-35) e plataforma ou PTA.',
      'Isole a área de montagem; ninguém embaixo de peça sendo içada.',
      'Piso liberado: sem trincas, nivelado e com espessura para os chumbadores.',
      'Não carregue nada antes da inspeção final e da placa de capacidade instalada.',
    ]),
    h('h2', {}, 'Ferramentas'),
    lista(['Trena, linha de marcação e esquadro (ou laser)', 'Nível digital e prumo', 'Furadeira de impacto, soprador e chave de torque', 'Chaves combinadas, catraca e martelo de borracha', 'Plataforma ou PTA para as partes altas']),
    h('h2', {}, 'Sequência de montagem'),
    h('ol', { class: 'man-passos' }, ...r.montagem.map(([t, x]) => h('li', {}, h('b', {}, t), ' ', x))),
    ...figurasMontagem(etapas3d),
    ...tabelaPecasPorEtapa(cfg),
    h('h2', {}, 'Inspeção final'),
    lista(['Chumbadores com torque conferido', 'Prumo e alinhamento dentro das tolerâncias', ...r.inspecao, 'Placas de capacidade instaladas', 'Área limpa, sobras retiradas']),
    h(
      'div',
      { class: 'man-assinaturas' },
      h('div', {}, h('span', {}, 'Montador responsável'), h('i', {}), h('small', {}, 'Nome / assinatura / data')),
      h('div', {}, h('span', {}, 'Responsável técnico / cliente'), h('i', {}), h('small', {}, 'Nome / assinatura / data')),
    ),
    ...inspecao(cfg, r.uso),
  );
  // numeração: seções e subseções (1.1…, 3.1…)
  const titulos = [...doc.querySelectorAll('h2')];
  titulos.find((x) => x.textContent === 'Uso, inspeção e manutenção')?.replaceChildren('4. Uso, inspeção e manutenção');
  titulos.find((x) => x.textContent?.startsWith('4. Uso'))?.classList.add('mt-secao');
  let secao = 0;
  let sub = 0;
  for (const t of doc.querySelectorAll('h2')) {
    if (t.classList.contains('mt-secao')) {
      secao = Number(t.textContent?.split('.')[0]) || secao;
      sub = 0;
      continue;
    }
    if (!secao || t.closest('.mt-capa')) continue;
    t.textContent = `${secao}.${++sub} ${(t.textContent ?? '').replace(/^\d+\.\s*/, '')}`;
    t.classList.add('mt-sub2');
  }
  if (empresa?.nome) doc.append(h('footer', { class: 'rel-rodape' }, [empresa.nome, empresa.telefone, empresa.email, empresa.site].filter(Boolean).join(' · ')));
  return doc;
}

export function montarManualTecnico(cfg: RackConfig, imagem3d: string | null, empresa: Empresa | null, etapas3d: EtapaImagem[] = []): HTMLElement {
  const prod = resumoProduto(cfg);
  if (prod) return montarManualTecnicoProduto(cfg, prod, imagem3d, empresa, etapas3d);
  const v = verificar(cfg);
  const q = quantitativos(cfg);
  const [a, m, d] = cfg.projeto.data.split('-');
  const secoes = ['Detalhamento: dados, verificação e desenhos', 'Especificação das peças', 'Peças por tipo de módulo', 'Manual de montagem', 'Uso, inspeção e manutenção'];
  const capa = h(
    'section',
    { class: 'mt-capa' },
    empresa?.logo ? h('img', { class: 'mt-logo', src: empresa.logo, alt: '' }) : null,
    h('h1', {}, 'Manual técnico'),
    h('p', { class: 'mt-sub' }, 'Estrutura porta-paletes seletiva'),
    pares([
      ['Projeto', cfg.projeto.nome],
      ['Cliente', cfg.projeto.cliente || '—'],
      ['Data', `${d}/${m}/${a}`],
      ['Revisão', cfg.projeto.revisao || '—'],
      ['Módulos', `${n(q.modulosTotal)} (${tiposDeModulo(cfg).tipos.length} tipos)`],
      ['Posições-palete', n(q.posicoesPalete)],
      ['Situação', v.ok ? 'Pré-dimensionamento atendido' : 'Há itens reprovados — ver verificação'],
      ...(empresa?.nome ? ([['Fornecedor', [empresa.nome, empresa.cnpj && `CNPJ ${empresa.cnpj}`].filter(Boolean).join(' · ')]] as [string, string][]) : []),
    ]),
    ...(cfg.revisoes.length
      ? [h('h2', {}, 'Histórico de revisões'), tabela(['Rev.', 'Data', 'Descrição'], cfg.revisoes.map((r) => [String(r.numero), new Date(r.data).toLocaleDateString('pt-BR'), r.descricao]))]
      : []),
    h('h2', {}, 'Sumário'),
    h('ol', { class: 'mt-sumario' }, ...secoes.map((s) => h('li', {}, s))),
  );
  const doc = h('div', { class: 'rc-relatorio rc-manual rc-manual-tecnico' }, capa);
  doc.append(h('h2', { class: 'rel-quebra mt-secao' }, `1. ${secoes[0]}`), ...corpoDe(montarRelatorio(cfg, imagem3d)));
  doc.append(...especificacao(cfg), ...pecasPorTipo(cfg));
  doc.append(h('h2', { class: 'rel-quebra mt-secao' }, `4. ${secoes[3]}`), ...corpoDe(montarManual(cfg, etapas3d), true));
  doc.append(...inspecao(cfg));
  // numera as seções 2, 3 e 5 como no sumário
  const titulos = [...doc.querySelectorAll('h2')];
  const marcar = (texto: string, numero: number) => {
    const t = titulos.find((x) => x.textContent === texto);
    if (t) {
      t.textContent = `${numero}. ${texto}`;
      t.classList.add('mt-secao');
    }
  };
  marcar('Especificação das peças', 2);
  marcar('Peças por tipo de módulo', 3);
  marcar('Uso, inspeção e manutenção', 5);
  // os títulos de dentro de cada seção viram subseções (1.1, 1.2… e 4.1, 4.2…)
  let secao = 0;
  let sub = 0;
  for (const t of titulos) {
    if (t.classList.contains('mt-secao')) {
      secao = Number(t.textContent?.split('.')[0]) || secao;
      sub = 0;
      continue;
    }
    if (!secao || t.textContent === 'Sumário') continue;
    sub++;
    t.textContent = `${secao}.${sub} ${(t.textContent ?? '').replace(/^\d+\.\s*/, '')}`;
    t.classList.add('mt-sub2');
  }
  if (empresa?.nome) doc.append(h('footer', { class: 'rel-rodape' }, [empresa.nome, empresa.telefone, empresa.email, empresa.site].filter(Boolean).join(' · ')));
  return doc;
}

/** Abre a impressão do navegador com o manual técnico. */
export function imprimirManualTecnico(cfg: RackConfig, imagem3d: string | null, empresa: Empresa | null, etapas3d: EtapaImagem[] = []): void {
  document.querySelectorAll('body > .rc-relatorio').forEach((x) => x.remove());
  const doc = montarManualTecnico(cfg, imagem3d, empresa, etapas3d);
  document.body.append(doc);
  document.body.classList.add('rc-imprimindo');
  const limpar = () => {
    document.body.classList.remove('rc-imprimindo');
    doc.remove();
    window.removeEventListener('afterprint', limpar);
  };
  window.addEventListener('afterprint', limpar);
  imprimirQuandoCarregar(doc);
}
