// Modo rápido do assistente: quatro perguntas em linguagem de quem vai usar o armazém, sem termos
// técnicos. No fim, o armazém é montado automaticamente (montagem.ts) e o usuário já pode ver a
// operação, andar pelo galpão ou gerar a proposta. Tudo continua ajustável no modo completo.

import { quantitativos, verificar } from './calculo.ts';
import { aplicarModeloGalpao, cenario } from './cenario.ts';
import { LIMITES, MODELOS_GALPAO, TIPOS_CARGA, novoId, type ModeloGalpao, type RackConfig, type TipoCarga } from './modelo.ts';
import { type ResultadoMontagem, avisoGalpaoPequeno, definirAreaEstrutura, montarArmazem, niveisPeloPeDireito } from './montagem.ts';
import { type Ctx, type Etapa, campoCheck, campoNumero, h, segmentado } from './painel.ts';
import { fileirasNaLargura, plantaParaCena, svgPlantaGalpao } from './plantaGalpao.ts';
import { lerDxf } from './dxf.ts';
import { icone, type NomeIcone } from './icones.ts';

type Arranjo = RackConfig['rapido']['arranjo'];
const ARRANJOS: [Arranjo, string, string][] = [
  ['auto', 'O que couber mais', 'Escolhe o sentido que guarda mais paletes'],
  ['comprimento', 'Fileiras no comprimento', 'Fileiras ao longo do galpão; docas na parede comprida'],
  ['largura', 'Fileiras na largura', 'Fileiras atravessadas; docas na parede curta'],
];

/** SVG (texto) num elemento: a planta usa as cores do tema da página */
const comSvg = (cls: string, svg: string): HTMLElement => {
  const el = h('div', { class: cls });
  el.innerHTML = svg;
  return el;
};

