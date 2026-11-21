// Janela "Banco de produtos": um livro de páginas com todas as peças que a empresa produz, valendo para
// qualquer produto. Colunas e longarinas têm uma página por perfil, com desenhos técnicos (seção, vista
// frontal, lateral e superior, cotados), tabela de todas as espessuras, peso e capacidade calculados passo a
// passo; as outras peças têm vistas a partir de uma peça de exemplo, o peso e a ficha didática. Passa de
// página com as setas (tela e teclado), tem sumário e sai inteiro pela impressão (PDF).

import type { ClassePeca, PecaBim, Secao } from './bim.ts';
import { PRODUTO_DIDATICO, type FichaPeca } from './bancoPecas.ts';
import {
  CAPITULOS,
  type PaginaBanco,
  type Passo,
  amostraDaClasse,
  medidasDaPeca,
  num,
  cientifico,
  paginasBanco,
  passosCapacidadeColuna,
  passosCapacidadeLongarina,
  passosPesoColuna,
  passosPesoLongarina,
  usoDoPerfil,
} from './bancoProdutos.ts';
import { CONSTANTES_CALCULO, resistenciaColuna, verificarLongarina } from './calculo.ts';
import { ACOS, aco, perfilColuna, perfilLongarina, type PerfilColuna, type PerfilLongarina } from './catalogo.ts';
import type { Produto, RackConfig } from './modelo.ts';
import { h } from './painel.ts';
import { icone } from './icones.ts';
import { galeria, semAcento, type VistasPeca } from './catalogoPecasTela.ts';

// ---------------------------------------------------------------- desenho técnico (SVG)

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const r1 = (v: number) => Math.round(v * 10) / 10;

const DEFS =
  '<defs><marker id="bp-seta" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 1L10 5L0 9z" fill="currentColor"/></marker>' +
  '<pattern id="bp-hach" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="5" stroke="currentColor" stroke-width=".8"/></pattern></defs>';

/** Folha de desenho: viewBox w×h; o conteúdo usa currentColor */
function folha(w: number, hh: number, titulo: string, conteudo: string): string {
  return `<svg class="bp-svg" viewBox="0 0 ${w} ${hh}" role="img" aria-label="${esc(titulo)}">${DEFS}${conteudo}</svg>`;
}

/** Escala para caber (wmm × hmm) numa área (aw × ah) com centro (cx, cy) */
function encaixe(wmm: number, hmm: number, aw: number, ah: number, cx: number, cy: number) {
  const k = Math.min(aw / wmm, ah / hmm);
  return { k, x0: cx - (wmm * k) / 2, y0: cy - (hmm * k) / 2 };
}

/** Cota horizontal (linha com setas e texto acima ou abaixo) */
function cotaH(x1: number, x2: number, y: number, texto: string, baixo = false, ref?: number): string {
  const ext = ref !== undefined ? `<line class="bp-ext" x1="${r1(x1)}" y1="${r1(ref)}" x2="${r1(x1)}" y2="${r1(y)}"/><line class="bp-ext" x1="${r1(x2)}" y1="${r1(ref)}" x2="${r1(x2)}" y2="${r1(y)}"/>` : '';
  return `${ext}<line class="bp-cota" x1="${r1(x1)}" y1="${r1(y)}" x2="${r1(x2)}" y2="${r1(y)}" marker-start="url(#bp-seta)" marker-end="url(#bp-seta)"/><text class="bp-txt" x="${r1((x1 + x2) / 2)}" y="${r1(baixo ? y + 12 : y - 4)}" text-anchor="middle">${esc(texto)}</text>`;
}

/** Cota vertical (texto girado à esquerda da linha) */
function cotaV(x: number, y1: number, y2: number, texto: string, ref?: number): string {
  const ext = ref !== undefined ? `<line class="bp-ext" x1="${r1(ref)}" y1="${r1(y1)}" x2="${r1(x)}" y2="${r1(y1)}"/><line class="bp-ext" x1="${r1(ref)}" y1="${r1(y2)}" x2="${r1(x)}" y2="${r1(y2)}"/>` : '';
  const ym = (y1 + y2) / 2;
  return `${ext}<line class="bp-cota" x1="${r1(x)}" y1="${r1(y1)}" x2="${r1(x)}" y2="${r1(y2)}" marker-start="url(#bp-seta)" marker-end="url(#bp-seta)"/><text class="bp-txt" x="${r1(x - 5)}" y="${r1(ym)}" text-anchor="middle" transform="rotate(-90 ${r1(x - 5)} ${r1(ym)})">${esc(texto)}</text>`;
}

/** Chamada (linha de chamada com texto) */
function chamada(x: number, y: number, tx: number, ty: number, texto: string, ancora: 'start' | 'end' = 'start'): string {
  return `<line class="bp-ext" x1="${r1(x)}" y1="${r1(y)}" x2="${r1(tx)}" y2="${r1(ty)}"/><circle cx="${r1(x)}" cy="${r1(y)}" r="1.6" fill="currentColor"/><text class="bp-txt bp-nota" x="${r1(tx + (ancora === 'start' ? 3 : -3))}" y="${r1(ty + 3)}" text-anchor="${ancora}">${esc(texto)}</text>`;
}

/** Interrupção (zigue-zague) numa linha horizontal de x1 a x2 */
const quebraH = (x1: number, x2: number, y: number) => {
  const m = (x1 + x2) / 2;
  return `<polyline class="bp-quebra" points="${r1(x1 - 4)},${r1(y)} ${r1(m - 4)},${r1(y)} ${r1(m - 1)},${r1(y - 4)} ${r1(m + 2)},${r1(y + 4)} ${r1(m + 4)},${r1(y)} ${r1(x2 + 4)},${r1(y)}"/>`;
};

/** Espessura visível de uma parede fina (mínimo para aparecer) */
const parede = (t: number, k: number) => Math.max(t * k, 1.8);

