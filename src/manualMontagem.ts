// Manual de montagem para o montador: segurança, conferência das peças, ferramentas, marcação no piso,
// sequência de montagem passo a passo, os tipos de módulo (A01, B02…) com as cotas dos níveis,
// tolerâncias e a inspeção final com assinatura. Sai pela impressão do navegador ("Salvar como PDF"),
// do mesmo jeito que o relatório.

import { acessorios, geometria, paineisTravamento, quantitativos } from './calculo.ts';
import { codigoColuna, codigoLongarina } from './catalogo.ts';
import type { RackConfig } from './modelo.ts';
import { HORAS_POR_DIA, cronogramaMontagem, pecasPorEtapa, prazoMontagem } from './bimProdutos.ts';
import { h } from './painel.ts';
import { pares, tabela } from './relatorio.ts';
import { pecasDoTipo, resumoTipo, tiposDeModulo } from './tiposModulo.ts';
import { desenhoTipoAutonomo, svgAutonomo } from './vistas2d.ts';

const mm = (v: number) => `${Math.round(v).toLocaleString('pt-BR')} mm`;

function figura(titulo: string, svg: string): HTMLElement {
  const caixa = h('div', { class: 'rel-desenho' });
  caixa.innerHTML = svg; // SVG gerado pelo próprio configurador
  return h('figure', { class: 'rel-figura' }, h('figcaption', {}, titulo), caixa);
}

const caixinha = () => h('span', { class: 'man-check', 'aria-hidden': 'true' });

function passos(lista: (string | [string, string])[]): HTMLElement {
  return h(
    'ol',
    { class: 'man-passos' },
    ...lista.map((p) => (typeof p === 'string' ? h('li', {}, p) : h('li', {}, h('b', {}, p[0]), ' ', p[1]))),
  );
}

function checklist(itens: string[]): HTMLElement {
  return h('ul', { class: 'man-checklist' }, ...itens.map((t) => h('li', {}, caixinha(), t)));
}

/** Imagem 3D de uma etapa da montagem (gerada pela cena 3D) */
export interface EtapaImagem {
  titulo: string;
  texto: string;
  imagem: string;
}

/** Figuras da montagem em 3D, uma por etapa, duas por linha na impressão */
export function figurasMontagem(etapas: EtapaImagem[]): HTMLElement[] {
  if (!etapas.length) return [];
  return [
    h('h3', { class: 'mt-etapas-titulo' }, 'Montagem em 3D, etapa por etapa'),
    h('p', { class: 'rel-fraco' }, 'Como a estrutura fica ao fim de cada etapa, com as peças da etapa em destaque (laranja), vista do canto da frente. A animação completa está no configurador (botão "Montagem" da vista 3D).'),
    h(
      'div',
      { class: 'mt-etapas' },
      ...etapas.map((e, i) => h('figure', { class: 'mt-etapa' }, h('img', { src: e.imagem, alt: `Etapa ${i + 1}: ${e.titulo}` }), h('figcaption', {}, h('b', {}, `Etapa ${i + 1} — ${e.titulo}.`), ` ${e.texto}`))),
    ),
  ];
}

/** Tabela do que separar para cada etapa da montagem (peça, especificação, comprimento, quantidade, peso) */
export function tabelaPecasPorEtapa(cfg: RackConfig): HTMLElement[] {
  const etapas = pecasPorEtapa(cfg);
  if (!etapas.length) return [];
  const linhas: (string | number)[][] = [];
  const hh = (h: number) => `≈ ${h < 10 ? h.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : Math.round(h).toLocaleString('pt-BR')} h`;
  for (const e of etapas)
    e.itens.forEach((i, k) =>
      linhas.push([k === 0 ? `${e.etapa + 1}. ${e.titulo} (${hh(e.horas)} × pessoa)` : '', i.nome, i.perfil || '—', `${i.comprimento.toLocaleString('pt-BR')} mm`, i.quantidade.toLocaleString('pt-BR'), i.pesoKg ? `${Math.round(i.pesoKg).toLocaleString('pt-BR')} kg` : '—']),
    );
  return [
    h('h3', {}, 'Peças por etapa'),
    h('p', { class: 'rel-fraco' }, 'Separe e confira as peças de cada etapa antes de começá-la. Parafusos, travas e chumbadores estão na lista de peças.'),
    tabela(['Etapa', 'Peça', 'Especificação', 'Comprimento', 'Qtd.', 'Peso'], linhas, [3, 4, 5]),
    (() => {
      const p = prazoMontagem(cfg);
      return h('p', {}, h('b', {}, `Prazo de referência: ${p.dias} dia(s) úteis`), ` com equipe de ${p.equipe} montadores, ${HORAS_POR_DIA} h/dia (≈ ${Math.round(p.horas).toLocaleString('pt-BR')} h × pessoa). Valor médio para planejar a obra: ajuste à produtividade da sua equipe, ao acesso, à altura e aos equipamentos.`);
    })(),
    ...cronograma(cfg),
  ];
}

