// Calculador de módulos: a partir das medidas da área do cliente (digitadas ou tiradas de uma
// planta baixa enviada como imagem), calcula quantas fileiras e módulos cabem e monta os blocos.

import { geometria } from './calculo.ts';
import { perfilColuna } from './catalogo.ts';
import { lerDxf } from './dxf.ts';
import { LIMITES, novoId, type ModuloEspecial, type RackConfig, type TipoBloco } from './modelo.ts';
import { campoCheck, campoNumero, h, segmentado, type Ctx } from './painel.ts';

// ---------------------------------------------------------------- cálculo (sem DOM)

export interface ResultadoLayout {
  /** Dimensão do galpão ao longo da qual as fileiras correm */
  orientacao: 'comprimento' | 'largura';
  blocos: { tipo: TipoBloco; modulos: number; especiais: ModuloEspecial[] }[];
  /** Módulos (contados por fileira) que viraram vão livre por causa de obstáculos */
  modulosLivres: number;
  modulosPorFileira: number;
  fileiras: number;
  modulosTotal: number;
  /** Folga que sobra no sentido das fileiras (mm) */
  sobraFileira: number;
  /** Folga que sobra no sentido transversal (mm) */
  sobraTransversal: number;
  /** Deslocamento do primeiro bloco em relação ao recuo (corredor de borda), em mm */
  deslocamento: number;
}

function calcular(cfg: RackConfig, A: number, B: number, orientacao: 'comprimento' | 'largura'): ResultadoLayout | null {
  const pc = perfilColuna(cfg.coluna.perfilId);
  const { vao, profundidade: prof } = cfg.dimensoes;
  const { corredor: cor, espacador: esp } = cfg.layout;
  const n = Math.min(LIMITES.modulos[1], Math.floor((A - pc.b) / (vao + pc.b)));
  if (n < 1) return null;

  const dupla = 2 * prof + esp;
  let tipos: TipoBloco[] = [];
  let deslocamento = 0;
  if (cfg.galpao.simplesNasParedes) {
    // simples | corredor | dupla | corredor | ... | simples
    if (B >= 2 * prof + cor) {
      const k = Math.max(0, Math.floor((B - 2 * prof - cor) / (dupla + cor)));
      tipos = ['simples', ...Array<TipoBloco>(k).fill('dupla'), 'simples'];
    } else if (B >= prof) tipos = ['simples'];
  } else {
    // corredor | dupla | corredor | dupla | ... | corredor
    // área estreita demais (menor que um corredor): nenhum bloco duplo, sem conta negativa
    const k = Math.max(0, Math.floor((B - cor) / (dupla + cor)));
    tipos = Array<TipoBloco>(k).fill('dupla');
    if (!k && B >= prof + cor) tipos = ['simples'];
    deslocamento = cor;
  }
  tipos = tipos.slice(0, LIMITES.maxBlocos);
  if (!tipos.length) return null;

  const fileiras = tipos.reduce((s, t) => s + (t === 'dupla' ? 2 : 1), 0);
  const ocupado = tipos.reduce((s, t) => s + (t === 'dupla' ? dupla : prof), 0) + (tipos.length - 1) * cor + 2 * deslocamento;
  return {
    orientacao,
    blocos: tipos.map((tipo) => ({ tipo, modulos: n, especiais: [] })),
    modulosLivres: 0,
    modulosPorFileira: n,
    fileiras,
    modulosTotal: fileiras * n,
    sobraFileira: Math.round(A - (n * vao + (n + 1) * pc.b)),
    sobraTransversal: Math.round(B - ocupado),
    deslocamento,
  };
}

/** Melhor arranjo de fileiras para a área em cfg.galpao, usando vão, profundidade, corredor e espaçador do projeto. */
export function calcularLayout(cfg: RackConfig): ResultadoLayout | null {
  const g = cfg.galpao;
  const C = g.comprimento - 2 * g.recuo;
  const L = g.largura - 2 * g.recuo;
  const aoComprimento = aplicarObstaculos(cfg, calcular(cfg, C, L, 'comprimento'));
  const aLargura = aplicarObstaculos(cfg, calcular(cfg, L, C, 'largura'));
  const util = (r: ResultadoLayout | null) => (r ? r.modulosTotal - r.modulosLivres : -1);
  if (g.orientacao === 'comprimento') return aoComprimento;
  if (g.orientacao === 'largura') return aLargura;
  return util(aLargura) > util(aoComprimento) ? aLargura : aoComprimento;
}