/** Seção caixão (longarina): b × h, parede t */
function secaoCaixao(b: number, hh: number, t: number): string {
  const { k, x0, y0 } = encaixe(b, hh, 130, 160, 125, 112);
  const w = b * k;
  const a = hh * k;
  const tv = parede(t, k);
  return folha(
    300,
    220,
    'Seção transversal',
    `<rect class="bp-chapa" x="${r1(x0 + tv / 2)}" y="${r1(y0 + tv / 2)}" width="${r1(w - tv)}" height="${r1(a - tv)}" stroke-width="${r1(tv)}"/>` +
      `<line class="bp-solda" x1="${r1(x0 + w / 2)}" y1="${r1(y0)}" x2="${r1(x0 + w / 2)}" y2="${r1(y0 + tv)}"/>` +
      cotaH(x0, x0 + w, y0 + a + 16, `b = ${b}`, true, y0 + a) +
      cotaV(x0 - 16, y0, y0 + a, `h = ${hh}`, x0) +
      chamada(x0 + w, y0 + a * 0.3, x0 + w + 26, y0 + a * 0.3 - 14, `t = ${num(t, 2)}`) +
      chamada(x0 + w / 2, y0 + tv / 2, x0 + w + 26, y0 - 6, 'solda'),
  );
}

/** Seção C com enrijecedor (coluna): face b, abas d, enrijecedor a */
function secaoC(b: number, d: number, t: number, a: number): string {
  // vista de cima: a face fica para o corredor (embaixo), as abas vão para o fundo do quadro
  const { k, x0, y0 } = encaixe(b, d, 150, 130, 135, 100);
  const w = b * k;
  const p = d * k;
  const en = a * k;
  const tv = parede(t, k);
  const o = tv / 2;
  const pts = [
    [x0 + o + en, y0 + o],
    [x0 + o, y0 + o],
    [x0 + o, y0 + p - o],
    [x0 + w - o, y0 + p - o],
    [x0 + w - o, y0 + o],
    [x0 + w - o - en, y0 + o],
  ];
  return folha(
    300,
    220,
    'Seção transversal',
    `<polyline class="bp-chapa" points="${pts.map(([x, y]) => `${r1(x)},${r1(y)}`).join(' ')}" stroke-width="${r1(tv)}" stroke-linejoin="miter"/>` +
      cotaH(x0, x0 + w, y0 + p + 18, `b = ${b} (face)`, true, y0 + p) +
      cotaV(x0 - 16, y0, y0 + p, `d = ${d}`, x0) +
      chamada(x0 + w - o, y0 + p * 0.55, x0 + w + 22, y0 + p * 0.55, `t = ${num(t, 2)}`) +
      chamada(x0 + w - o - en / 2, y0 + o, x0 + w + 22, y0 - 10, `enrijecedor ${Math.round(a)}`) +
      `<text class="bp-txt bp-nota" x="${r1(x0 + w / 2)}" y="${r1(y0 + p + 44)}" text-anchor="middle">corredor ↓ (face com os furos de encaixe)</text>`,
  );
}

/** Seção genérica de uma peça (caixão, C ou I) ou retângulo cheio */
function secaoGenerica(secao: Secao | undefined, alt: number, larg: number): string {
  if (secao?.forma === 'tubo') return secaoCaixao(Math.round(larg), Math.round(alt), secao.t);
  if (secao?.forma === 'C') return secaoC(Math.round(alt), Math.round(larg), secao.t, secao.aba);
  const { k, x0, y0 } = encaixe(larg, alt, 120, 150, 115, 110);
  const w = larg * k;
  const a = alt * k;
  let corpo: string;
  if (secao?.forma === 'I') {
    const tf = parede(secao.tf, k);
    const tw = parede(secao.tw, k);
    corpo = `<path class="bp-cheia" d="M${r1(x0)} ${r1(y0)}h${r1(w)}v${r1(tf)}h${r1(-(w - tw) / 2)}v${r1(a - 2 * tf)}h${r1((w - tw) / 2)}v${r1(tf)}h${r1(-w)}v${r1(-tf)}h${r1((w - tw) / 2)}v${r1(-(a - 2 * tf))}h${r1(-(w - tw) / 2)}z"/>` + chamada(x0 + w / 2, y0 + a / 2, x0 + w + 14, y0 + a / 2 - 20, `alma ${num(secao.tw, 1)} · mesa ${num(secao.tf, 1)}`);
  } else corpo = `<rect class="bp-cheia" x="${r1(x0)}" y="${r1(y0)}" width="${r1(w)}" height="${r1(a)}"/>`;
  return folha(300, 220, 'Seção transversal', corpo + cotaH(x0, x0 + w, y0 + a + 16, `${Math.round(larg)}`, true, y0 + a) + cotaV(x0 - 16, y0, y0 + a, `${Math.round(alt)}`, x0));
}

/** Vistas de uma peça longa (frontal ou superior): L × a, com interrupção se for muito comprida */
function vistaLonga(L: number, a: number, titulo: string, extra: (x0: number, y0: number, k: number, w: number, hh: number) => string = () => ''): string {
  const W = 620;
  const H = 120;
  const { k, x0, y0 } = encaixe(L, a, W - 80, H - 70, W / 2, H / 2 - 4);
  const kk = Math.max(k, 0);
  const w = L * kk;
  const hh = Math.max(a * kk, 3);
  return folha(W, H, titulo, `<rect class="bp-cheia bp-clara" x="${r1(x0)}" y="${r1(y0)}" width="${r1(w)}" height="${r1(hh)}"/>` + extra(x0, y0, kk, w, hh) + cotaH(x0, x0 + w, y0 + hh + 22, `${num(L)} mm`, true, y0 + hh) + cotaV(x0 - 14, y0, y0 + hh, `${Math.round(a)}`, x0));
}