const metros = (mm: number) => (mm / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const secao = (titulo: string, ...filhos: (Node | false | null | undefined)[]) =>
  h('section', { class: 'rc-secao' }, h('h3', {}, titulo), ...filhos.filter((f): f is Node => !!f));

/** Cartão grande e tocável (modo rápido). */
function cartao(o: { titulo: string; texto?: string; imagem?: string; ativo: boolean; aoEscolher: () => void }): HTMLElement {
  return h(
    'button',
    { type: 'button', class: `rc-cartao${o.ativo ? ' ativo' : ''}`, 'aria-pressed': o.ativo ? 'true' : 'false', onclick: o.aoEscolher },
    o.imagem ? h('img', { src: o.imagem, alt: '' }) : null,
    h('b', {}, o.titulo),
    o.texto ? h('span', {}, o.texto) : null,
  );
}

/** Último resultado da montagem, para a etapa final mostrar os avisos */
let ultimaMontagem: ResultadoMontagem | null = null;

/** Monta o armazém com as respostas atuais (chamado ao avançar da etapa de quantidade). */
function montar(ctx: Ctx): void {
  ctx.alterar((c) => (ultimaMontagem = montarArmazem(c)), true);
}

/**
 * Muda uma resposta e remonta a estrutura na hora: o galpão fica com as medidas informadas e a
 * estrutura se ajusta a ele (ligar o picking, por exemplo, tira módulos em vez de aumentar o prédio).
 */
function mudarERemontar(ctx: Ctx, fn: (c: RackConfig) => void, redesenhar = false): void {
  ctx.alterar((c) => {
    fn(c);
    ultimaMontagem = montarArmazem(c);
  }, redesenhar);
}

// ---------------------------------------------------------------- 1. galpão

const rapGalpao: Etapa = {
  id: 'galpao',
  titulo: 'Seu galpão',
  pergunta: 'Como é o galpão onde a estrutura vai ficar?',
  render(ctx) {
    const { cfg } = ctx;
    const modelo = cfg.cenario.modelo;
    const elPlanta = h('div', { class: 'rc-planta-viva' });
    const elResumo = h('p', { class: 'rc-nota' });
    const elArranjos = h('div', { class: 'rc-arranjos' });

    // planta do cliente em DXF: o contorno do desenho vira o comprimento e a largura do galpão
    const notaDxf = h('p', { class: 'rc-dica-txt', hidden: true });
    const arqDxf = h('input', { type: 'file', accept: '.dxf', hidden: true });
    arqDxf.addEventListener('change', async () => {
      const arq = arqDxf.files?.[0];
      arqDxf.value = '';
      if (!arq) return;
      const dxf = lerDxf(await arq.text());
      if (!dxf) {
        notaDxf.hidden = false;
        notaDxf.textContent = 'Não consegui ler esse DXF (só linhas, polilinhas, círculos e arcos são lidos; exploda os blocos no CAD). Para DWG, salve como DXF.';
        return;
      }
      const resp = (prompt('Em que unidade o desenho está? Digite mm, cm ou m:', 'mm') ?? '').trim().toLowerCase();
      const mmPorUnidade = resp === 'm' ? 1000 : resp === 'cm' ? 10 : resp === 'mm' ? 1 : 0;
      if (!mmPorUnidade) return;
      const a = ((dxf.w - 2 * dxf.margem) / dxf.pxPorUnidade) * mmPorUnidade;
      const b = ((dxf.h - 2 * dxf.margem) / dxf.pxPorUnidade) * mmPorUnidade;
      const [lim0, lim1] = [3000, 500000];
      const C = Math.round(Math.max(a, b) / 100) * 100;
      const L = Math.round(Math.min(a, b) / 100) * 100;
      if (C < lim0 || L < lim0 || C > lim1) {
        notaDxf.hidden = false;
        notaDxf.textContent = `O desenho mede ${metros(C)} × ${metros(L)} m nessa unidade, o que não parece um galpão. Confira a unidade.`;
        return;
      }
      medidas((c) => {
        c.galpao.comprimento = C;
        c.galpao.largura = L;
      }, true);
    });
    // divisão da frente das docas entre recebimento e expedição
    const rotuloDivisao = h('span', {});
    const mostrarDivisao = (p: number) => (rotuloDivisao.textContent = `Recebimento ${p}% · Expedição ${100 - p}%`);
    const deslizador = h('input', { type: 'range', min: LIMITES.divisaoDocas[0], max: LIMITES.divisaoDocas[1], step: 5, value: cfg.cenario.divisaoDocas, 'aria-label': 'Divisão entre recebimento e expedição' });
    deslizador.addEventListener('input', () => mostrarDivisao(Number(deslizador.value)));
    deslizador.addEventListener('change', () => mudarERemontar(ctx, (c) => (c.cenario.divisaoDocas = Number(deslizador.value))));
    mostrarDivisao(cfg.cenario.divisaoDocas);
    const divisao = h('label', { class: 'rc-divisao' }, rotuloDivisao, deslizador);

    // marcar na planta a área onde vão os porta-paletes (arrastar um retângulo)
    let marcando = false;
    let arrasto: { u0: number; v0: number; u1: number; v1: number } | null = null;
    const temFolga = () => ctx.cfg.cenario.folgaFundo + ctx.cfg.cenario.folgaEsquerda + ctx.cfg.cenario.folgaDireita > 0;
    const btnMarcar = h('button', { type: 'button', class: 'rc-btn', onclick: () => definirMarcando(!marcando) }, '');
    const btnLimpar = h(
      'button',
      {
        type: 'button',
        class: 'rc-btn',
        title: 'Volta a estrutura a ocupar todo o espaço livre do galpão',
        onclick: () => mudarERemontar(ctx, (c) => Object.assign(c.cenario, { folgaFundo: 0, folgaEsquerda: 0, folgaDireita: 0 }), true),
      },
      'Ocupar todo o espaço',
    );
    const barraPlanta = h('div', { class: 'rc-acoes rc-barra-planta' }, btnMarcar, btnLimpar);
    function definirMarcando(v: boolean): void {
      marcando = v && ctx.cfg.cenario.galpao;
      arrasto = null;
      elPlanta.classList.toggle('marcando', marcando);
      btnMarcar.classList.toggle('primario', marcando);
      btnMarcar.textContent = marcando ? 'Arraste na planta… (cancelar)' : '✏ Marcar a área dos porta-paletes';
      elPlanta.querySelector('.p-marca')?.remove();
    }
    const pontoSvg = (ev: PointerEvent): { u: number; v: number } | null => {
      const svg = elPlanta.querySelector('svg');
      const m = svg?.getScreenCTM();
      if (!m) return null;
      const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m.inverse());
      return { u: p.x, v: p.y };
    };
    const desenharMarca = (): void => {
      const svg = elPlanta.querySelector('svg');
      if (!svg || !arrasto) return;
      let r = svg.querySelector('.p-marca');
      if (!r) {
        r = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        r.setAttribute('class', 'p-marca');
        svg.append(r);
      }
      const a = arrasto;
      r.setAttribute('x', String(Math.min(a.u0, a.u1)));
      r.setAttribute('y', String(Math.min(a.v0, a.v1)));
      r.setAttribute('width', String(Math.abs(a.u1 - a.u0)));
      r.setAttribute('height', String(Math.abs(a.v1 - a.v0)));
    };
    elPlanta.addEventListener('pointerdown', (ev) => {
      if (!marcando) return;
      const p = pontoSvg(ev);
      if (!p) return;
      ev.preventDefault();
      arrasto = { u0: p.u, v0: p.v, u1: p.u, v1: p.v };
      try {
        elPlanta.setPointerCapture(ev.pointerId);
      } catch {
        // ponteiro já solto: segue sem captura
      }
      desenharMarca();
    });
    elPlanta.addEventListener('pointermove', (ev) => {
      const p = arrasto && pontoSvg(ev);
      if (!arrasto || !p) return;
      arrasto.u1 = p.u;
      arrasto.v1 = p.v;
      desenharMarca();
    });
    elPlanta.addEventListener('pointerup', () => {
      const a = arrasto;
      arrasto = null;
      if (!a) return;
      // retângulo pequeno demais (um toque): ignora
      if (Math.abs(a.u1 - a.u0) < 2000 || Math.abs(a.v1 - a.v0) < 2000) {
        elPlanta.querySelector('.p-marca')?.remove();
        return;
      }
      const c0 = plantaParaCena(ctx.cfg, a.u0, a.v0);
      const c1 = plantaParaCena(ctx.cfg, a.u1, a.v1);
      definirMarcando(false);
      mudarERemontar(
        ctx,
        (c) => {
          // a marcação vale para o sentido das fileiras da planta desenhada: fixa esse arranjo
          c.rapido.arranjo = fileirasNaLargura(c) ? 'largura' : 'comprimento';
          definirAreaEstrutura(c, { x0: c0.x, x1: c1.x, z0: c0.z, z1: c1.z });
        },
        true,
      );
    });
    const escolher = (id: ModeloGalpao) => mudarERemontar(ctx, (c) => aplicarModeloGalpao(c, id, false), true);
    const medidas = (fn: (c: RackConfig) => void, redesenhar = false) =>
      mudarERemontar(
        ctx,
        (c) => {
          fn(c);
          c.cenario.modelo = 'personalizado';
          c.cenario.galpao = true;
        },
        redesenhar,
      );
    const el = h(
      'div',
      { class: 'rc-rapido' },
      h(
        'div',
        { class: 'rc-cartoes' },
        ...(Object.entries(MODELOS_GALPAO) as [ModeloGalpao, (typeof MODELOS_GALPAO)[ModeloGalpao]][]).map(([id, m]) =>
          cartao({ titulo: m.nome, texto: `${metros(m.comprimento)} × ${metros(m.largura)} m · ${m.docas} docas`, ativo: modelo === id, aoEscolher: () => escolher(id) }),
        ),
      ),
      secao(
        'Ou informe as medidas',
        h(
          'div',
          { class: 'rc-grade' },
          campoNumero('Comprimento', cfg.galpao.comprimento / 1000, [3, 500], (v) => medidas((c) => (c.galpao.comprimento = Math.round(v * 1000))), { un: 'm', passo: 1 }),
          campoNumero('Largura', cfg.galpao.largura / 1000, [3, 500], (v) => medidas((c) => (c.galpao.largura = Math.round(v * 1000))), { un: 'm', passo: 1 }),
          campoNumero('Altura livre (pé-direito)', cfg.checklist.peDireito / 1000, [LIMITES.peDireito[0] / 1000, LIMITES.peDireito[1] / 1000], (v) => medidas((c) => (c.checklist.peDireito = Math.round(v * 1000))), { un: 'm', passo: 0.5 }),
          campoNumero('Docas para caminhão', cfg.cenario.docas, LIMITES.docas, (v) => medidas((c) => (c.cenario.docas = Math.round(v)))),
        ),
        campoCheck('Separação de pedidos (área de picking)', cfg.cenario.picking, (v) => medidas((c) => (c.cenario.picking = v), true)),
        h('div', { class: 'rc-acoes' }, h('button', { type: 'button', class: 'rc-btn', title: 'Lê o DXF do cliente (planta do galpão) e usa o contorno do desenho como comprimento e largura', onclick: () => arqDxf.click() }, '📐 Medidas pela planta do cliente (DXF)'), arqDxf),
        notaDxf,
        h('p', { class: 'rc-dica-txt' }, 'Altura livre é do piso até o ponto mais baixo do teto (viga, luminária, sprinkler).'),
      ),
      secao('Sua planta', elPlanta, elResumo, barraPlanta),
      cfg.cenario.galpao &&
        secao(
          'Áreas do galpão',
          h(
            'div',
            { class: 'rc-grade' },
            campoNumero('Profundidade da área das docas', cfg.cenario.areaDocas / 1000, [LIMITES.areaDocas[0] / 1000, LIMITES.areaDocas[1] / 1000], (v) => medidas((c) => (c.cenario.areaDocas = Math.round(v * 1000))), { un: 'm', passo: 1 }),
            cfg.cenario.picking &&
              campoNumero('Largura do picking', cfg.cenario.larguraPicking / 1000, [LIMITES.larguraPicking[0] / 1000, LIMITES.larguraPicking[1] / 1000], (v) => medidas((c) => (c.cenario.larguraPicking = Math.round(v * 1000))), { un: 'm', passo: 1 }),
          ),
          divisao,
          h('p', { class: 'rc-dica-txt' }, 'A área das docas é a faixa entre as docas e a estrutura, dividida entre recebimento e expedição.'),
        ),
      secao(
        'Como arrumar as fileiras',
        elArranjos,
        campoCheck('Fileiras simples encostadas nas paredes', cfg.galpao.simplesNasParedes, (v) => mudarERemontar(ctx, (c) => (c.galpao.simplesNasParedes = v), true)),
        h('p', { class: 'rc-dica-txt' }, 'A planta e os números mudam na hora com qualquer resposta. Tudo pode ser ajustado depois no modo completo.'),
      ),
    );
    // planta e arranjos refeitos a cada mudança (inclusive enquanto digita as medidas)
    const atualizar = (): void => {
      const c = ctx.cfg;
      elPlanta.innerHTML = svgPlantaGalpao(c);
      definirMarcando(marcando);
      btnLimpar.hidden = !temFolga();
      barraPlanta.hidden = !c.cenario.galpao;
      const q = quantitativos(c);
      elResumo.textContent = `${q.posicoesPalete.toLocaleString('pt-BR')} posições-palete · ${q.fileiras} fileiras · ${q.modulosTotal} módulos`;
      elArranjos.replaceChildren(
        ...ARRANJOS.map(([id, titulo, texto]) => {
          // cada opção é montada numa cópia, para mostrar o resultado antes de escolher
          const copia = structuredClone(c);
          copia.rapido.arranjo = id;
          const r = montarArmazem(copia);
          return h(
            'button',
            { type: 'button', class: `rc-arranjo${c.rapido.arranjo === id ? ' ativo' : ''}`, 'aria-pressed': String(c.rapido.arranjo === id), title: texto, onclick: () => mudarERemontar(ctx, (x) => (x.rapido.arranjo = id), true) },
            comSvg('rc-arranjo-img', svgPlantaGalpao(copia, { mini: true })),
            h('b', {}, titulo),
            h('span', {}, r.posicoes ? `${r.posicoes.toLocaleString('pt-BR')} posições` : 'não cabe'),
          );
        }),
      );
    };
    atualizar();
    return { el, atualizar };
  },
};