/** Retângulo (em mm, no sistema da área) ocupado por cada vão do arranjo, na orientação escolhida. */
function retangulosDosVaos(cfg: RackConfig, res: ResultadoLayout): { bloco: number; mod: number; x: number; y: number; w: number; h: number }[] {
  const geo = geometria({ ...cfg, layout: { ...cfg.layout, blocos: res.blocos.map((b, i) => ({ id: `c${i}`, ...b, corredorApos: null })) } });
  const prof = cfg.dimensoes.profundidade;
  const r = cfg.galpao.recuo;
  return geo.fileiras.flatMap((f) =>
    f.vaos.map((v) => {
      const ao = r + v.x - geo.colB; // inclui os quadros dos dois lados do vão
      const comp = v.largura + 2 * geo.colB;
      const tr = r + res.deslocamento + f.z0;
      return res.orientacao === 'comprimento' ? { bloco: f.bloco, mod: v.indice, x: ao, y: tr, w: comp, h: prof } : { bloco: f.bloco, mod: v.indice, x: tr, y: ao, w: prof, h: comp };
    }),
  );
}

/** Marca como vão livre (módulo especial sem carga) cada módulo que encosta em um obstáculo. */
function aplicarObstaculos(cfg: RackConfig, res: ResultadoLayout | null): ResultadoLayout | null {
  const obs = cfg.galpao.obstaculos;
  if (!res || !obs.length) return res;
  const folga = 100;
  const toca = (a: { x: number; y: number; w: number; h: number }, o: { x: number; y: number; w: number; h: number }) =>
    a.x < o.x + o.w + folga && a.x + a.w > o.x - folga && a.y < o.y + o.h + folga && a.y + a.h > o.y - folga;
  let livres = 0;
  const blocos = res.blocos.map((b) => ({ ...b, especiais: [] as ModuloEspecial[] }));
  for (const v of retangulosDosVaos(cfg, res)) {
    if (!obs.some((o) => toca(v, o))) continue;
    livres++;
    const lista = blocos[v.bloco].especiais;
    if (!lista.some((e) => e.indice === v.mod)) lista.push({ indice: v.mod, tipo: 'especial', vao: cfg.dimensoes.vao, semCarga: true, obs: 'Obstáculo na planta' });
  }
  // em bloco duplo o vão livre vale para as duas fileiras: conta as duas
  const geo = geometria({ ...cfg, layout: { ...cfg.layout, blocos: blocos.map((b, i) => ({ id: `c${i}`, ...b, corredorApos: null })) } });
  return { ...res, blocos, modulosLivres: geo.fileiras.reduce((s, f) => s + f.vaos.filter((v) => v.semCarga).length, 0) || livres };
}

// ---------------------------------------------------------------- tela

interface Planta {
  url: string;
  w: number;
  h: number;
  /** Escala: pixels da imagem por milímetro real */
  pxPorMm: number | null;
  /** Área útil marcada sobre a imagem, em pixels */
  area: { x: number; y: number; w: number; h: number } | null;
}

// a planta fica só na memória desta sessão (não entra no JSON do projeto)
let planta: Planta | null = null;

const nf = (v: number) => (Math.round(v * 10) / 10).toString();
/** Medidas na tela em metros (o projeto guarda em milímetros) */
const m = (mmV: number) => Math.round(mmV) / 1000;
const mm = (mV: number) => Math.round(mV * 1000);
const emM = ([a, b]: readonly [number, number]): [number, number] => [a / 1000, b / 1000];
const txtM = (mmV: number) => (mmV / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 2 });