/** Conector (garra) da longarina visto de frente: placa com 3 garras */
function vistaConector(pl: PerfilLongarina): string {
  const ch = Math.max(pl.h + 80, 160);
  const pw = 60;
  const { k, x0, y0 } = encaixe(pw + 40, ch, 130, 160, 150, 105);
  const w = pw * k;
  const a = ch * k;
  const garras = [0, 1, 2].map((i) => {
    const y = y0 + (20 + i * 50) * k;
    return `<path class="bp-cheia" d="M${r1(x0 - 0.5)} ${r1(y)}h${r1(-9 * k)}v${r1(14 * k)}l${r1(5 * k)} ${r1(8 * k)}h${r1(4 * k)}z"/>`;
  });
  const sec = pl.h * k;
  return folha(
    300,
    220,
    'Vista lateral: conector',
    `<rect class="bp-cheia bp-clara" x="${r1(x0)}" y="${r1(y0)}" width="${r1(w)}" height="${r1(a)}"/>` +
      garras.join('') +
      `<rect class="bp-chapa" x="${r1(x0 + w * 0.2)}" y="${r1(y0 + 8 * k)}" width="${r1(pl.b * k)}" height="${r1(sec)}" stroke-width="1.4"/>` +
      `<circle cx="${r1(x0 + w * 0.75)}" cy="${r1(y0 + a - 22 * k)}" r="${r1(Math.max(5 * k, 1.8))}" class="bp-furo"/>` +
      cotaV(x0 + w + 18, y0, y0 + a, `${ch}`, x0 + w) +
      chamada(x0 - 6 * k, y0 + 28 * k, x0 - 36, y0 - 6, 'garras', 'end') +
      chamada(x0 + w * 0.75, y0 + a - 22 * k, x0 + w + 30, y0 + a + 8, 'furo da trava') +
      chamada(x0 + w * 0.2 + (pl.b * k) / 2, y0 + 8 * k + sec / 2, x0 + w + 30, y0 + 20, 'perfil soldado'),
  );
}

/** Coluna: trecho de 600 mm com os furos (face ou aba) */
function vistaColuna(larg: number, titulo: string, furos: 'face' | 'aba'): string {
  const T = 600;
  const { k, x0, y0 } = encaixe(larg, T, 140, 170, 140, 112);
  const w = larg * k;
  const a = T * k;
  let f = '';
  for (let y = 25; y < T; y += 50) {
    if (furos === 'face') {
      const fw = Math.max(7 * k, 1.6);
      const fh = Math.max(22 * k, 3);
      f += `<rect class="bp-furo" x="${r1(x0 + w * 0.22 - fw / 2)}" y="${r1(y0 + y * k - fh / 2)}" width="${r1(fw)}" height="${r1(fh)}" rx="${r1(fw / 2)}"/>`;
      f += `<rect class="bp-furo" x="${r1(x0 + w * 0.78 - fw / 2)}" y="${r1(y0 + y * k - fh / 2)}" width="${r1(fw)}" height="${r1(fh)}" rx="${r1(fw / 2)}"/>`;
    } else if ((y - 25) % 100 === 0) f += `<circle class="bp-furo" cx="${r1(x0 + w / 2)}" cy="${r1(y0 + y * k)}" r="${r1(Math.max(5.5 * k, 1.8))}"/>`;
  }
  return folha(
    300,
    220,
    titulo,
    `<rect class="bp-cheia bp-clara" x="${r1(x0)}" y="${r1(y0)}" width="${r1(w)}" height="${r1(a)}"/>` +
      f +
      quebraH(x0, x0 + w, y0) +
      quebraH(x0, x0 + w, y0 + a) +
      cotaH(x0, x0 + w, y0 - 10, `${larg}`, false, y0) +
      cotaV(x0 + w + 22, y0 + 25 * k, y0 + 75 * k, furos === 'face' ? 'passo 50' : 'passo 100', x0 + w) +
      chamada(x0 + w * 0.22, y0 + 225 * k, x0 - 20, y0 + 200 * k, furos === 'face' ? 'rasgos da garra' : 'furos do travamento', 'end'),
  );
}

/** Sapata vista de cima: placa, coluna e furos dos chumbadores */
function vistaSapata(lx: number, lz: number, colB: number, colD: number): string {
  const { k, x0, y0 } = encaixe(lx, lz, 160, 140, 150, 104);
  const w = lx * k;
  const p = lz * k;
  const cw = colB * k;
  const cp = colD * k;
  const cx = x0 + (w - cw) / 2;
  const cy = y0 + (p - cp) / 2;
  const furos = [
    [x0 + w * 0.15, y0 + p * 0.5],
    [x0 + w * 0.85, y0 + p * 0.5],
  ];
  return folha(
    300,
    220,
    'Vista superior',
    `<rect class="bp-cheia bp-clara" x="${r1(x0)}" y="${r1(y0)}" width="${r1(w)}" height="${r1(p)}"/>` +
      `<polyline class="bp-chapa" points="${r1(cx + cw * 0.25)},${r1(cy)} ${r1(cx)},${r1(cy)} ${r1(cx)},${r1(cy + cp)} ${r1(cx + cw)},${r1(cy + cp)} ${r1(cx + cw)},${r1(cy)} ${r1(cx + cw * 0.75)},${r1(cy)}" stroke-width="2"/>` +
      furos.map(([x, y]) => `<circle class="bp-furo" cx="${r1(x)}" cy="${r1(y)}" r="${r1(Math.max(7 * k, 2.5))}"/>`).join('') +
      cotaH(x0, x0 + w, y0 + p + 16, `${Math.round(lx)}`, true, y0 + p) +
      cotaV(x0 - 14, y0, y0 + p, `${Math.round(lz)}`, x0) +
      chamada(furos[1][0], furos[1][1], x0 + w + 18, y0 + p + 6, 'chumbador') +
      chamada(cx + cw / 2, cy + cp, x0 + w + 18, y0 - 4, 'coluna'),
  );
}