// ---------------------------------------------------------------- 2. carga

const PALETES: [string, string, number, number][] = [
  ['pbr', 'PBR (padrão Brasil)', 1000, 1200],
  ['euro', 'Europeu', 800, 1200],
  ['americano', 'Americano', 1016, 1219],
];
const ALTURAS: [number, string][] = [
  [1000, 'Baixa · 1,0 m'],
  [1300, 'Média · 1,3 m'],
  [1500, 'Alta · 1,5 m'],
  [1800, 'Muito alta · 1,8 m'],
];

const rapCarga: Etapa = {
  id: 'paletes',
  titulo: 'O que vai guardar',
  pergunta: 'O que você vai guardar nos paletes?',
  render(ctx) {
    const { cfg } = ctx;
    const pal = cfg.palete;
    const tipos = TIPOS_CARGA.filter(([k]) => k !== 'caixa').map(([k, t]) => [k, t.replace(' (varia por posição)', '')] as [TipoCarga, string]);
    const imagens = ctx.miniaturasCarga(tipos.map(([k]) => k));
    const tamanho = PALETES.find(([, , w, d]) => w === pal.largura && d === pal.profundidade)?.[0] ?? 'outro';
    const el = h(
      'div',
      { class: 'rc-rapido' },
      h(
        'div',
        { class: 'rc-cartoes rc-cartoes-carga' },
        ...tipos.map(([k, nome]) => cartao({ titulo: nome, imagem: imagens.get(k), ativo: pal.tipoCarga === k, aoEscolher: () => ctx.alterar((c) => (c.palete.tipoCarga = k), true) })),
      ),
      secao(
        'Palete',
        segmentado(
          [...PALETES.map(([id, nome]) => [id, nome] as [string, string]), ['outro', 'Outro']],
          tamanho,
          (id) => {
            const p = PALETES.find(([x]) => x === id);
            if (p) mudarERemontar(ctx, (c) => ((c.palete.largura = p[2]), (c.palete.profundidade = p[3])), true);
          },
        ),
        tamanho === 'outro' &&
          h(
            'div',
            { class: 'rc-grade' },
            campoNumero('Frente', pal.largura / 1000, [LIMITES.paleteLargura[0] / 1000, LIMITES.paleteLargura[1] / 1000], (v) => mudarERemontar(ctx, (c) => (c.palete.largura = Math.round(v * 1000))), { un: 'm', passo: 0.05 }),
            campoNumero('Fundo', pal.profundidade / 1000, [LIMITES.paleteProfundidade[0] / 1000, LIMITES.paleteProfundidade[1] / 1000], (v) => mudarERemontar(ctx, (c) => (c.palete.profundidade = Math.round(v * 1000))), { un: 'm', passo: 0.05 }),
          ),
      ),
      secao(
        'Altura do palete com a carga',
        segmentado(
          ALTURAS.map(([v, t]) => [String(v), t] as [string, string]),
          String(pal.alturaCarga),
          (v) => mudarERemontar(ctx, (c) => (c.palete.alturaCarga = Number(v)), true),
        ),
      ),
      secao(
        'Peso',
        campoNumero('Peso de um palete cheio', cfg.rapido.pesoPalete, LIMITES.pesoPalete, (v) => mudarERemontar(ctx, (c) => (c.rapido.pesoPalete = Math.round(v))), { un: 'kg', passo: 50 }),
        h('p', { class: 'rc-dica-txt' }, 'Na dúvida, use o palete mais pesado que vai ser guardado.'),
      ),
    );
    return { el };
  },
};