/** Desenho das fileiras calculadas. (ox, oy) é o canto da área; k converte mm em unidades do desenho. */
function desenhoLayout(cfg: RackConfig, res: ResultadoLayout, ox: number, oy: number, k: number): string {
  const geo = geometria({ ...cfg, layout: { ...cfg.layout, blocos: res.blocos.map((b, i) => ({ id: `c${i}`, ...b, corredorApos: null })) } });
  const prof = cfg.dimensoes.profundidade;
  const r = cfg.galpao.recuo;
  let s = '';
  for (const v of retangulosDosVaos(cfg, res)) {
    const livre = res.blocos[v.bloco].especiais.some((e) => e.indice === v.mod);
    if (livre) s += `<rect class="d-livre" x="${nf(ox + v.x * k)}" y="${nf(oy + v.y * k)}" width="${nf(v.w * k)}" height="${nf(v.h * k)}"/>`;
  }
  for (const o of cfg.galpao.obstaculos) s += `<rect class="d-obstaculo" x="${nf(ox + o.x * k)}" y="${nf(oy + o.y * k)}" width="${nf(o.w * k)}" height="${nf(o.h * k)}"/>`;
  for (const f of geo.fileiras) {
    const t0 = r + res.deslocamento + f.z0; // posição transversal
    const horizontal = res.orientacao === 'comprimento';
    const [x, y, w, hh] = horizontal ? [r, t0, f.comprimento, prof] : [t0, r, prof, f.comprimento];
    s += `<rect class="d-fileira" x="${nf(ox + x * k)}" y="${nf(oy + y * k)}" width="${nf(w * k)}" height="${nf(hh * k)}"/>`;
    for (const q of f.quadrosX.slice(1, -1)) {
      const p = q + geo.colB / 2;
      s += horizontal
        ? `<line class="d-divisa" x1="${nf(ox + (r + p) * k)}" y1="${nf(oy + t0 * k)}" x2="${nf(ox + (r + p) * k)}" y2="${nf(oy + (t0 + prof) * k)}"/>`
        : `<line class="d-divisa" x1="${nf(ox + t0 * k)}" y1="${nf(oy + (r + p) * k)}" x2="${nf(ox + (t0 + prof) * k)}" y2="${nf(oy + (r + p) * k)}"/>`;
    }
  }
  return s;
}