const figura = (svg: string, legenda: string, largo = false): HTMLElement => {
  const f = h('figure', { class: `bp-fig${largo ? ' largo' : ''}` });
  f.innerHTML = svg;
  f.append(h('figcaption', {}, legenda));
  return f;
};

// ---------------------------------------------------------------- partes da página

const tabelaPassos = (passos: Passo[]): HTMLElement =>
  h(
    'ol',
    { class: 'bp-passos' },
    ...passos.map((p) => h('li', {}, h('span', { class: 'bp-passo-rot' }, p.rotulo), h('code', {}, p.formula), h('b', {}, p.valor))),
  );

function fichaDidatica(f: FichaPeca | undefined): HTMLElement | null {
  if (!f) return null;
  const linha = (r: string, t: string) => h('p', {}, h('b', {}, r), ' ', t);
  return h(
    'section',
    { class: 'bp-ficha' },
    h('h4', {}, 'Para que serve'),
    f.tambem ? h('p', { class: 'bp-tambem' }, `Também chamada de: ${f.tambem}`) : null,
    linha('O que é:', f.oQueE),
    linha('Função:', f.funcao),
    linha('Onde vai:', f.ondeVai),
    linha('Como se monta:', f.comoMonta),
    linha('O que conferir:', f.cuidados),
    h('p', { class: 'bp-usada' }, h('b', {}, 'Usada em: '), ...f.produtos.map((p) => h('span', { class: 'bp-chip' }, PRODUTO_DIDATICO[p].nome))),

  );
}

/** Escolha de espessura (chips) que redesenha a página */
function chipsEspessura(lista: number[], atual: number, escolher: (t: number) => void): HTMLElement {
  return h(
    'div',
    { class: 'bp-esps', role: 'group', 'aria-label': 'Espessura da chapa' },
    h('span', {}, 'Chapa:'),
    ...lista.map((t) => h('button', { type: 'button', class: `bp-esp${t === atual ? ' ativo' : ''}`, 'aria-pressed': String(t === atual), onclick: () => escolher(t) }, `#${num(t, 2)}`)),
  );
}

const VAOS_REF = [1800, 2300, 2700, 3300];
const TRECHOS_REF = [1000, 1500, 2000, 2500];

function paginaLongarina(pl: PerfilLongarina, cfg: RackConfig, t: number, mudar: (t: number) => void, irPara: (id: string) => void, ficha: FichaPeca | undefined): HTMLElement[] {
  const fy = aco(cfg.longarinaAcoId).fy;
  const vao = cfg.dimensoes.vao;
  const peso = passosPesoLongarina(pl, t, vao);
  const cap = passosCapacidadeLongarina(pl, t, fy, vao);
  return [
    h(
      'div',
      { class: 'bp-desenhos' },
      figura(secaoCaixao(pl.b, pl.h, t), 'Seção transversal (caixão fechado)'),
      figura(vistaConector(pl), 'Vista lateral: o conector soldado na ponta'),
      figura(
        vistaLonga(vao, pl.h, 'Vista frontal', (x0, y0, k, w, hh) => {
          const ch = Math.max(pl.h + 80, 160) * k;
          return `<rect class="bp-cheia" x="${r1(x0 - 3)}" y="${r1(y0 - 2)}" width="3" height="${r1(Math.max(ch, hh + 6))}"/><rect class="bp-cheia" x="${r1(x0 + w)}" y="${r1(y0 - 2)}" width="3" height="${r1(Math.max(ch, hh + 6))}"/>`;
        }),
        `Vista frontal: comprimento do vão do projeto (${num(vao)} mm), conectores nas pontas`,
        true,
      ),
      figura(vistaLonga(vao, pl.b, 'Vista superior'), 'Vista superior', true),
    ),
    chipsEspessura(pl.espessuras, t, mudar),
    h(
      'div',
      { class: 'bp-contas' },
      h('section', {}, h('h4', {}, `Peso (chapa #${num(t, 2)})`), tabelaPassos(peso.passos)),
      h('section', {}, h('h4', {}, `Capacidade no vão de ${num(vao)} mm (aço fy ${fy} MPa)`), tabelaPassos(cap.passos)),
    ),
    h(
      'section',
      { class: 'bp-tabela' },
      h('h4', {}, 'Todas as espessuras'),
      h(
        'table',
        {},
        h('thead', {}, h('tr', {}, h('th', {}, 'Chapa'), h('th', {}, 'Área (mm²)'), h('th', {}, 'kg/m'), h('th', {}, 'Ix (mm⁴)'), ...VAOS_REF.map((v) => h('th', {}, `Par no vão ${num(v)}`)))),
        h(
          'tbody',
          {},
          ...pl.espessuras.map((e) => {
            const p = passosPesoLongarina(pl, e, 1000);
            const I = pl.props?.[String(e)]?.ix ?? (pl.b * pl.h ** 3 - (pl.b - 2 * e) * (pl.h - 2 * e) ** 3) / 12;
            return h(
              'tr',
              { class: e === t ? 'ativo' : '' },
              h('td', {}, `#${num(e, 2)}`),
              h('td', {}, num(p.kgm / (CONSTANTES_CALCULO.densidade * 1000), 0)),
              h('td', {}, num(p.kgm, 2)),
              h('td', {}, cientifico(I)),
              ...VAOS_REF.map((v) => h('td', {}, `${num(verificarLongarina(pl, e, fy, v, 0).capacidade)} kg`)),
            );
          }),
        ),
      ),
    ),
    fichaDidatica(ficha)!,
  ].filter(Boolean);
}