// ---------------------------------------------------------------- 3. quantidade

const rapQuantidade: Etapa = {
  // vista do galpão inteiro: ao montar, dá para ver a estrutura ocupando o prédio
  id: 'galpao',
  titulo: 'Quanto vai guardar',
  pergunta: 'Quantos paletes você precisa guardar?',
  render(ctx) {
    const { cfg } = ctx;
    const r = cfg.rapido;
    const niveis = niveisPeloPeDireito(cfg).length;
    const btn = h('button', { type: 'button', class: 'rc-btn primario rc-btn-grande', onclick: () => ctx.avancar() }, 'Montar meu armazém →');
    const el = h(
      'div',
      { class: 'rc-rapido' },
      h(
        'div',
        { class: 'rc-cartoes' },
        cartao({ titulo: 'O máximo que couber', texto: 'Aproveita o galpão inteiro', ativo: r.objetivo === 'encher', aoEscolher: () => mudarERemontar(ctx, (c) => (c.rapido.objetivo = 'encher'), true) }),
        cartao({ titulo: 'Um número de posições', texto: 'Eu sei quantos paletes preciso', ativo: r.objetivo === 'posicoes', aoEscolher: () => mudarERemontar(ctx, (c) => (c.rapido.objetivo = 'posicoes'), true) }),
        cartao({ titulo: 'Eu monto os blocos', texto: 'Um bloco só, ou do jeito que eu quiser', ativo: r.objetivo === 'blocos', aoEscolher: () => mudarERemontar(ctx, (c) => (c.rapido.objetivo = 'blocos'), true) }),
      ),
      r.objetivo === 'posicoes' && secao('Posições', campoNumero('Paletes a guardar', r.posicoes, LIMITES.posicoesDesejadas, (v) => mudarERemontar(ctx, (c) => (c.rapido.posicoes = Math.round(v))), { passo: 10 })),
      r.objetivo === 'blocos' && secaoBlocos(ctx),
      r.objetivo !== 'blocos' &&
        h(
          'div',
          { class: 'rc-acoes' },
          ctx.abrirCalculadorRapido && h('button', { type: 'button', class: 'rc-btn', title: 'Medidas da área em metros, planta do cliente (imagem ou DXF) e obstáculos; ao aplicar, a montagem passa a usar esses blocos', onclick: () => ctx.abrirCalculadorRapido!() }, 'Calculador de módulos (área, planta e obstáculos)…'),
        ),
      h(
        'p',
        { class: 'rc-nota' },
        `Com ${metros(cfg.checklist.peDireito)} m de altura livre e carga de ${metros(cfg.palete.alturaCarga)} m, cabem ${niveis} níveis acima do piso. `,
        'A estrutura, os corredores e os perfis são escolhidos automaticamente; tudo pode ser ajustado depois no modo completo.',
      ),
      btn,
    );
    return { el };
  },
  // seguir adiante (pelo botão grande, por "Avançar" ou clicando na última etapa) monta o armazém
  aoAvancar: montar,
};