/** Cronograma de referência: uma barra por etapa, em dias úteis */
function cronograma(cfg: RackConfig): HTMLElement[] {
  const c = cronogramaMontagem(cfg);
  if (!c.length) return [];
  const total = Math.max(1, Math.ceil(c[c.length - 1].fim));
  const dia = (d: number) => d.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  return [
    h('h3', {}, 'Cronograma de referência'),
    h(
      'table',
      { class: 'mt-cronograma' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Etapa'), h('th', {}, 'Dias úteis'), h('th', { class: 'mt-crono-barra' }, `Dia 0 a ${total}`))),
      h(
        'tbody',
        {},
        ...c.map((e) =>
          h(
            'tr',
            {},
            h('td', {}, `${e.etapa + 1}. ${e.titulo}`),
            h('td', {}, `${dia(e.inicio)} → ${dia(e.fim)}`),
            h('td', { class: 'mt-crono-barra' }, h('i', { style: `left:${(e.inicio / total) * 100}%;width:${Math.max(0.8, ((e.fim - e.inicio) / total) * 100)}%`, 'aria-hidden': 'true' })),
          ),
        ),
      ),
    ),
  ];
}

/** Espera as imagens do documento carregarem e abre a impressão */
export function imprimirQuandoCarregar(doc: HTMLElement): void {
  const imgs = [...doc.querySelectorAll('img')].filter((i) => !i.complete);
  Promise.all(imgs.map((i) => new Promise((r) => (i.addEventListener('load', r, { once: true }), i.addEventListener('error', r, { once: true }))))).then(() => setTimeout(() => window.print(), 80));
}

export function montarManual(cfg: RackConfig, etapas3d: EtapaImagem[] = []): HTMLElement {
  const g = geometria(cfg);
  const q = quantitativos(cfg);
  const ac = acessorios(cfg);
  const { tipos } = tiposDeModulo(cfg);
  const [a, m, d] = cfg.projeto.data.split('-');
  const H = cfg.dimensoes.altura;
  const duplos = cfg.layout.blocos.some((b) => b.tipo === 'dupla');
  const temTunel = tipos.some((t) => t.tipo === 'tunel');
  const coluna = codigoColuna(cfg.coluna.perfilId, cfg.coluna.espessura);
  const longarinas = [...new Set(tipos.flatMap((t) => t.planos.map((p) => codigoLongarina(p.longarinaId, p.espessura))))];
  const cargaMax = Math.max(0, ...tipos.flatMap((t) => t.planos.map((p) => p.carga)));

  // marcação dos quadros: eixo de cada quadro, acumulado desde o início da fileira
  const marcacao = cfg.layout.blocos.map((b, i) => {
    const f = g.fileiras.find((x) => x.bloco === i)!;
    const eixos = f.quadrosX.map((x) => x + g.colB / 2);
    return [`Bloco ${i + 1}`, b.tipo === 'dupla' ? 'duplo' : 'simples', f.modulos, eixos.length * (b.tipo === 'dupla' ? 2 : 1), eixos.map((x) => Math.round(x).toLocaleString('pt-BR')).join(' · ')];
  });
  const afastamentos = g.blocos.map((b, i) => [`Bloco ${i + 1}`, mm(b.z0), mm(b.prof), i < g.blocos.length - 1 ? mm(b.corredorApos) : '—']);

  return h(
    'div',
    { class: 'rc-relatorio rc-manual' },
    h(
      'header',
      { class: 'rel-topo' },
      h('h1', {}, 'Manual de montagem — porta-paletes'),
      pares([
        ['Projeto', cfg.projeto.nome],
        ['Cliente', cfg.projeto.cliente || '—'],
        ['Data', `${d}/${m}/${a}`],
        ['Revisão', cfg.projeto.revisao || '—'],
      ]),
    ),
    pares([
      ['Altura das colunas', mm(H)],
      ['Profundidade do quadro', mm(cfg.dimensoes.profundidade)],
      ['Coluna', coluna],
      ['Longarinas', longarinas.join(', ')],
      ['Módulos', `${q.modulosTotal} (${tipos.length} tipo(s))`],
      ['Posições-palete', q.posicoesPalete.toLocaleString('pt-BR')],
      ['Blocos / fileiras', `${cfg.layout.blocos.length} / ${q.fileiras}`],
      ['Carga máxima por nível', `${cargaMax.toLocaleString('pt-BR')} kg (par de longarinas)`],
    ]),

    h('h2', {}, '1. Segurança'),
    checklist([
      'Use capacete, botina com biqueira, luvas e óculos. Acima de 2 m, cinto de segurança preso em ponto seguro (NR-35) e plataforma ou PTA (nunca suba na estrutura).',
      'Isole a área de montagem. Ninguém trabalha embaixo de peça sendo içada.',
      'Só monte com o piso liberado: sem trincas, desnível dentro do especificado e espessura que aguente os chumbadores.',
      'Toda longarina leva as duas travas de segurança (pino ou trava) logo depois de encaixada.',
      'Não carregue nenhum módulo antes da inspeção final e da placa de capacidade instalada.',
      'Em caso de dúvida no projeto, pare e consulte o responsável técnico. Não troque peças por outras "parecidas".',
    ]),

    h('h2', {}, '2. Conferência das peças (recebimento)'),
    h('p', {}, 'Confira as quantidades antes de começar. Marque cada item conferido.'),
    tabela(
      ['', 'Item', 'Especificação', 'Qtd.'],
      q.itens.map((it) => ['☐', it.item, it.descricao, `${it.quantidade.toLocaleString('pt-BR')} ${it.unidade}`]),
      [3],
    ),

    h('h2', {}, '3. Ferramentas'),
    checklist([
      'Trena de 30 m, linha de marcação (giz) e esquadro, ou nível a laser com esquadro',
      'Prumo ou nível digital, nível de bolha de 1 m',
      'Furadeira de impacto com broca do chumbador, soprador, chave de torque',
      'Martelo de borracha, jogo de chaves combinadas e catraca',
      'Calços de aço para nivelar as sapatas',
      'Escada ou plataforma (PTA) para os níveis altos',
    ]),

    h('h2', { class: 'rel-quebra' }, '4. Marcação no piso'),
    h('p', {}, 'Marque no piso a linha de face de cada fileira (frente das colunas) e o eixo de cada quadro. Comece por uma parede ou pilar de referência indicado na planta e confira o esquadro com a regra 3-4-5 ou o laser.'),
    figura('Planta baixa (cotas em mm; o código em cada módulo é o tipo, ver item 6)', svgAutonomo('planta', cfg)),
    h('h3', {}, 'Afastamento das fileiras'),
    tabela(['Bloco', 'Início (desde a 1ª fileira)', 'Profundidade do bloco', 'Corredor depois'], afastamentos),
    h('h3', {}, 'Eixos dos quadros (mm, desde a face externa do primeiro quadro)'),
    tabela(['Bloco', 'Tipo', 'Módulos', 'Quadros', 'Eixos'], marcacao, [2, 3]),

    h('h2', { class: 'rel-quebra' }, '5. Sequência de montagem'),
    passos([
      ['Monte os quadros deitados.', `Duas colunas ${coluna} de ${mm(H)} ligadas pelo travamento: horizontais embaixo e em cima e ${paineisTravamento(cfg)} diagonal(is), com os parafusos só encostados. Coloque as sapatas.`],
      ['Levante o primeiro quadro', 'da fileira no eixo marcado e escore provisoriamente. Levante o segundo quadro.'],
      ['Encaixe as longarinas do nível mais baixo e do mais alto', 'do primeiro módulo (módulo inicial) nas cotas da tabela do tipo (item 6), com as travas de segurança. Isso deixa o módulo estável.'],
      ['Esquadre, prume e nivele o módulo inicial', 'com calços sob as sapatas. Aperte os parafusos do travamento.'],
      ['Continue a fileira', 'levantando um quadro por vez e encaixando as longarinas de baixo e de cima de cada módulo de continuação. Confira o alinhamento da fileira com a linha a cada 3 módulos.'],
      ...(duplos ? ([['Blocos duplos:', `monte as duas fileiras costas com costas, com ${cfg.layout.espacador} mm entre elas, e instale os distanciadores (${cfg.estrutura.distanciadoresAltura} por altura de quadro).`]] as [string, string][]) : []),
      ['Fure e chumbe', 'todas as sapatas (soprar o furo antes) e aplique o torque do fabricante do chumbador.'],
      ['Coloque os demais níveis de longarinas', 'de baixo para cima, sempre com as travas. Não pule níveis pela estrutura: use a plataforma.'],
      ...(temTunel ? ([['Módulos túnel:', `sem longarinas abaixo de ${mm(cfg.layout.alturaTunel)} livres. Siga o reforço indicado pelo projeto para as colunas do túnel.`]] as [string, string][]) : []),
      ['Acessórios:', `${[
        ac.protetores.length ? `${ac.protetores.length} protetor(es) de coluna` : '',
        ac.guardRails.length ? `${ac.guardRails.length} guarda-corpo(s) de cabeceira` : '',
        ac.travSuperiores.length ? `${ac.travSuperiores.length} travamento(s) superior(es)` : '',
        ac.telas.length ? `${ac.telas.length} tela(s) de fundo` : '',
        ac.limitadores.length ? 'limitadores de profundidade' : '',
      ]
        .filter(Boolean)
        .join(', ') || 'conforme lista de peças'}.`],
      ['Instale as placas de capacidade', 'em cada rua (carga máxima por nível e por módulo) e as etiquetas de endereço, se houver.'],
      ['Faça a inspeção final', '(item 8) e só então libere para carregar.'],
    ]),
    ...figurasMontagem(etapas3d),
    ...tabelaPecasPorEtapa(cfg),

    h('h2', { class: 'rel-quebra' }, '6. Tipos de módulo'),
    h('p', {}, 'Cada código é uma combinação de vão e níveis. A planta baixa mostra o código de cada módulo. Cotas dos níveis: do piso até o topo da longarina.'),
    ...tipos.map((t) => h('div', { class: 'man-tipo' },
      figura(`${t.codigo} — ${resumoTipo(t)} · ${t.quantidade} un. (${t.iniciais} inicial(is) + ${t.continuacoes} continuação)`, desenhoTipoAutonomo(cfg, t.codigo)),
      t.planos.length
        ? tabela(
            ['Nível', 'Cota do topo da longarina', 'Longarina', 'Carga máx. (par)'],
            t.planos.map((p, i) => [`N${t.numerosNiveis[i]}`, mm(p.altura), codigoLongarina(p.longarinaId, p.espessura), `${p.carga.toLocaleString('pt-BR')} kg`]),
          )
        : h('p', {}, 'Vão livre: sem longarinas.'),
      h('div', { class: 'man-pecas' }, h('b', {}, `Peças do ${t.codigo}`), tabela(['Peça', 'Especificação', 'Inicial', 'Contin.', 'Total'], pecasDoTipo(cfg, t).pecas.map((p) => [p.item, p.descricao, p.inicial, p.continuacao, p.total]), [2, 3, 4])),
    )),

    h('h2', { class: 'rel-quebra' }, '7. Tolerâncias de montagem'),
    tabela(
      ['Item', 'Tolerância'],
      [
        ['Prumo da coluna (frente e lado)', `até ${mm(H / 350)} no topo (altura ÷ 350)`],
        ['Alinhamento da fileira', '± 10 mm ao longo da fileira'],
        ['Nível das longarinas', 'até vão ÷ 500 entre as pontas'],
        ['Largura do corredor', '± 15 mm em relação ao projeto'],
        ['Distância entre eixos de quadros', '± 3 mm'],
      ],
    ),
    h('p', { class: 'rel-legal' }, 'Valores de referência para estruturas convencionais (NBR 15524-2). Prevalecem os do fabricante e do projeto executivo, se mais rigorosos.'),

    h('h2', {}, '8. Inspeção final'),
    checklist([
      'Todas as sapatas chumbadas e com torque conferido',
      'Todas as longarinas com as duas travas de segurança',
      'Prumo, alinhamento e corredores dentro das tolerâncias',
      'Travamentos e parafusos dos quadros apertados',
      ...(duplos ? ['Distanciadores instalados nos blocos duplos'] : []),
      'Protetores de coluna e guarda-corpos instalados',
      'Placas de capacidade instaladas e legíveis',
      'Nenhuma peça amassada, empenada ou com solda trincada',
      'Área limpa, sobras e embalagens retiradas',
    ]),
    h(
      'div',
      { class: 'man-assinaturas' },
      h('div', {}, h('span', {}, 'Montador responsável'), h('i', {}), h('small', {}, 'Nome / assinatura / data')),
      h('div', {}, h('span', {}, 'Responsável técnico / cliente'), h('i', {}), h('small', {}, 'Nome / assinatura / data')),
    ),
  );
}

/** Abre a impressão do navegador com o manual. */
export function imprimirManual(cfg: RackConfig, etapas3d: EtapaImagem[] = []): void {
  document.querySelectorAll('body > .rc-relatorio').forEach((x) => x.remove());
  const doc = montarManual(cfg, etapas3d);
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