function paginaColuna(pc: PerfilColuna, cfg: RackConfig, t: number, mudar: (t: number) => void, irPara: (id: string) => void, ficha: FichaPeca | undefined): HTMLElement[] {
  const fy = aco(cfg.coluna.acoId).fy;
  const H = cfg.dimensoes.altura;
  const passo = cfg.coluna.passoTravamento;
  const trecho = Math.max(300, ...[0, ...cfg.planos.map((p) => p.altura)].map((c, i, a) => (i ? c - a[i - 1] : 0)));
  const peso = passosPesoColuna(pc, t, H);
  const cap = passosCapacidadeColuna(pc, t, fy, trecho, passo);
  const sapata = Math.max(pc.b + 70, 150);
  return [
    h(
      'div',
      { class: 'bp-desenhos' },
      figura(secaoC(pc.b, pc.d, t, Math.min(25, pc.d / 3)), 'Seção transversal (C com enrijecedor)'),
      figura(vistaSapata(sapata, pc.d + 70, pc.b, pc.d), 'Vista superior: coluna na sapata'),
      figura(vistaColuna(pc.b, 'Vista frontal', 'face'), 'Vista frontal: face com os rasgos onde a garra da longarina encaixa'),
      figura(vistaColuna(pc.d, 'Vista lateral', 'aba'), 'Vista lateral: aba com os furos das travessas e diagonais'),
    ),
    chipsEspessura(pc.espessuras, t, mudar),
    h(
      'div',
      { class: 'bp-contas' },
      h('section', {}, h('h4', {}, `Peso (chapa #${num(t, 2)}, altura do projeto)`), tabelaPassos(peso.passos)),
      h('section', {}, h('h4', {}, `Capacidade com trecho livre de ${num(trecho)} mm (aço fy ${fy} MPa)`), tabelaPassos(cap.passos)),
    ),
    h(
      'section',
      { class: 'bp-tabela' },
      h('h4', {}, 'Todas as espessuras'),
      h(
        'table',
        {},
        h('thead', {}, h('tr', {}, h('th', {}, 'Chapa'), h('th', {}, 'Área (mm²)'), h('th', {}, 'kg/m'), h('th', {}, 'Ix / Iy (mm⁴)'), ...TRECHOS_REF.map((v) => h('th', {}, `Coluna, trecho ${num(v)}`)))),
        h(
          'tbody',
          {},
          ...pc.espessuras.map((e) => {
            const r = resistenciaColuna(pc, e, fy, 1000, passo);
            return h(
              'tr',
              { class: e === t ? 'ativo' : '' },
              h('td', {}, `#${num(e, 2)}`),
              h('td', {}, num(r.area, 0)),
              h('td', {}, num(r.area * CONSTANTES_CALCULO.densidade * 1000, 2)),
              h('td', {}, `${cientifico(r.ix)} / ${cientifico(r.iy)}`),
              ...TRECHOS_REF.map((v) => h('td', {}, `${num(resistenciaColuna(pc, e, fy, v, passo).capacidadeKg)} kg`)),
            );
          }),
        ),
      ),
      h('p', { class: 'bp-nota-txt' }, `Travamento do quadro a cada ${num(passo)} mm (do projeto aberto). Pré-cálculo de referência: a capacidade final é a da memória de cálculo da engenharia.`),
    ),
    fichaDidatica(ficha)!,
  ].filter(Boolean);
}

function paginaPeca(f: FichaPeca, amostra: { peca: PecaBim; produto: Produto } | null, irPara: (id: string) => void): HTMLElement[] {
  const desenhos: HTMLElement[] = [];
  const contas: Passo[] = [];
  if (amostra) {
    const p = amostra.peca;
    const { comprimento, secao } = medidasDaPeca(p);
    const [alt, larg] = secao;
    if (p.classe === 'sapata') {
      desenhos.push(figura(vistaSapata(p.s[0], p.s[2], p.s[0] - 70, p.s[2] - 70), 'Vista superior: placa, coluna e chumbadores'));
      desenhos.push(figura(secaoGenerica(undefined, p.s[1], p.s[0]), 'Vista frontal: espessura da placa'));
    } else {
      desenhos.push(figura(secaoGenerica(p.secao, alt, larg), p.secao ? 'Seção transversal' : 'Seção (retângulo envolvente)'));
      const [sx, sy, sz] = p.s;
      const frente = sx >= sz ? [sx, sy] : [sz, sy];
      const topo = sx >= sz ? [sx, sz] : [sz, sx];
      if (comprimento > 600) {
        desenhos.push(figura(vistaLonga(frente[0], frente[1], 'Vista frontal'), 'Vista frontal', true));
        desenhos.push(figura(vistaLonga(topo[0], topo[1], 'Vista superior'), 'Vista superior', true));
      } else desenhos.push(figura(secaoGenerica(undefined, frente[1], frente[0]), 'Vista frontal (contorno)'));
    }
    contas.push({ rotulo: 'Peça de exemplo', formula: `${p.nome}${p.perfil ? ` · ${p.perfil}` : ''} (projeto aberto como ${PRODUTO_DIDATICO[amostra.produto].nome})`, valor: `${num(comprimento)} mm` });
    if (p.pesoKg) {
      contas.push({ rotulo: 'Peso da peça', formula: p.aco ? `aço ${p.aco}` : 'pelo perfil e pelo comprimento', valor: `${num(p.pesoKg, 1)} kg` });
      if (comprimento > 0 && !/piso|telha|tela/i.test(p.classe)) contas.push({ rotulo: 'Peso por metro', formula: `${num(p.pesoKg, 1)} kg / ${num(comprimento / 1000, 3)} m`, valor: `${num((p.pesoKg * 1000) / comprimento, 2)} kg/m` });
    }
    if (p.espessura) contas.push({ rotulo: 'Chapa', formula: 'espessura', valor: `${num(p.espessura, 2)} mm` });
    contas.splice(1, 0, { rotulo: 'Seção (envolvente)', formula: 'altura × largura', valor: `${num(alt)} × ${num(larg)} mm` });
  }
  const caixaContas = contas.length ? h('section', { class: 'bp-contas um' }, h('section', {}, h('h4', {}, 'Medidas e peso'), tabelaPassos(contas))) : null;
  // com vistas longas (linha inteira), as medidas ocupam a célula ao lado da seção
  const aoLado = !!caixaContas && desenhos.length > 1 && desenhos[1].classList.contains('largo');
  if (aoLado) desenhos.splice(1, 0, caixaContas!);
  return [
    desenhos.length ? h('div', { class: 'bp-desenhos' }, ...desenhos) : h('div', { class: 'bp-sem-desenho' }, f.classe ? 'Esta peça não aparece no projeto aberto em nenhum produto.' : 'Peça comprada ou pequena demais para o 3D: veja a descrição.'),
    aoLado ? null : caixaContas,
    fichaDidatica(f),
  ].filter((x): x is HTMLElement => !!x);
}