/**
 * Blocos montados à mão no modo rápido: tipo (simples / duplo) e módulos de cada um, acrescentar e tirar.
 * A montagem mantém esses blocos (não refaz o arranjo pelo galpão do passo 1).
 */
function secaoBlocos(ctx: Ctx): HTMLElement {
  const { cfg } = ctx;
  const q = quantitativos(cfg);
  const mudar = (fn: (c: RackConfig) => void) => mudarERemontar(ctx, fn, true);
  const linhas = cfg.layout.blocos.map((b, i) =>
    h(
      'div',
      { class: 'rc-bloco-rapido' },
      h('b', {}, `Bloco ${i + 1}`),
      segmentado(
        [
          ['simples', 'Simples'],
          ['dupla', 'Duplo'],
        ],
        b.tipo,
        (v) => mudar((c) => (c.layout.blocos[i].tipo = v)),
      ),
      campoNumero('Módulos', b.modulos, LIMITES.modulos, (v, final) => final && mudar((c) => (c.layout.blocos[i].modulos = Math.round(v)))),
      h('button', { type: 'button', class: 'rc-icone neutro', title: 'Tirar este bloco', 'aria-label': `Tirar o bloco ${i + 1}`, disabled: cfg.layout.blocos.length <= 1, onclick: () => mudar((c) => c.layout.blocos.splice(i, 1)) }, '−'),
    ),
  );
  return secao(
    'Seus blocos',
    ...linhas,
    h(
      'div',
      { class: 'rc-acoes' },
      h(
        'button',
        {
          type: 'button',
          class: 'rc-btn',
          disabled: cfg.layout.blocos.length >= LIMITES.maxBlocos,
          onclick: () => mudar((c) => c.layout.blocos.push({ ...structuredClone(c.layout.blocos[c.layout.blocos.length - 1] ?? { tipo: 'simples', modulos: 4, especiais: [], corredorApos: null }), id: novoId(), especiais: [] })),
        },
        '+ Bloco',
      ),
      ctx.abrirCalculadorRapido && h('button', { type: 'button', class: 'rc-btn', title: 'Calcula os blocos que cabem numa área (medidas em metros, planta do cliente e obstáculos)', onclick: () => ctx.abrirCalculadorRapido!() }, 'Calcular pela área (calculador de módulos)…'),
    ),
    h('p', { class: 'rc-nota' }, `${q.posicoesPalete.toLocaleString('pt-BR')} posições-palete · ${q.fileiras} fileira(s) · ${q.modulosTotal} módulos.`),
    cfg.layout.blocos.length > 1 ? campoNumero('Corredor entre os blocos', cfg.layout.corredor / 1000, [LIMITES.corredor[0] / 1000, LIMITES.corredor[1] / 1000], (v, final) => final && mudar((c) => (c.layout.corredor = Math.round(v * 1000))), { un: 'm', passo: 0.05 }) : null,
    comSvg('rc-planta-viva', svgPlantaGalpao(cfg)),
    cfg.cenario.galpao && cenario(cfg).ampliado ? h('p', { class: 'rc-aviso-txt rc-aviso-galpao' }, '⚠ ' + avisoGalpaoPequeno(cfg)) : null,
    h('p', { class: 'rc-dica-txt' }, 'Nesta opção a estrutura fica como você montar: o galpão do passo 1 só aparece em volta, sem refazer os blocos.'),
  );
}