/** `aoAplicar`: mudança extra no projeto junto com os blocos calculados (o modo rápido passa a usá-los) */
export function abrirCalculador(raiz: HTMLElement, ctx: Ctx, aoAplicar?: (c: RackConfig) => void): void {
  type Modo = 'nada' | 'escala' | 'area' | 'obstaculo';
  let arrastoObs: { x0: number; y0: number; x1: number; y1: number } | null = null;
  let modo: Modo = 'nada';
  let pontos: { x: number; y: number }[] = [];
  let arrasto: { x0: number; y0: number; x1: number; y1: number } | null = null;

  const elForm = h('div', { class: 'rc-calc-form' });
  const elDes = h('div', { class: 'rc-calc-desenho' });
  const elRes = h('p', { class: 'rc-nota' });
  const elDica = h('p', { class: 'rc-dica-txt' });
  const btnAplicar = h('button', { type: 'button', class: 'rc-btn primario' }, 'Aplicar ao projeto');
  const arquivo = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/bmp,image/gif,.dxf', hidden: true });
  const dlg = h(
    'dialog',
    { class: 'rc-dialogo' },
    h(
      'div',
      { class: 'rc-calc' },
      h('header', {}, h('h2', {}, 'Calculador de módulos'), h('span', { class: 'rc-espaco' }), h('button', { type: 'button', class: 'rc-icone neutro', 'aria-label': 'Fechar', onclick: () => dlg.close() }, '✕')),
      h('div', { class: 'rc-calc-corpo' }, elForm, elDes),
      h('footer', {}, h('button', { type: 'button', class: 'rc-btn', onclick: () => dlg.close() }, 'Fechar'), btnAplicar),
    ),
    arquivo,
  );

  const alterar = (fn: (c: RackConfig) => void, refazerForm = false) => {
    ctx.alterar(fn);
    if (refazerForm) form();
    desenhar();
  };

  function definirModo(novo: Modo): void {
    modo = novo;
    pontos = [];
    arrasto = null;
    elDes.classList.toggle('ativo', modo !== 'nada');
    form();
    desenhar();
  }

  // ---------- formulário
  function form(): void {
    const { cfg } = ctx;
    const g = cfg.galpao;
    elDica.textContent =
      modo === 'escala'
        ? 'Clique em dois pontos da planta cuja distância real você conhece (uma cota, por exemplo).'
        : modo === 'area'
          ? 'Arraste um retângulo sobre a área onde a estrutura pode ficar.'
          : modo === 'obstaculo'
            ? 'Arraste um retângulo sobre cada pilar, porta ou zona onde não pode haver estrutura.'
          : planta
            ? planta.pxPorMm
              ? planta.area
                ? 'Área marcada. As medidas acima vieram da planta; você ainda pode ajustá-las.'
                : 'Escala definida. Agora marque a área útil.'
              : 'Planta carregada. Primeiro defina a escala.'
            : 'Aceita imagem (PNG ou JPG) e DXF. Para DWG, salve como DXF no CAD; para PDF, capture a planta como imagem.';

    elForm.replaceChildren(
      h(
        'section',
        { class: 'rc-secao' },
        h('h3', {}, 'Área do cliente'),
        h(
          'div',
          { class: 'rc-grade' },
          campoNumero('Comprimento', m(g.comprimento), emM(LIMITES.galpao), (v) => alterar((c) => (c.galpao.comprimento = mm(v))), { un: 'm', passo: 0.1 }),
          campoNumero('Largura', m(g.largura), emM(LIMITES.galpao), (v) => alterar((c) => (c.galpao.largura = mm(v))), { un: 'm', passo: 0.1 }),
          campoNumero('Recuo das paredes', m(g.recuo), emM(LIMITES.recuo), (v) => alterar((c) => (c.galpao.recuo = mm(v))), { un: 'm', passo: 0.05 }),
          campoNumero('Corredor', m(cfg.layout.corredor), emM(LIMITES.corredor), (v) => alterar((c) => (c.layout.corredor = mm(v))), { un: 'm', passo: 0.05 }),
        ),
      ),
      h(
        'section',
        { class: 'rc-secao' },
        h('h3', {}, 'Sentido das fileiras'),
        segmentado(
          [
            ['auto', 'O que couber mais'],
            ['comprimento', 'Comprimento'],
            ['largura', 'Largura'],
          ],
          g.orientacao,
          (v) => alterar((c) => (c.galpao.orientacao = v), true),
        ),
        campoCheck('Fileiras simples encostadas nas paredes', g.simplesNasParedes, (v) => alterar((c) => (c.galpao.simplesNasParedes = v))),
        h('p', { class: 'rc-dica-txt' }, `Usa do projeto: vão ${txtM(cfg.dimensoes.vao)} m, profundidade ${txtM(cfg.dimensoes.profundidade)} m, espaçador ${txtM(cfg.layout.espacador)} m.`),
      ),
      h('section', { class: 'rc-secao' }, h('h3', {}, 'Resultado'), elRes),
      h(
        'section',
        { class: 'rc-secao' },
        h('h3', {}, 'Obstáculos'),
        h(
          'div',
          { class: 'rc-acoes' },
          h('button', { type: 'button', class: `rc-btn ${modo === 'obstaculo' ? 'primario' : ''}`, disabled: !!planta && !planta.area, onclick: () => definirModo(modo === 'obstaculo' ? 'nada' : 'obstaculo') }, 'Marcar obstáculo'),
          g.obstaculos.length > 0 && h('button', { type: 'button', class: 'rc-btn', onclick: () => alterar((c) => (c.galpao.obstaculos = []), true) }, `Limpar (${g.obstaculos.length})`),
        ),
        h('p', { class: 'rc-dica-txt' }, 'Pilares, portas, hidrantes ou um canto que falta numa área em L. Os módulos que encostam viram vão livre.'),
      ),
      h(
        'section',
        { class: 'rc-secao' },
        h('h3', {}, 'Planta baixa do cliente'),
        h(
          'div',
          { class: 'rc-acoes' },
          h('button', { type: 'button', class: 'rc-btn', onclick: () => arquivo.click() }, planta ? 'Trocar planta' : 'Enviar planta (imagem ou DXF)'),
          planta && h('button', { type: 'button', class: `rc-btn ${modo === 'escala' ? 'primario' : ''}`, onclick: () => definirModo(modo === 'escala' ? 'nada' : 'escala') }, '1. Definir escala'),
          planta && h('button', { type: 'button', class: `rc-btn ${modo === 'area' ? 'primario' : ''}`, disabled: !planta.pxPorMm, onclick: () => definirModo(modo === 'area' ? 'nada' : 'area') }, '2. Marcar área útil'),
          planta &&
            h(
              'button',
              {
                type: 'button',
                class: 'rc-btn',
                onclick: () => {
                  planta = null;
                  definirModo('nada');
                },
              },
              'Remover planta',
            ),
        ),
        elDica,
      ),
    );
  }

  // ---------- desenho
  function sobreposicao(): string {
    if (!planta) return '';
    const raio = Math.max(planta.w, planta.h) / 160;
    let s = pontos.map((p) => `<circle class="d-marca" cx="${nf(p.x)}" cy="${nf(p.y)}" r="${nf(raio)}"/>`).join('');
    if (pontos.length === 2) s += `<line class="d-regua" x1="${nf(pontos[0].x)}" y1="${nf(pontos[0].y)}" x2="${nf(pontos[1].x)}" y2="${nf(pontos[1].y)}"/>`;
    if (arrasto) {
      const x = Math.min(arrasto.x0, arrasto.x1);
      const y = Math.min(arrasto.y0, arrasto.y1);
      s += `<rect class="d-area" x="${nf(x)}" y="${nf(y)}" width="${nf(Math.abs(arrasto.x1 - arrasto.x0))}" height="${nf(Math.abs(arrasto.y1 - arrasto.y0))}"/>`;
    }
    return s;
  }

  function sobreObstaculo(): string {
    if (!arrastoObs) return '';
    const a = arrastoObs;
    return `<rect class="d-obstaculo" x="${nf(Math.min(a.x0, a.x1))}" y="${nf(Math.min(a.y0, a.y1))}" width="${nf(Math.abs(a.x1 - a.x0))}" height="${nf(Math.abs(a.y1 - a.y0))}"/>`;
  }

  /** Converte um ponto do desenho para mm a partir do canto da área (com planta, usa a escala e a área marcada). */
  function paraMm(p: { x: number; y: number }): { x: number; y: number } | null {
    if (!planta) return p;
    if (!planta.pxPorMm || !planta.area) return null;
    return { x: (p.x - planta.area.x) / planta.pxPorMm, y: (p.y - planta.area.y) / planta.pxPorMm };
  }

  function desenhar(): void {
    const { cfg } = ctx;
    const g = cfg.galpao;
    const res = calcularLayout(cfg);
    const niveis = cfg.planos.length + (cfg.palete.usarPiso ? 1 : 0);
    elRes.textContent = res
      ? `${res.blocos.length} bloco(s) · ${res.fileiras} fileira(s) de ${res.modulosPorFileira} módulos = ${res.modulosTotal} módulos${res.modulosLivres ? ` (${res.modulosLivres} viram vão livre por obstáculo)` : ''} · ${(res.modulosTotal - res.modulosLivres) * niveis * cfg.palete.porNivel} posições-palete. Fileiras ao longo ${res.orientacao === 'comprimento' ? 'do comprimento' : 'da largura'}; sobram ${txtM(res.sobraFileira)} m no sentido das fileiras e ${txtM(res.sobraTransversal)} m no transversal.`
      : 'Com essas medidas não cabe nenhum módulo.';
    btnAplicar.disabled = !res;

    let vb: number[];
    let corpo = '';
    if (planta) {
      vb = [0, 0, planta.w, planta.h];
      corpo += `<image href="${planta.url}" x="0" y="0" width="${planta.w}" height="${planta.h}" opacity="0.9"/>`;
      if (planta.pxPorMm && planta.area) {
        const a = planta.area;
        const k = planta.pxPorMm;
        corpo += `<rect class="d-area" x="${nf(a.x)}" y="${nf(a.y)}" width="${nf(g.comprimento * k)}" height="${nf(g.largura * k)}"/>`;
        if (res) corpo += desenhoLayout(cfg, res, a.x, a.y, k);
      }
    } else {
      const fs = Math.max(g.comprimento, g.largura * 1.4) / 48;
      vb = [-fs * 3, -fs * 3, g.comprimento + fs * 6, g.largura + fs * 6];
      corpo += `<rect class="d-galpao" x="0" y="0" width="${g.comprimento}" height="${g.largura}"/>`;
      if (g.recuo) corpo += `<rect class="d-recuo" x="${g.recuo}" y="${g.recuo}" width="${g.comprimento - 2 * g.recuo}" height="${g.largura - 2 * g.recuo}"/>`;
      if (res) corpo += desenhoLayout(cfg, res, 0, 0, 1);
      corpo += `<text class="d-cota-txt" x="${g.comprimento / 2}" y="${nf(-fs * 0.8)}" font-size="${nf(fs)}" text-anchor="middle">${txtM(g.comprimento)} m</text>`;
      corpo += `<text class="d-cota-txt" x="${nf(-fs * 0.8)}" y="${g.largura / 2}" font-size="${nf(fs)}" text-anchor="middle" transform="rotate(-90 ${nf(-fs * 0.8)} ${g.largura / 2})">${txtM(g.largura)} m</text>`;
    }
    elDes.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" class="desenho" viewBox="${vb.map(nf).join(' ')}" preserveAspectRatio="xMidYMid meet">${corpo}<g data-sobre>${sobreposicao()}${sobreObstaculo()}</g></svg>`;
  }

  const atualizarSobre = () => {
    const grupo = elDes.querySelector('[data-sobre]');
    if (grupo) grupo.innerHTML = sobreposicao() + sobreObstaculo();
  };

  // ---------- interação com a planta
  function ponto(ev: PointerEvent): { x: number; y: number } | null {
    const svg = elDes.querySelector('svg');
    const ctm = svg?.getScreenCTM();
    if (!ctm) return null;
    const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(ctm.inverse());
    return { x: p.x, y: p.y };
  }

  elDes.addEventListener('pointerdown', (ev) => {
    const p = ponto(ev);
    if (!planta || !p || modo === 'nada' || modo === 'obstaculo') return;
    ev.preventDefault();
    if (modo === 'escala') {
      pontos.push(p);
      atualizarSobre();
      if (pontos.length < 2) return;
      const distPx = Math.hypot(pontos[1].x - pontos[0].x, pontos[1].y - pontos[0].y);
      // deixa o segundo ponto aparecer antes de perguntar a medida
      setTimeout(() => {
        const metrosReais = parseFloat((prompt('Distância real entre os dois pontos, em metros (ex.: 12,5):') ?? '').replace(',', '.'));
        if (planta && Number.isFinite(metrosReais) && metrosReais > 0 && distPx > 0) {
          planta.pxPorMm = distPx / (metrosReais * 1000);
          planta.area = null;
          definirModo('area');
        } else definirModo('escala');
      }, 50);
    } else {
      arrasto = { x0: p.x, y0: p.y, x1: p.x, y1: p.y };
      elDes.setPointerCapture(ev.pointerId);
    }
  });
  elDes.addEventListener('pointermove', (ev) => {
    const p = ponto(ev);
    if (!arrasto || !p) return;
    arrasto.x1 = p.x;
    arrasto.y1 = p.y;
    atualizarSobre();
  });
  elDes.addEventListener('pointerup', () => {
    if (!arrasto || !planta?.pxPorMm) return;
    const k = planta.pxPorMm;
    const area = { x: Math.min(arrasto.x0, arrasto.x1), y: Math.min(arrasto.y0, arrasto.y1), w: Math.abs(arrasto.x1 - arrasto.x0), h: Math.abs(arrasto.y1 - arrasto.y0) };
    arrasto = null;
    const [min, max] = LIMITES.galpao;
    if (area.w / k < min || area.h / k < min) {
      atualizarSobre();
      return; // retângulo pequeno demais: ignora
    }
    planta.area = area;
    ctx.alterar((c) => {
      c.galpao.comprimento = Math.min(max, Math.round(area.w / k));
      c.galpao.largura = Math.min(max, Math.round(area.h / k));
    });
    definirModo('nada');
  });

  // ---------- marcar obstáculos (com ou sem planta)
  elDes.addEventListener('pointerdown', (ev) => {
    const p = ponto(ev);
    if (modo !== 'obstaculo' || !p) return;
    ev.preventDefault();
    arrastoObs = { x0: p.x, y0: p.y, x1: p.x, y1: p.y };
    elDes.setPointerCapture(ev.pointerId);
  });
  elDes.addEventListener('pointermove', (ev) => {
    const p = ponto(ev);
    if (!arrastoObs || !p) return;
    arrastoObs.x1 = p.x;
    arrastoObs.y1 = p.y;
    atualizarSobre();
  });
  elDes.addEventListener('pointerup', () => {
    if (!arrastoObs) return;
    const a = paraMm({ x: Math.min(arrastoObs.x0, arrastoObs.x1), y: Math.min(arrastoObs.y0, arrastoObs.y1) });
    const b = paraMm({ x: Math.max(arrastoObs.x0, arrastoObs.x1), y: Math.max(arrastoObs.y0, arrastoObs.y1) });
    arrastoObs = null;
    if (a && b && b.x - a.x >= 50 && b.y - a.y >= 50) {
      alterar((c) => c.galpao.obstaculos.push({ x: Math.max(0, Math.round(a.x)), y: Math.max(0, Math.round(a.y)), w: Math.round(b.x - a.x), h: Math.round(b.y - a.y) }), true);
    } else atualizarSobre();
  });

  /** Planta em DXF: vira um desenho com escala já conhecida (a unidade é perguntada). */
  async function abrirDxf(arq: File): Promise<void> {
    const dxf = lerDxf(await arq.text());
    if (!dxf) {
      alert('Não encontrei linhas, polilinhas, círculos ou arcos nesse DXF. Desenhos feitos só com blocos não são lidos; exploda os blocos no CAD e salve de novo.');
      return;
    }
    const resp = (prompt('Em que unidade o desenho está? Digite mm, cm ou m:', 'mm') ?? '').trim().toLowerCase();
    const mmPorUnidade = resp === 'm' ? 1000 : resp === 'cm' ? 10 : resp === 'mm' ? 1 : 0;
    if (!mmPorUnidade) return;
    planta = { url: dxf.url, w: dxf.w, h: dxf.h, pxPorMm: dxf.pxPorUnidade / mmPorUnidade, area: null };
    definirModo('area');
  }

  arquivo.addEventListener('change', () => {
    const arq = arquivo.files?.[0];
    if (!arq) return;
    if (arq.name.toLowerCase().endsWith('.dxf')) {
      void abrirDxf(arq);
      arquivo.value = '';
      return;
    }
    const leitor = new FileReader();
    leitor.onload = () => {
      const url = String(leitor.result);
      const img = new Image();
      img.onload = () => {
        planta = { url, w: img.naturalWidth, h: img.naturalHeight, pxPorMm: null, area: null };
        definirModo('escala');
      };
      img.onerror = () => alert('Não foi possível abrir a imagem da planta.');
      img.src = url;
    };
    leitor.readAsDataURL(arq);
    arquivo.value = '';
  });

  btnAplicar.addEventListener('click', () => {
    const res = calcularLayout(ctx.cfg);
    if (!res) return;
    ctx.alterar((c) => {
      c.layout.blocos = res.blocos.map((b) => ({ id: novoId(), ...b, corredorApos: null }));
      aoAplicar?.(c);
    }, true);
    dlg.close();
  });

  dlg.addEventListener('close', () => dlg.remove());
  raiz.append(dlg);
  form();
  desenhar();
  dlg.showModal();
}