function paginaCapa(paginas: PaginaBanco[], irPara: (id: string) => void): HTMLElement[] {
  return [
    h('p', { class: 'bp-lead' }, 'Todas as peças que produzimos, de qualquer produto, num lugar só: o que cada uma é, para que serve, onde vai, os desenhos com as medidas, quanto pesa e quanto aguenta, com as contas passo a passo.'),
    h(
      'ul',
      { class: 'bp-como' },
      h('li', {}, h('b', {}, '← →'), ' passam as páginas (teclado ou botões); o sumário ao lado leva direto a qualquer peça.'),
      h('li', {}, h('b', {}, 'Colunas e longarinas'), ' têm uma página por perfil: troque a chapa (#) e os desenhos, o peso e a capacidade são refeitos.'),
      h('li', {}, h('b', {}, 'Números'), ' usam o projeto aberto como referência (vão, altura, aço, travamento). O catálogo embutido é de exemplo.'),
      h('li', {}, h('b', {}, 'Imprimir'), ' gera o livro inteiro (ou salve como PDF) para treinamento.'),
    ),
    h(
      'div',
      { class: 'bp-capa-caps' },
      ...CAPITULOS.filter((c) => c !== 'Início').map((c) => {
        const ps = paginas.filter((p) => p.capitulo === c);
        if (!ps.length) return null;
        return h('button', { type: 'button', class: 'bp-capa-cap', onclick: () => irPara(ps[0].id) }, h('b', {}, c), h('small', {}, `${ps.length} página${ps.length > 1 ? 's' : ''}`));
      }),
    ),
  ];
}

function paginaAco(cfg: RackConfig): HTMLElement[] {
  const { g, e, densidade, gamaF } = CONSTANTES_CALCULO;
  return [
    h('p', { class: 'bp-lead' }, 'As peças são de aço dobrado a frio (chapa) ou laminado. O que muda de um aço para outro é a tensão de escoamento fy: quanto a peça aguenta antes de deformar de vez.'),
    h(
      'section',
      { class: 'bp-tabela' },
      h('h4', {}, 'Aços do catálogo'),
      h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Aço'), h('th', {}, 'fy (MPa)'), h('th', {}, 'Usado no projeto aberto'))), h('tbody', {}, ...ACOS.map((a) => h('tr', {}, h('td', {}, a.nome), h('td', {}, String(a.fy)), h('td', {}, [a.id === cfg.coluna.acoId ? 'colunas' : '', a.id === cfg.longarinaAcoId ? 'longarinas' : ''].filter(Boolean).join(' e ') || '—'))))),
    ),
    h(
      'section',
      { class: 'bp-contas um' },
      h(
        'section',
        {},
        h('h4', {}, 'Constantes usadas nas contas'),
        tabelaPassos([
          { rotulo: 'Densidade do aço', formula: '7.850 kg/m³ = 7,85 g/cm³', valor: `${num(densidade * 1e6, 2)} kg/dm³` },
          { rotulo: 'Peso por metro', formula: 'kg/m = área da seção (mm²) × 0,00785', valor: '' },
          { rotulo: 'Módulo de elasticidade', formula: 'E (rigidez do aço)', valor: `${num(e)} MPa` },
          { rotulo: 'Gravidade', formula: 'g', valor: `${num(g, 2)} m/s²` },
          { rotulo: 'Majoração das cargas', formula: 'γf (segurança sobre a carga)', valor: num(gamaF, 1) },
          { rotulo: 'Minoração do aço', formula: 'fy / 1,1 (longarinas) e fy / 1,2 (colunas)', valor: '' },
          { rotulo: 'Flecha máxima da longarina', formula: 'L / 200 (vão de 2.700 mm → 13,5 mm)', valor: '' },
        ]),
      ),
    ),
    h('p', { class: 'bp-nota-txt' }, 'É um pré-cálculo para orçamento e treinamento: o projeto executivo segue a memória de cálculo da engenharia e as normas (ABNT NBR 15524 e NBR 14762).'),
  ];
}

// ---------------------------------------------------------------- janela (livro)

interface CtxPagina {
  cfg: RackConfig;
  espessuras: Map<string, number>;
  cache: Map<Produto, PecaBim[]>;
  paginas: PaginaBanco[];
  irPara: (id: string) => void;
  redesenhar: () => void;
  /** Imagem 3D da classe em destaque na estrutura do produto (vazio sem 3D) */
  imagem3d?: (classe: ClassePeca, produto: Produto) => VistasPeca | undefined;
  /** Imagens já geradas (chave produto:classe; null = não saiu) */
  imagens: Map<string, VistasPeca | null>;
}

/** Classe e produto da imagem 3D da página (o produto do projeto, se a peça é dele) */
export function alvo3d(pg: PaginaBanco, cfg: RackConfig): { classe: ClassePeca; produto: Produto; chave: string } | null {
  const classe = pg.tipo === 'coluna' ? 'coluna' : pg.tipo === 'longarina' ? 'longarina' : pg.ficha?.classe;
  if (!classe || !pg.ficha) return null;
  const produto = pg.ficha.produtos.includes(cfg.produto) ? cfg.produto : pg.ficha.produtos[0];
  return { classe: classe as ClassePeca, produto, chave: `${produto}:${classe}` };
}