// ---------------------------------------------------------------- 4. pronto

const rapPronto: Etapa = {
  id: 'resumo',
  titulo: 'Seu armazém',
  pergunta: 'Pronto! Veja como ficou o seu armazém.',
  render(ctx) {
    const { cfg } = ctx;
    const q = quantitativos(cfg);
    const v = verificar(cfg);
    const cen = cenario(cfg);
    const avisos = [...new Set([...(ultimaMontagem?.avisos ?? []), ...v.avisos.filter((a) => a.nivel === 'erro').map((a) => a.texto)])];
    const numero = (valor: string, rotulo: string) => h('div', { class: 'rc-numero' }, h('b', {}, valor), h('span', {}, rotulo));
    const acao = (ic: NomeIcone, titulo: string, texto: string, fn: () => void) =>
      h('button', { type: 'button', class: 'rc-acao', onclick: fn }, h('i', { 'aria-hidden': 'true' }, icone(ic)), h('b', {}, titulo), h('span', {}, texto));
    const el = h(
      'div',
      { class: 'rc-rapido' },
      h(
        'div',
        { class: 'rc-numeros' },
        numero(q.posicoesPalete.toLocaleString('pt-BR'), 'posições-palete'),
        numero(String(cfg.planos.length + (cfg.palete.usarPiso ? 1 : 0)), 'níveis com o piso'),
        numero(`${(q.cargaTotal / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 0 })} t`, 'capacidade total'),
        numero(cen.ativo ? `${metros(cen.medidas.x)} × ${metros(cen.medidas.z)} m` : `${q.fileiras} fileiras`, cen.ativo ? 'galpão' : 'estrutura'),
      ),
      h('p', { class: `rc-veredito ${v.ok && !avisos.length ? 'ok' : 'alerta'}` }, v.ok && !avisos.length ? '✓ A estrutura atende as cargas informadas' : '⚠ Revise os pontos abaixo'),
      avisos.length > 0 && h('ul', { class: 'rc-avisos-rapido' }, ...avisos.map((a) => h('li', {}, a))),
      cen.ativo && comSvg('rc-planta-viva', svgPlantaGalpao(cfg)),
      h(
        'div',
        { class: 'rc-acoes-rapido' },
        acao('play', 'Ver a operação', 'Caminhões, empilhadeiras e pessoas trabalhando', () => ctx.simular()),
        ctx.montagem3d && acao('guindaste', 'Ver a montagem', 'A estrutura se montando, peça por peça', () => ctx.montagem3d!()),
        acao('pessoa', 'Andar pelo galpão', 'Como se estivesse lá dentro', () => ctx.andar()),
        acao('empilhadeira', 'Dirigir uma empilhadeira', 'Veja se a máquina passa nos corredores', () => ctx.dirigir()),
        acao('documento', 'Gerar a proposta', 'PDF ou Word com imagens e valores', () => ctx.abrirProposta()),
        acao('engrenagem', 'Ajustar detalhes técnicos', 'Perfis, níveis, cores, checklist…', () => ctx.mudarModo('completo')),
      ),
    );
    return { el };
  },
};

export const ETAPAS_RAPIDAS: Etapa[] = [rapGalpao, rapCarga, rapQuantidade, rapPronto];