/** Figura 3D: a peça em destaque (rosa) na estrutura; gerada depois que a página aparece */
function bloco3d(pg: PaginaBanco, ctx: CtxPagina): HTMLElement | null {
  const a = alvo3d(pg, ctx.cfg);
  if (!a || !ctx.imagem3d) return null;
  const legenda = h('figcaption', {}, `Em 3D, no projeto aberto como ${PRODUTO_DIDATICO[a.produto].nome}: a peça sozinha, na sequência da montagem (as peças que vêm antes) e no produto inteiro${pg.tipo === 'coluna' || pg.tipo === 'longarina' ? '. O perfil do 3D é o do projeto; o dos desenhos é o desta página' : ''}.`);
  const fig = h('figure', { class: 'bp-fig bp-fig3d' });
  const pintar = (v: VistasPeca | null | undefined) => {
    if (v && (v.isolada || v.sequencia || v.produto)) fig.replaceChildren(galeria(pg.ficha!, v, 'sequencia'), legenda);
    else fig.remove();
  };
  if (ctx.imagens.has(a.chave)) pintar(ctx.imagens.get(a.chave));
  else {
    fig.replaceChildren(h('div', { class: 'bp-3d-carregando' }, 'Gerando a imagem 3D…'), legenda);
    setTimeout(() => {
      if (!fig.isConnected) return;
      const src = ctx.imagem3d!(a.classe, a.produto) ?? null;
      ctx.imagens.set(a.chave, src);
      pintar(src);
    }, 60);
  }
  return fig;
}

/** Monta o conteúdo de uma página (para a tela e para a impressão) */
function conteudoPagina(pg: PaginaBanco, i: number, total: number, ctx: CtxPagina): HTMLElement {
  const corpo: HTMLElement[] = [];
  const fig3d = bloco3d(pg, ctx);
  if (fig3d) corpo.push(fig3d);
  if (pg.tipo === 'capa') corpo.push(...paginaCapa(ctx.paginas, ctx.irPara));
  else if (pg.tipo === 'aco') corpo.push(...paginaAco(ctx.cfg));
  else if (pg.tipo === 'longarina' && pg.perfilId) {
    const pl = perfilLongarina(pg.perfilId);
    const t = ctx.espessuras.get(pg.id) ?? usoDoPerfil(ctx.cfg, pg)?.espessuras[0] ?? pl.espessuras[Math.min(1, pl.espessuras.length - 1)];
    corpo.push(...paginaLongarina(pl, ctx.cfg, t, (n) => (ctx.espessuras.set(pg.id, n), ctx.redesenhar()), ctx.irPara, pg.ficha));
  } else if (pg.tipo === 'coluna' && pg.perfilId) {
    const pc = perfilColuna(pg.perfilId);
    const t = ctx.espessuras.get(pg.id) ?? usoDoPerfil(ctx.cfg, pg)?.espessuras[0] ?? pc.espessuras[Math.min(1, pc.espessuras.length - 1)];
    corpo.push(...paginaColuna(pc, ctx.cfg, t, (n) => (ctx.espessuras.set(pg.id, n), ctx.redesenhar()), ctx.irPara, pg.ficha));
  } else if (pg.ficha) corpo.push(...paginaPeca(pg.ficha, pg.ficha.classe ? amostraDaClasse(ctx.cfg, pg.ficha.classe as ClassePeca, pg.ficha.produtos, ctx.cache) : null, ctx.irPara));
  return h(
    'article',
    { class: 'bp-pagina', 'data-pagina': pg.id },
    h('header', { class: 'bp-cab' }, h('span', { class: 'bp-cap' }, pg.capitulo), h('h3', {}, pg.tipo === 'capa' ? 'Banco de produtos' : pg.titulo), pg.tipo === 'capa' ? h('p', { class: 'bp-sub' }, pg.titulo) : null, (() => {
      const u = usoDoPerfil(ctx.cfg, pg);
      return u ? h('p', { class: 'bp-em-uso' }, '● Em uso: ', u.texto) : null;
    })()),
    ...corpo,
    h('footer', { class: 'bp-rodape' }, h('span', {}, 'Banco de produtos'), h('span', {}, `${i + 1} / ${total}`)),
  );
}

export interface ApiBancoProdutos {
  atual: () => RackConfig;
  /** Imagem 3D de uma classe em destaque na estrutura do produto (sem 3D: undefined) */
  imagem3d?: (cfg: RackConfig, classe: ClassePeca, produto: Produto) => VistasPeca | undefined;
}

export function abrirBancoProdutos(raiz: HTMLElement, api: ApiBancoProdutos, inicio?: string): void {
  const cfg = api.atual();
  const paginas = paginasBanco();
  const espessuras = new Map<string, number>();
  const cache = new Map<Produto, PecaBim[]>();
  let atual = Math.max(0, paginas.findIndex((p) => p.id === inicio));
  let direcao = 0;
  const palco = h('div', { class: 'bp-palco' });
  const contador = h('span', { class: 'bp-contador' });
  const sumario = h('nav', { class: 'bp-sumario-lista', 'aria-label': 'Sumário' });
  let busca = '';
  const campoBusca = h('input', { type: 'search', class: 'bp-busca', placeholder: 'Buscar peça…', 'aria-label': 'Buscar no banco de produtos' }) as HTMLInputElement;
  /** A página bate com a busca (título, capítulo, outros nomes e textos da ficha) */
  const bate = (p: PaginaBanco) => !busca.trim() || semAcento([p.titulo, p.capitulo, p.ficha?.nome ?? '', p.ficha?.tambem ?? '', p.ficha?.oQueE ?? ''].join(' ')).includes(semAcento(busca.trim()));
  campoBusca.addEventListener('input', () => {
    busca = campoBusca.value;
    desenharSumario();
  });
  campoBusca.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter') return;
    const i = paginas.findIndex(bate);
    if (i >= 0) ir(i);
  });
  const lateral = h('div', { class: 'bp-sumario' }, campoBusca, sumario);
  const btnAnt = h('button', { type: 'button', class: 'bp-virar', 'aria-label': 'Página anterior', title: 'Página anterior (←)', onclick: () => ir(atual - 1) }, '‹');
  const btnProx = h('button', { type: 'button', class: 'bp-virar', 'aria-label': 'Próxima página', title: 'Próxima página (→)', onclick: () => ir(atual + 1) }, '›');

  const irPara = (id: string) => ir(paginas.findIndex((p) => p.id === id));
  const imagens = new Map<string, VistasPeca | null>();
  const imagem3d = api.imagem3d ? (classe: ClassePeca, produto: Produto) => api.imagem3d!(cfg, classe, produto) : undefined;
  const ctx: CtxPagina = { cfg, espessuras, cache, paginas, irPara, redesenhar: () => desenhar(false), imagem3d, imagens };

  function desenharSumario(): void {
    sumario.replaceChildren(
      ...CAPITULOS.flatMap((c) => {
        const ps = paginas.map((p, i) => ({ p, i })).filter(({ p }) => p.capitulo === c && bate(p));
        if (!ps.length) return [];
        return [
          h('h5', {}, c),
          ...ps.map(({ p, i }) => h('button', { type: 'button', class: `bp-item${i === atual ? ' ativo' : ''}`, 'aria-current': i === atual ? 'page' : null, onclick: () => ir(i), title: usoDoPerfil(cfg, p)?.texto ?? null }, p.tipo === 'capa' ? 'Como usar' : p.titulo.replace(/^(Coluna|Longarina) /, ''), usoDoPerfil(cfg, p) ? h('span', { class: 'bp-uso-ponto', 'aria-label': ' (no projeto)' }, ' ●') : null)),
        ];
      }),
    );
    if (!sumario.childElementCount) sumario.append(h('p', { class: 'bp-vazio' }, 'Nada com esse nome. A busca vê também os outros nomes das peças.'));
    if (!busca) sumario.querySelector('.bp-item.ativo')?.scrollIntoView({ block: 'nearest' });
  }

  function desenhar(animar = true): void {
    const pg = paginas[atual];
    const el = conteudoPagina(pg, atual, paginas.length, ctx);
    if (animar && direcao) el.classList.add(direcao > 0 ? 'bp-vira-prox' : 'bp-vira-ant');
    const rolagem = palco.scrollTop;
    palco.replaceChildren(el);
    if (!animar) palco.scrollTop = rolagem;
    contador.textContent = `${atual + 1} / ${paginas.length}`;
    btnAnt.disabled = atual === 0;
    btnProx.disabled = atual === paginas.length - 1;
    desenharSumario();
  }

  function ir(i: number): void {
    if (i < 0 || i >= paginas.length || i === atual) return;
    direcao = i > atual ? 1 : -1;
    atual = i;
    palco.scrollTop = 0;
    desenhar();
  }

  const imprimir = () => {
    // as imagens 3D de todas as páginas antes de imprimir
    if (imagem3d)
      for (const p of paginas) {
        const a = alvo3d(p, cfg);
        if (a && !imagens.has(a.chave)) imagens.set(a.chave, imagem3d(a.classe, a.produto) ?? null);
      }
    document.querySelectorAll('body > .rc-relatorio').forEach((x) => x.remove());
    const doc = h('div', { class: 'rc-relatorio bp-livro-impresso' }, ...paginas.map((p, i) => conteudoPagina(p, i, paginas.length, { ...ctx, irPara: () => undefined, redesenhar: () => undefined })));
    document.body.append(doc);
    document.body.classList.add('rc-imprimindo');
    const limpar = () => {
      document.body.classList.remove('rc-imprimindo');
      doc.remove();
      window.removeEventListener('afterprint', limpar);
    };
    window.addEventListener('afterprint', limpar);
    setTimeout(() => window.print(), 50);
  };

  const dlg = h(
    'dialog',
    { class: 'rc-dialogo rc-dialogo-grande bp-janela' },
    h(
      'div',
      { class: 'bp-livro' },
      h(
        'header',
        { class: 'bp-topo' },
        h('h2', { class: 'ca-titulo' }, icone('livro'), 'Banco de produtos'),
        h('span', { class: 'rc-dica-txt' }, 'todas as peças, de todos os produtos'),
        h('span', { class: 'rc-espaco' }),
        h('button', { type: 'button', class: 'rc-btn', onclick: imprimir, title: 'Imprime o livro inteiro (ou salve como PDF)' }, 'Imprimir'),
        h('button', { type: 'button', class: 'rc-icone neutro', 'aria-label': 'Fechar', onclick: () => dlg.close() }, '✕'),
      ),
      h('div', { class: 'bp-meio' }, lateral, h('div', { class: 'bp-folhas' }, btnAnt, palco, btnProx)),
      h('footer', { class: 'bp-base' }, h('button', { type: 'button', class: 'rc-btn', onclick: () => ir(atual - 1) }, '← Anterior'), contador, h('button', { type: 'button', class: 'rc-btn', onclick: () => ir(atual + 1) }, 'Próxima →')),
    ),
  );
  dlg.addEventListener('keydown', (ev) => {
    if ((ev.target as HTMLElement).closest('input, select, textarea')) return;
    if (ev.key === 'ArrowRight' || ev.key === 'PageDown') {
      ev.preventDefault();
      ir(atual + 1);
    } else if (ev.key === 'ArrowLeft' || ev.key === 'PageUp') {
      ev.preventDefault();
      ir(atual - 1);
    } else if (ev.key === 'Home') ir(0);
    else if (ev.key === 'End') ir(paginas.length - 1);
  });
  dlg.addEventListener('close', () => dlg.remove());
  raiz.append(dlg);
  dlg.showModal();
  desenhar(false);
}
