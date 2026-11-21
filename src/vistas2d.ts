// Vistas técnicas 2D em SVG (frontal, lateral e planta baixa), com cotas em mm.
// Coordenadas do SVG em mm; nas elevações o eixo Y é invertido (altura para cima).
// Na frontal e na planta cada módulo tem data-bloco / data-mod: o app usa isso para
// abrir o menu que muda o tipo do módulo (normal, túnel, especial).

import { ALTURA_PALETE, acessorios, geometria, planosBaseDoVao, planosDoBloco, paineisTravamento, pisoNoVao, planosDoVao, quantitativos, xsPaletes, type VaoGeo } from './calculo.ts';
import { perfilLongarina } from './catalogo.ts';
import { cargaDaPosicao, pisoDaPosicao, type CargaPosicao, type RackConfig } from './modelo.ts';
import { pecasDoTipo, resumoTipo, tiposDeModulo, type TipoDeModulo } from './tiposModulo.ts';

export type Vista2D = 'frontal' | 'lateral' | 'planta' | 'modulos';

export interface OpcoesVista {
  /** Bloco mostrado na vista frontal */
  bloco: number;
  /** Módulo selecionado (menu de tipo aberto) */
  sel: { bloco: number; mod: number; nivel?: string | null } | null;
  /** Vários módulos selecionados (Shift/Ctrl + clique) */
  varios?: { bloco: number; mod: number }[];
  /** Modo "Selecionar vários" ligado (para toque) */
  selecionando?: boolean;
  /** Frontal / lateral de um tipo de módulo só (código A01, B02…) em vez do bloco */
  tipo?: string | null;
  /** Tipo de módulo em foco na vista 3D (para marcar os botões "No 3D" da aba Módulos) */
  foco?: { codigos: string[]; isolar: boolean } | null;
}

type ParteTipo = 'ambas' | 'frontal' | 'lateral';

const n = (v: number) => (Math.round(v * 10) / 10).toString();
const rect = (x: number, y: number, w: number, h: number, cls: string, extra = '') =>
  `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" class="${cls}"${extra}/>`;
const linha = (x1: number, y1: number, x2: number, y2: number, cls: string) =>
  `<line x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" class="${cls}"/>`;
const texto = (x: number, y: number, t: string, fs: number, cls = 'd-txt', ancora = 'middle', rot = 0) =>
  `<text x="${n(x)}" y="${n(y)}" font-size="${n(fs)}" text-anchor="${ancora}" class="${cls}"${
    rot ? ` transform="rotate(${rot} ${n(x)} ${n(y)})"` : ''
  }>${t}</text>`;

/** Cota horizontal entre x1 e x2, na linha y. */
function cotaH(x1: number, x2: number, y: number, rotulo: string, fs: number): string {
  const tq = fs * 0.45;
  return (
    linha(x1, y, x2, y, 'd-cota') +
    linha(x1, y - tq, x1, y + tq, 'd-cota') +
    linha(x2, y - tq, x2, y + tq, 'd-cota') +
    texto((x1 + x2) / 2, y - fs * 0.45, rotulo, fs, 'd-cota-txt')
  );
}

/** Cota vertical entre y1 e y2, na linha x. */
function cotaV(y1: number, y2: number, x: number, rotulo: string, fs: number): string {
  const tq = fs * 0.45;
  return (
    linha(x, y1, x, y2, 'd-cota') +
    linha(x - tq, y1, x + tq, y1, 'd-cota') +
    linha(x - tq, y2, x + tq, y2, 'd-cota') +
    texto(x - fs * 0.45, (y1 + y2) / 2, rotulo, fs, 'd-cota-txt', 'middle', -90)
  );
}

function svg(x: number, y: number, w: number, h: number, corpo: string, cfg: RackConfig): string {
  const c = cfg.cores;
  return `<svg xmlns="http://www.w3.org/2000/svg" class="desenho" viewBox="${n(x)} ${n(y)} ${n(w)} ${n(h)}" preserveAspectRatio="xMidYMid meet" style="--c-col:${c.coluna};--c-long:${c.longarina};--c-trav:${c.travamento};--c-carga:${c.carga}">${corpo}</svg>`;
}

const rotuloTipo = (v: VaoGeo): string => (v.tipo === 'tunel' ? 'TÚNEL' : v.tipo === 'especial' ? (v.semCarga ? 'LIVRE' : 'ESP.') : '');
/** Atributos que tornam o módulo clicável. */
const alvo = (bloco: number, v: VaoGeo, o: OpcoesVista): string =>
  ` data-bloco="${bloco}" data-mod="${v.indice}" tabindex="0" role="button" aria-label="Bloco ${bloco + 1}, módulo ${v.indice + 1}${v.tipo !== 'normal' ? `, ${v.tipo}` : ''}: mudar tipo"${
    (o.sel && o.sel.bloco === bloco && o.sel.mod === v.indice) || o.varios?.some((x) => x.bloco === bloco && x.mod === v.indice) ? ' data-sel="1"' : ''
  }`;

/** Desenho da carga de uma posição na elevação, pelo tipo (x, y = canto de cima à esquerda; mm). */
function desenharCarga(tipo: Exclude<CargaPosicao, 'vazio' | 'misto'>, x: number, y: number, w: number, h: number): string {
  switch (tipo) {
    case 'caixa':
      return rect(x, y, w, h, 'd-carga');
    case 'sacaria': {
      // sacos empilhados em camadas
      const camadas = Math.max(2, Math.round(h / 260));
      const ch = h / camadas;
      let s = '';
      // camadas amarradas: duas sacas, depois meia + uma + meia (como na paletização real)
      for (let i = 0; i < camadas; i++)
        for (const [a, b] of i % 2 ? [[0, 0.25], [0.25, 0.75], [0.75, 1]] : [[0, 0.5], [0.5, 1]])
          s += rect(x + w * a + 4, y + i * ch + 4, w * (b - a) - 8, ch - 8, 'd-carga-saco', ` rx="${n(ch * 0.35)}"`);
      return s;
    }
    case 'tambores': {
      // dois tambores de pé (frente), com os aros
      const tw = w / 2 - 20;
      let s = '';
      for (const k of [0, 1]) {
        const tx = x + 10 + k * (tw + 20);
        s += rect(tx, y, tw, h, 'd-carga-tambor', ` rx="${n(tw * 0.12)}"`);
        for (const f of [0.33, 0.66]) s += linha(tx, y + h * f, tx + tw, y + h * f, 'd-carga-aro');
      }
      return s;
    }
    case 'ibc':
      // contêiner IBC: tanque claro dentro da gaiola
      return (
        rect(x, y, w, h, 'd-carga-ibc') +
        [0.25, 0.5, 0.75].map((f) => linha(x + w * f, y, x + w * f, y + h, 'd-carga-grade') + linha(x, y + h * f, x + w, y + h * f, 'd-carga-grade')).join('')
      );
    case 'bobinas': {
      // bobina vista de lado: círculo com o miolo
      const r = Math.min(w, h) / 2 - 10;
      const cx = x + w / 2;
      const cy = y + h - r - 10;
      return `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(r)}" class="d-carga-bobina"/><circle cx="${n(cx)}" cy="${n(cy)}" r="${n(r * 0.28)}" class="d-carga-miolo"/>`;
    }
    default: {
      // caixas de papelão empilhadas
      const linhas = Math.max(2, Math.round(h / 330));
      let s = rect(x, y, w, h, 'd-carga');
      for (let i = 1; i < linhas; i++) s += linha(x, y + (h * i) / linhas, x + w, y + (h * i) / linhas, 'd-carga-junta');
      for (let i = 0; i < linhas; i++) {
        const meio = x + w * (i % 2 ? 0.33 : 0.5);
        s += linha(meio, y + (h * i) / linhas, meio, y + (h * (i + 1)) / linhas, 'd-carga-junta');
      }
      return s;
    }
  }
}

function frontal(cfg: RackConfig, o: OpcoesVista): string {
  const g = geometria(cfg);
  const tp = tiposDeModulo(cfg);
  const f = g.fileiras.find((x) => x.bloco === o.bloco) ?? g.fileiras[0];
  // H = a mais alta do bloco (um módulo ajustado pode ter colunas mais altas)
  const H = Math.max(cfg.dimensoes.altura, ...f.alturasQuadros);
  const L = f.comprimento;
  const fs = Math.max(L, H * 1.4) / 52;
  const pal = cfg.palete;
  let s = linha(-fs * 5, 0, L + fs * 5, 0, 'd-piso');

  for (const v of f.vaos) {
    const planos = planosDoVao(cfg, v);
    if (v.tipo !== 'normal') s += rect(v.x, -v.altura, v.largura, v.altura, v.tipo === 'tunel' ? 'd-fundo-tunel' : 'd-fundo-esp');
    // ajustes do módulo: tela de fundo, travamento em X
    if (v.ajuste?.tela) s += rect(v.x, -v.altura, v.largura, v.altura, `d-tela-mod d-tela-${v.ajuste.tela}`);
    if (v.ajuste?.travX) s += linha(v.x, -150, v.x + v.largura, -(v.altura - 150), 'd-trav-x') + linha(v.x, -(v.altura - 150), v.x + v.largura, -150, 'd-trav-x');
    if (pal.mostrar && v.paletes) {
      const bases = [...(pisoNoVao(cfg, v) ? [{ base: 0, id: 'piso' }] : []), ...planos.map((p) => ({ base: p.altura, id: p.id }))];
      const blocoId = cfg.layout.blocos[f.bloco]?.id ?? '';
      for (const { base, id } of bases) {
        // a carga de cada posição, como no 3D (trocas por bloco, módulo e nível)
        const tipo = cargaDaPosicao(cfg, blocoId, v.indice, id);
        if (tipo === 'vazio') continue;
        xsPaletes(cfg, v).forEach((px, k) => {
          s += desenharCarga(tipo === 'misto' ? (k % 2 ? 'sacaria' : 'caixas') : tipo, v.x + px + 30, -(base + pal.alturaCarga), pal.largura - 60, pal.alturaCarga - ALTURA_PALETE);
          s += rect(v.x + px, -(base + ALTURA_PALETE), pal.largura, ALTURA_PALETE, 'd-palete');
        });
      }
    }
    for (const p of planos) s += rect(v.x, -p.altura, v.largura, perfilLongarina(p.longarinaId).h, 'd-long');
    for (const p of planos) {
      const piso = pisoDaPosicao(cfg, cfg.layout.blocos[f.bloco].id, v.indice, p.id);
      if (piso) s += rect(v.x + 10, -p.altura - 70, v.largura - 20, 70, `d-piso-nivel d-piso-${piso}`);
    }
    if (v.tipo === 'tunel') s += cotaV(0, -cfg.layout.alturaTunel, v.x + v.largura / 2, `livre ${cfg.layout.alturaTunel}`, fs * 0.9);
    const rot = rotuloTipo(v);
    s += texto(v.x + v.largura / 2, -v.altura - fs * 0.6, `M${v.indice + 1}${rot ? ` ${rot}` : ''}`, Math.min(fs * 0.9, v.largura / 5), rot ? 'd-txt-tipo' : 'd-txt');
    s += texto(v.x + v.largura / 2, fs * 1.3, tp.codigoDe(f.bloco, v.indice), Math.min(fs * 0.85, v.largura / 4), 'd-txt-cod');
  }
  f.quadrosX.forEach((qx, q) => (s += rect(qx, -f.alturasQuadros[q], g.colB, f.alturasQuadros[q], 'd-col')));
  {
    const ac = acessorios(cfg);
    const bg = g.blocos[f.bloco];
    const zIni = f.z0 - 400;
    const zFim = f.z0 + cfg.dimensoes.profundidade + 400;
    const xs = new Set(ac.protetores.filter((p) => p.z > zIni && p.z < zFim && (p.z < f.z0 || p.z > f.z0 + cfg.dimensoes.profundidade)).map((p) => p.x));
    for (const x of xs) s += rect(x - (g.colB + 60) / 2, -400, g.colB + 60, 400, 'd-prot');
    // travamentos superiores nos corredores antes e depois deste bloco
    const anterior = g.blocos[f.bloco - 1];
    const zs = [bg.z0 + bg.prof + bg.corredorApos / 2, anterior ? bg.z0 - anterior.corredorApos / 2 : NaN];
    for (const t of ac.travSuperiores.filter((t) => zs.some((z) => Math.abs(t.z - z) < 1))) {
      const q = f.quadrosX.findIndex((qx) => Math.abs(qx + g.colB / 2 - t.x) < 1);
      const topo = q >= 0 ? f.alturasQuadros[q] : H;
      s += rect(t.x - 90, -topo - 120, 180, 120, 'd-trav-sup-marca');
    }
  }
  // área de clique por cima de tudo
  for (const v of f.vaos) s += rect(v.x, -v.altura, v.largura, v.altura, 'd-alvo', alvo(f.bloco, v, o));
  // e um alvo por nível: clicar num nível abre o menu do módulo já nele (para trocar a carga só dele)
  if (!o.selecionando)
    for (const v of f.vaos) {
      if (!v.paletes) continue;
      const planos = planosDoVao(cfg, v);
      const niveis = [...(pisoNoVao(cfg, v) ? [{ id: 'piso', base: 0, nome: 'piso' }] : []), ...planos.map((p) => ({ id: p.id, base: p.altura, nome: `nível ${planosBaseDoVao(cfg, v).indexOf(p) + 1}` }))];
      niveis.forEach((nv, k) => {
        const topo = k + 1 < niveis.length ? niveis[k + 1].base - perfilLongarina(planos[0]?.longarinaId ?? 'LC120').h : v.altura;
        const sel = o.sel && o.sel.bloco === f.bloco && o.sel.mod === v.indice && o.sel.nivel === nv.id;
        s += rect(
          v.x,
          -topo,
          v.largura,
          Math.max(1, topo - nv.base),
          'd-alvo d-alvo-nivel',
          ` data-bloco="${f.bloco}" data-mod="${v.indice}" data-nivel="${nv.id}" tabindex="-1" role="button" aria-label="Bloco ${f.bloco + 1}, módulo ${v.indice + 1}, ${nv.nome}: trocar a carga"${sel ? ' data-sel="1"' : ''}`,
        );
      });
    }

  planosDoBloco(cfg, f.bloco).forEach((p, i) => {
    s += linha(L + fs * 0.5, -p.altura, L + fs * 1.6, -p.altura, 'd-cota');
    s += texto(L + fs * 2, -p.altura + fs * 0.35, `N${i + 1}  +${p.altura}`, fs * 0.9, 'd-txt', 'start');
  });

  const ref = f.vaos.find((v) => v.tipo !== 'especial') ?? f.vaos[0];
  s += cotaV(0, -f.alturasQuadros[0], -fs * 2.5, `${f.alturasQuadros[0]}`, fs);
  // módulos com altura própria: cota de cada um em cima
  for (const v of f.vaos.filter((x) => x.altura !== cfg.dimensoes.altura)) s += texto(v.x + v.largura / 2, -v.altura - fs * 1.7, `h ${v.altura}`, Math.min(fs * 0.8, v.largura / 4), 'd-cota-txt');
  s += cotaH(ref.x, ref.x + ref.largura, fs * 3.4, `vão ${ref.largura}`, fs);
  for (const v of f.vaos.filter((x) => x.tipo === 'especial')) s += cotaH(v.x, v.x + v.largura, fs * 3.4, `${v.largura}`, fs);
  s += cotaH(0, L, fs * 5.8, `${f.modulos} módulo(s) — ${L}`, fs);
  return svg(-fs * 6, -H - fs * 3.5, L + fs * 16, H + fs * 11, s, cfg);
}

function lateral(cfg: RackConfig): string {
  const g = geometria(cfg);
  const { profundidade: prof } = cfg.dimensoes;
  // a fileira mais alta manda nas cotas (um módulo ajustado pode ter colunas mais altas)
  const H = Math.max(cfg.dimensoes.altura, ...g.fileiras.flatMap((f) => f.alturasQuadros));
  const W = g.larguraTotal;
  const fs = Math.max(W, H * 1.4) / 52;
  const pal = cfg.palete;
  const paineis = paineisTravamento(cfg);
  let s = linha(-fs * 5, 0, W + fs * 5, 0, 'd-piso');

  for (const f of g.fileiras) {
    const z = f.z0;
    // de lado aparece o quadro mais alto da fileira
    const Hf = Math.max(...f.alturasQuadros);
    const planosF = planosDoBloco(cfg, f.bloco);
    const niveis = [...(pal.usarPiso ? [0] : []), ...planosF.map((p) => p.altura)];
    if (pal.mostrar) {
      const zp = z + prof / 2 - pal.profundidade / 2;
      for (const base of niveis) {
        s += rect(zp + 30, -(base + pal.alturaCarga), pal.profundidade - 60, pal.alturaCarga - ALTURA_PALETE, 'd-carga');
        s += rect(zp, -(base + ALTURA_PALETE), pal.profundidade, ALTURA_PALETE, 'd-palete');
      }
    }
    // travamento
    const za = z + g.colD;
    const zb = z + prof - g.colD;
    const y0 = 150;
    const ph = (Hf - 300) / paineis;
    s += linha(za, -y0, zb, -y0, 'd-trav') + linha(za, -(Hf - 150), zb, -(Hf - 150), 'd-trav');
    for (let i = 0; i < paineis; i++) {
      const [a, b] = i % 2 === 0 ? [za, zb] : [zb, za];
      s += linha(a, -(y0 + i * ph), b, -(y0 + (i + 1) * ph), 'd-trav');
    }
    s += rect(z, -Hf, g.colD, Hf, 'd-col') + rect(z + prof - g.colD, -Hf, g.colD, Hf, 'd-col');
    for (const p of planosF) {
      const pl = perfilLongarina(p.longarinaId);
      s += rect(z, -p.altura, pl.b, pl.h, 'd-long') + rect(z + prof - pl.b, -p.altura, pl.b, pl.h, 'd-long');
    }
    if (f.dupla && f.primeiraDoBloco) {
      const nd = cfg.estrutura.distanciadoresAltura;
      for (let k = 0; k < nd; k++) {
        const y = -(Hf * (k + 0.5)) / nd;
        s += linha(z + prof, y, z + prof + cfg.layout.espacador, y, 'd-trav');
      }
    }
  }

  s += cotaV(0, -H, -fs * 2.5, `${H}`, fs);
  s += cotaH(0, prof, fs * 2.6, `${prof}`, fs);
  const dupla = g.blocos.find((b) => b.dupla);
  if (dupla) s += cotaH(dupla.z0 + prof, dupla.z0 + prof + cfg.layout.espacador, fs * 2.6, `${cfg.layout.espacador}`, fs);
  if (g.blocos.length > 1) s += cotaH(g.blocos[0].z0 + g.blocos[0].prof, g.blocos[1].z0, fs * 2.6, `corredor ${g.blocos[0].corredorApos}`, fs);
  s += cotaH(0, W, fs * 5.2, `largura total ${W}`, fs);
  cfg.planos.forEach((p, i) => {
    s += linha(W + fs * 0.5, -p.altura, W + fs * 1.6, -p.altura, 'd-cota');
    s += texto(W + fs * 2, -p.altura + fs * 0.35, `N${i + 1}  +${p.altura}`, fs * 0.9, 'd-txt', 'start');
  });
  return svg(-fs * 6, -H - fs * 3, W + fs * 16, H + fs * 10, s, cfg);
}

function planta(cfg: RackConfig, o: OpcoesVista): string {
  const g = geometria(cfg);
  const tp = tiposDeModulo(cfg);
  const { profundidade: prof } = cfg.dimensoes;
  const L = g.comprimento;
  const W = g.larguraTotal;
  const fs = Math.max(L, W * 1.4) / 52;
  let s = '';

  for (let b = 0; b < g.blocos.length - 1; b++) {
    const zc = g.blocos[b].z0 + g.blocos[b].prof;
    const larg = g.blocos[b].corredorApos;
    s += rect(0, zc, L, larg, 'd-corredor');
    s += texto(L / 2, zc + larg / 2 + fs * 0.35, `CORREDOR — ${larg} mm`, fs, 'd-corredor-txt');
  }

  g.fileiras.forEach((f, fi) => {
    for (const v of f.vaos) {
      const cls = v.tipo === 'tunel' ? 'd-mod d-mod-tunel' : v.tipo === 'especial' ? 'd-mod d-mod-esp' : 'd-mod';
      s += rect(v.x, f.z0, v.largura, prof, cls, alvo(f.bloco, v, o));
      const fm = Math.min(fs, v.largura / 4, prof / 2.5);
      const rot = rotuloTipo(v);
      s += texto(v.x + v.largura / 2, f.z0 + prof / 2 + (rot ? -fm * 0.15 : fm * 0.35), tp.codigoDe(f.bloco, v.indice) || `M${v.indice + 1}`, fm, 'd-mod-txt');
      if (rot) s += texto(v.x + v.largura / 2, f.z0 + prof / 2 + fm * 0.85, rot, fm * 0.75, 'd-txt-tipo');
    }
    for (const qx of f.quadrosX) {
      s += rect(qx, f.z0, g.colB, g.colD, 'd-col') + rect(qx, f.z0 + prof - g.colD, g.colB, g.colD, 'd-col');
      s += linha(qx + g.colB / 2, f.z0 + g.colD, qx + g.colB / 2, f.z0 + prof - g.colD, 'd-trav');
    }
    s += texto(-fs * 0.8, f.z0 + prof / 2 + fs * 0.35, `F${fi + 1}`, fs, 'd-txt', 'end');
  });

  const ac = acessorios(cfg);
  for (const b of [...ac.protetores, ...ac.guardRails]) s += rect(b.x - b.sx / 2, b.z - b.sz / 2, b.sx, b.sz, 'd-prot');
  for (const b of ac.travSuperiores) s += linha(b.x, b.z - b.sz / 2, b.x, b.z + b.sz / 2, 'd-trav-sup');
  for (const b of ac.telas) s += linha(b.x - b.sx / 2, b.z, b.x + b.sx / 2, b.z, 'd-tela');

  g.blocos.forEach((b, i) => {
    s += texto(b.comprimento + fs, b.z0 + b.prof / 2 + fs * 0.35, `Bloco ${i + 1} · ${b.dupla ? 'duplo' : 'simples'} · ${b.modulos} mód.`, fs * 0.9, 'd-txt', 'start');
  });

  const ref = g.fileiras[0].vaos.find((v) => v.tipo !== 'especial') ?? g.fileiras[0].vaos[0];
  s += cotaH(0, L, -fs * 1.8, `${L}`, fs);
  s += cotaH(ref.x, ref.x + ref.largura, W + fs * 2.6, `vão ${ref.largura}`, fs);
  s += cotaV(0, W, -fs * 4, `${W}`, fs);
  return svg(-fs * 7, -fs * 5, L + fs * 24, W + fs * 9.5, s, cfg);
}

/** Corpo do desenho de um tipo de módulo (frontal à esquerda, lateral à direita), a partir de x = 0. */
function corpoTipo(cfg: RackConfig, t: TipoDeModulo, fs: number, parte: ParteTipo = 'ambas'): { s: string; largura: number } {
  const g = geometria(cfg);
  const { profundidade: prof } = cfg.dimensoes;
  const H = t.altura;
  const pal = cfg.palete;
  const W = t.largura + 2 * g.colB;
  const comFrontal = parte !== 'lateral';
  const comLateral = parte !== 'frontal';
  const xl = comFrontal ? W + fs * 9 : 0; // início da lateral
  const bases = [...(t.piso ? [0] : []), ...t.planos.map((p) => p.altura)];
  const topo = topoDesenho(cfg);
  const vx = g.colB;
  const niveis = (x: number) =>
    t.planos.forEach((p, i) => {
      s += linha(x + fs * 0.4, -p.altura, x + fs * 1.4, -p.altura, 'd-cota');
      s += texto(x + fs * 1.7, -p.altura + fs * 0.35, `N${t.numerosNiveis[i]} +${p.altura}`, fs * 0.85, 'd-txt', 'start');
    });
  let s = '';
  if (comFrontal) s += corpoFrontal();
  if (comLateral) s += corpoLateral();
  if (!comFrontal) {
    s += cotaV(0, -H, -fs * 2.2, `${H}`, fs);
    niveis(prof);
  }
  const total = comLateral ? xl + prof : W + fs * 8;
  const meioCod = comFrontal ? W / 2 : prof / 2;
  s += texto(meioCod, -topo - fs * 2.6, t.codigo, fs * 2, 'd-txt-codigo');
  if (comFrontal) s += texto(W / 2, -topo - fs * 0.8, 'FRONTAL', fs * 0.75, 'd-txt');
  if (comLateral) s += texto(xl + prof / 2, -topo - fs * 0.8, 'LATERAL', fs * 0.75, 'd-txt');
  if (parte === 'ambas') {
    s += texto(total / 2, fs * 3.8, resumoTipo(t), fs * 0.85, 'd-txt');
    s += texto(total / 2, fs * 5.1, `${t.quantidade} un. · ${t.iniciais} inicial(is) + ${t.continuacoes} continuação · ${t.posicoesPorModulo} posições/módulo`, fs * 0.85, 'd-cota-txt');
  }
  return { s, largura: comLateral && !comFrontal ? prof + fs * 8 : total };

  function corpoFrontal(): string {
  let s = linha(-fs * 1.5, 0, W + fs * 1.5, 0, 'd-piso');
  if (t.tipo !== 'normal') s += rect(vx, -H, t.largura, H, t.tipo === 'tunel' ? 'd-fundo-tunel' : 'd-fundo-esp');
  if (pal.mostrar && t.paletes)
    for (const base of bases)
      for (const px of xsPaletes(cfg, t.exemplo)) {
        s += rect(vx + px + 30, -(base + pal.alturaCarga), pal.largura - 60, pal.alturaCarga - ALTURA_PALETE, 'd-carga');
        s += rect(vx + px, -(base + ALTURA_PALETE), pal.largura, ALTURA_PALETE, 'd-palete');
      }
  for (const p of t.planos) s += rect(vx, -p.altura, t.largura, perfilLongarina(p.longarinaId).h, 'd-long');
  // acessórios do tipo: piso de cada nível, tela e travamento em X no fundo
  t.planos.forEach((p, k) => {
    if (t.pisos[k]) s += rect(vx + 10, -p.altura - 70, t.largura - 20, 70, `d-piso-nivel d-piso-${t.pisos[k]}`);
  });
  if (t.tela) s += rect(vx, -H, t.largura, H, `d-tela-mod d-tela-${t.tela}`);
  if (t.travX) s += linha(vx, -150, vx + t.largura, -(H - 150), 'd-trav-x') + linha(vx, -(H - 150), vx + t.largura, -150, 'd-trav-x');
  s += rect(0, -H, g.colB, H, 'd-col') + rect(W - g.colB, -H, g.colB, H, 'd-col');
  if (t.protetor ?? cfg.checklist.protetorGuardRail) s += rect(-30, -400, g.colB + 60, 400, 'd-prot') + rect(W - g.colB - 30, -400, g.colB + 60, 400, 'd-prot');
  if (t.travSuperior) s += rect(g.colB / 2 - 90, -H - 120, 180, 120, 'd-trav-sup-marca') + rect(W - g.colB / 2 - 90, -H - 120, 180, 120, 'd-trav-sup-marca');
  if (t.tipo === 'tunel') s += cotaV(0, -cfg.layout.alturaTunel, vx + t.largura / 2, `livre ${cfg.layout.alturaTunel}`, fs * 0.9);
  s += cotaV(0, -H, -fs * 2.2, `${H}`, fs);
  s += cotaH(vx, vx + t.largura, fs * 1.6, `vão ${t.largura}`, fs);
  // cotas dos níveis à direita da frontal
  t.planos.forEach((p, i) => {
    s += linha(W + fs * 0.4, -p.altura, W + fs * 1.4, -p.altura, 'd-cota');
    s += texto(W + fs * 1.7, -p.altura + fs * 0.35, `N${t.numerosNiveis[i]} +${p.altura}`, fs * 0.85, 'd-txt', 'start');
  });
  return s;
  }

  function corpoLateral(): string {
  let s = linha(xl - fs * 1.5, 0, xl + prof + fs * 1.5, 0, 'd-piso');
  if (pal.mostrar && t.paletes) {
    const zp = xl + prof / 2 - pal.profundidade / 2;
    for (const base of bases) {
      s += rect(zp + 30, -(base + pal.alturaCarga), pal.profundidade - 60, pal.alturaCarga - ALTURA_PALETE, 'd-carga');
      s += rect(zp, -(base + ALTURA_PALETE), pal.profundidade, ALTURA_PALETE, 'd-palete');
    }
  }
  const za = xl + g.colD;
  const zb = xl + prof - g.colD;
  const paineis = paineisTravamento(cfg);
  const ph = (H - 300) / paineis;
  s += linha(za, -150, zb, -150, 'd-trav') + linha(za, -(H - 150), zb, -(H - 150), 'd-trav');
  for (let i = 0; i < paineis; i++) {
    const [a, b] = i % 2 === 0 ? [za, zb] : [zb, za];
    s += linha(a, -(150 + i * ph), b, -(150 + (i + 1) * ph), 'd-trav');
  }
  s += rect(xl, -H, g.colD, H, 'd-col') + rect(xl + prof - g.colD, -H, g.colD, H, 'd-col');
  for (const p of t.planos) {
    const pl = perfilLongarina(p.longarinaId);
    s += rect(xl, -p.altura, pl.b, pl.h, 'd-long') + rect(xl + prof - pl.b, -p.altura, pl.b, pl.h, 'd-long');
  }
  s += cotaH(xl, xl + prof, fs * 1.6, `${prof}`, fs);
  return s;
  }
}

/** Ponto mais alto dos desenhos dos tipos: a coluna ou o topo da carga do último nível. */
function topoDesenho(cfg: RackConfig): number {
  const alturas = [...cfg.planos, ...cfg.conjuntos.flatMap((k) => k.planos)].map((p) => p.altura);
  return Math.max(cfg.dimensoes.altura, ...cfg.ajustes.map((a) => a.altura ?? 0), (cfg.palete.mostrar ? Math.max(0, ...alturas) + cfg.palete.alturaCarga : 0));
}

/** Tipos de módulo lado a lado (todos, ou só os códigos pedidos), com frontal e lateral de cada um. */
function modulos(cfg: RackConfig, codigos?: string[], parte: ParteTipo = 'ambas'): string {
  const H = cfg.dimensoes.altura;
  const fs = H / (parte === 'ambas' ? 34 : 30);
  const tipos = tiposDeModulo(cfg).tipos.filter((t) => !codigos || codigos.includes(t.codigo));
  let x = 0;
  let s = '';
  const topo = topoDesenho(cfg);
  for (const t of tipos) {
    const c = corpoTipo(cfg, t, fs, parte);
    // área clicável do tipo (abre o menu do tipo: ver só ele, selecionar todos, trocar para outro tipo)
    const alvo = `<rect class="d-alvo d-alvo-tipo" x="${n(-fs * 3)}" y="${n(-topo - fs * 4.4)}" width="${n(c.largura + fs * 5)}" height="${n(topo + fs * (parte === 'ambas' ? 10.6 : 7.6))}" pointer-events="all"><title>${t.codigo}: clique para ver as opções do tipo</title></rect>`;
    s += `<g transform="translate(${n(x)} 0)" data-tipo="${t.codigo}" class="d-tipo-grupo" tabindex="0" role="button" aria-label="Tipo ${t.codigo}: opções">${alvo}${c.s}</g>`;
    x += c.largura + fs * 8;
  }
  return svg(-fs * 4, -topo - fs * 4.6, Math.max(x - fs * 4, fs * 10), topo + fs * (parte === 'ambas' ? 11 : 8), s, cfg);
}

/** SVG de um só tipo de módulo (frontal + lateral, ou só uma delas). */
export function desenhoTipo(cfg: RackConfig, codigo: string, parte: ParteTipo = 'ambas'): string {
  return modulos(cfg, [codigo], parte);
}

/** Tabela HTML das peças de um tipo (inicial, continuação e total no projeto). */
export function tabelaPecasTipo(cfg: RackConfig, t: TipoDeModulo): string {
  const { pecas, pesoContinuacaoKg } = pecasDoTipo(cfg, t);
  const fmt = (v: number) => v.toLocaleString('pt-BR');
  const linhas = pecas
    .map((p) => `<tr><td>${p.item}</td><td>${p.descricao}</td><td class="num">${fmt(p.inicial)}</td><td class="num">${fmt(p.continuacao)}</td><td class="num"><b>${fmt(p.total)}</b></td></tr>`)
    .join('');
  return `<table class="rc-tabela rc-pecas-tipo"><thead><tr><th>Peça</th><th>Especificação</th><th class="num">Inicial</th><th class="num">Contin.</th><th class="num">Total</th></tr></thead><tbody>${linhas}</tbody></table><small class="rc-pecas-peso">Aço de um módulo de continuação ≈ ${fmt(pesoContinuacaoKg)} kg (colunas e longarinas). Travessas, diagonais e acessórios estão nos quantitativos.</small>`;
}

/** Botões "No 3D" de um tipo de módulo: destacar, mostrar só ele e levar a câmera até ele */
function botoes3d(codigo: string, foco: OpcoesVista['foco']): string {
  // `codigo` pode ser vários (A01,A02): fica ligado quando o foco é exatamente esse grupo
  const ativo = !!foco && [...foco.codigos].sort().join(',') === codigo.split(',').sort().join(',');
  const b = (acao: string, texto: string, ligado: boolean, dica: string) =>
    `<button type="button" class="rc-btn rc-btn-mini${ligado ? ' primario' : ''}" data-foco="${codigo}:${acao}" aria-pressed="${ligado}" title="${dica}">${texto}</button>`;
  return `<div class="rc-tipo-3d-linha"><span>No 3D</span>${b('destacar', 'Destacar', ativo && !foco!.isolar, 'Caixa e contorno nos módulos deste tipo, na vista 3D')}${b('isolar', 'Só eles', ativo && foco!.isolar, 'Esconde o resto da estrutura na vista 3D')}${b('ir', 'Levar até eles', false, 'Abre a vista 3D com a câmera nos módulos deste tipo')}</div>`;
}

/** O tipo pedido existe no projeto? */
const tipoValido = (cfg: RackConfig, codigo: string | null | undefined): codigo is string => !!codigo && tiposDeModulo(cfg).tipos.some((t) => t.codigo === codigo);

/**
 * Códigos que a vista mostra: "A01" (um tipo), "A*" (todos os A, lado a lado), "*" (todos os tipos);
 * null = a vista normal (bloco ou estrutura).
 */
export function codigosDaVista(cfg: RackConfig, tipo: string | null | undefined): string[] | null {
  if (!tipo) return null;
  const tipos = tiposDeModulo(cfg).tipos;
  const r = tipo === '*' ? tipos : tipo.endsWith('*') ? tipos.filter((t) => t.letra === tipo.slice(0, -1)) : tipos.filter((t) => t.codigo === tipo);
  return r.length ? r.map((t) => t.codigo) : null;
}

/** Nome do que a vista mostra (para o arquivo e o título) */
export const nomeDaSelecaoTipo = (tipo: string): string => (tipo === '*' ? 'todos os tipos' : tipo.endsWith('*') ? `tipos ${tipo.slice(0, -1)}` : tipo);

/** Desenho SVG puro de uma vista (sem o cabeçalho HTML). */
export function desenhoVista(vista: Vista2D, cfg: RackConfig, o: OpcoesVista): string {
  const codigos = vista === 'frontal' || vista === 'lateral' ? codigosDaVista(cfg, o.tipo) : null;
  if (codigos) return modulos(cfg, codigos, vista as ParteTipo);
  return vista === 'frontal' ? frontal(cfg, o) : vista === 'lateral' ? lateral(cfg) : vista === 'modulos' ? modulos(cfg) : planta(cfg, o);
}

// Estilo claro embutido no SVG exportado / impresso (fora do app não há folha de estilos).
const ESTILO_CLARO =
  'text{font-family:"Segoe UI",Arial,sans-serif}*{vector-effect:non-scaling-stroke}' +
  '.d-col{fill:var(--c-col);stroke:rgba(0,0,0,.45);stroke-width:1}.d-long{fill:var(--c-long);stroke:rgba(0,0,0,.45);stroke-width:1}' +
  '.d-trav{stroke:#667085;stroke-width:1.2}.d-carga{fill:var(--c-carga);fill-opacity:.3;stroke:#8a6d3b;stroke-opacity:.6;stroke-width:1}' +
  '.d-palete{fill:#9a7448;fill-opacity:.7}.d-piso{stroke:#444;stroke-width:2}.d-cota{stroke:#b3261e;stroke-width:1}.d-cota-txt{fill:#b3261e}' +
  '.d-txt,.d-mod-txt{fill:#222}.d-mod{fill:#f3f4f6;stroke:var(--c-long);stroke-width:1.5}.d-mod-tunel{fill:#ffe9a8;stroke:#b58900}' +
  '.d-mod-esp{fill:#cfeefc;stroke:#1b7fa8}.d-corredor{fill:#fafafa;stroke:#bbb;stroke-width:1;stroke-dasharray:6 5}' +
  '.d-corredor-txt{fill:#888;letter-spacing:.08em}.d-alvo{fill:none}.d-fundo-tunel{fill:#fff3c4}.d-fundo-esp{fill:#e2f5fd}' +
  '.d-txt-tipo{fill:#8a5a00;font-weight:700}.d-prot{fill:#e0a800}.d-trav-sup{stroke:#667085;stroke-width:1;stroke-dasharray:4 3}.d-tela{stroke:#1b7fa8;stroke-width:2;stroke-dasharray:2 3}' +
  '.d-txt-cod{fill:#1d4ed8;font-weight:700}.d-txt-codigo{fill:#1d4ed8;font-weight:800}' +
  '.d-carga-junta{stroke:rgba(0,0,0,.35);stroke-width:1}.d-carga-saco{fill:#e8dcc0;stroke:#a08a5a;stroke-width:1}.d-carga-tambor{fill:#2f6fd6;fill-opacity:.6;stroke:#1d4ed8;stroke-width:1}' +
  '.d-carga-aro{stroke:rgba(255,255,255,.6);stroke-width:1.5}.d-carga-ibc{fill:#f3f4f6;stroke:#9ca3af;stroke-width:1.2}.d-carga-grade{stroke:#9ca3af;stroke-width:1}' +
  '.d-carga-bobina{fill:#7b8494;stroke:#374151;stroke-width:1.2}.d-carga-miolo{fill:#111827;fill-opacity:.6}' +
  '.d-pista{stroke:var(--c-long);stroke-width:3}.d-trav-x{stroke:#667085;stroke-width:1.5}.d-tela-mod{fill:#a9c1d6;fill-opacity:.25;stroke:#1b7fa8;stroke-dasharray:3 3}' +
  '.d-trav-sup-marca{fill:#667085}.d-piso-aramado{fill:#cbd5e1;stroke:#64748b}.d-piso-metalico{fill:#94a3b8;stroke:#475569}.d-piso-osb{fill:#d4a373;stroke:#8a5a2b}';

/** SVG independente de um tipo de módulo (frontal + lateral), para imprimir. */
export function desenhoTipoAutonomo(cfg: RackConfig, codigo: string): string {
  const desenho = desenhoTipo(cfg, codigo);
  const vb = (desenho.match(/viewBox="([^"]+)"/)?.[1] ?? '0 0 100 100').split(' ').map(Number);
  const fim = desenho.indexOf('>') + 1;
  return desenho.slice(0, fim) + `<style>${ESTILO_CLARO}</style><rect x="${vb[0]}" y="${vb[1]}" width="${vb[2]}" height="${vb[3]}" fill="#fff"/>` + desenho.slice(fim);
}

/** Qualquer desenho SVG do configurador com fundo branco e os estilos embutidos (para imprimir ou baixar). */
export function svgComEstilo(desenho: string): string {
  const vb = (desenho.match(/viewBox="([^"]+)"/)?.[1] ?? '0 0 100 100').split(' ').map(Number);
  const fim = desenho.indexOf('>') + 1;
  return desenho.slice(0, fim) + `<style>${ESTILO_CLARO}</style><rect x="${vb[0]}" y="${vb[1]}" width="${vb[2]}" height="${vb[3]}" fill="#fff"/>` + desenho.slice(fim);
}

/** SVG independente (fundo branco e estilos embutidos), para baixar ou imprimir. */
export function svgAutonomo(vista: Vista2D, cfg: RackConfig, bloco = 0, tipo: string | null = null): string {
  const desenho = desenhoVista(vista, cfg, { bloco, sel: null, tipo });
  const vb = (desenho.match(/viewBox="([^"]+)"/)?.[1] ?? '0 0 100 100').split(' ').map(Number);
  const fim = desenho.indexOf('>') + 1;
  return (
    desenho.slice(0, fim) +
    `<style>${ESTILO_CLARO}</style><rect x="${vb[0]}" y="${vb[1]}" width="${vb[2]}" height="${vb[3]}" fill="#fff"/>` +
    desenho.slice(fim)
  );
}

const TITULOS: Record<Vista2D, string> = {
  frontal: 'Vista frontal',
  lateral: 'Vista lateral',
  planta: 'Planta baixa',
  modulos: 'Tipos de módulo',
};

/** HTML completo da vista (cabeçalho com totais + desenho SVG). */
export function renderVista(vista: Vista2D, cfg: RackConfig, o: OpcoesVista): string {
  const q = quantitativos(cfg);
  const extras = [q.tuneis ? `Túneis <b>${q.tuneis}</b>` : '', q.especiais ? `Especiais <b>${q.especiais}</b>` : ''].filter(Boolean);
  let fichas: string[];
  let dica = '';
  if (vista === 'planta') {
    fichas = [`Fileiras <b>${q.fileiras}</b>`, `Blocos <b>${cfg.layout.blocos.length}</b>`, `Total de módulos <b>${q.modulosTotal}</b>`, `Posições-palete <b>${q.posicoesPalete}</b>`, ...extras];
    dica = 'Clique em um módulo para mudar o tipo (normal, túnel ou especial).';
  } else if (vista === 'modulos') {
    const tipos = tiposDeModulo(cfg).tipos;
    fichas = [`Tipos <b>${tipos.length}</b>`, `Módulos <b>${tipos.reduce((s, t) => s + t.quantidade, 0)}</b>`];
    dica = 'Cada variação de vão ou de níveis vira um tipo; a planta baixa mostra o código de cada módulo';
    const cartoes = tipos
      .map(
        (t) =>
          `<figure class="rc-tipo-mod"><figcaption><b>${t.codigo}</b> <span>${resumoTipo(t)}</span><small>${t.quantidade} un. (${t.iniciais} inicial(is) + ${t.continuacoes} continuação) · bloco(s) ${t.blocos.map((b) => b + 1).join(', ')}</small></figcaption>${botoes3d(t.codigo, o.foco)}${desenhoTipo(cfg, t.codigo)}<details class="rc-pecas"><summary>Peças do ${t.codigo}</summary>${tabelaPecasTipo(cfg, t)}</details></figure>`,
      )
      .join('');
    return `<div class="rc-v2d-topo"><h2>${TITULOS[vista]}</h2><div class="rc-fichas">${fichas.map((f) => `<span>${f}</span>`).join('')}</div><small>${dica} · cotas em mm</small><button type="button" class="rc-btn rc-btn-mini" data-baixar-svg title="Baixa todos os tipos num arquivo SVG">Baixar SVG</button></div><div class="rc-v2d-tipos">${cartoes}</div>`;
  } else if ((vista === 'frontal' || vista === 'lateral') && tipoValido(cfg, o.tipo)) {
    const t = tiposDeModulo(cfg).tipos.find((x) => x.codigo === o.tipo)!;
    fichas = [`Tipo <b>${t.codigo}</b>`, `Quantidade <b>${t.quantidade}</b>`, `Vão <b>${t.largura} mm</b>`, `Níveis <b>${t.planos.length}${t.piso ? ' + piso' : ''}</b>`];
    dica = `${resumoTipo(t)}. Clique no desenho para selecionar todos os ${t.codigo} ou trocá-los para outro tipo`;
  } else if ((vista === 'frontal' || vista === 'lateral') && codigosDaVista(cfg, o.tipo)) {
    const cods = codigosDaVista(cfg, o.tipo)!;
    const ts = tiposDeModulo(cfg).tipos.filter((x) => cods.includes(x.codigo));
    fichas = [`Tipos <b>${ts.length}</b>`, `Módulos <b>${ts.reduce((q, x) => q + x.quantidade, 0)}</b>`];
    dica = 'Lado a lado para comparar. Clique num tipo para ver só ele, selecionar todos os módulos dele ou trocá-los para outro tipo';
  } else if (vista === 'frontal') {
    const b = cfg.layout.blocos[o.bloco] ?? cfg.layout.blocos[0];
    fichas = [`Módulos <b>${b.modulos}</b>`, `Níveis <b>${cfg.planos.length}</b>`, `Vão <b>${cfg.dimensoes.vao} mm</b>`];
    dica = 'Clique em um módulo para mudar o tipo.';
  } else {
    fichas = [
      `Blocos <b>${cfg.layout.blocos.length}</b>`,
      `Simples <b>${cfg.layout.blocos.filter((b) => b.tipo === 'simples').length}</b>`,
      `Duplos <b>${cfg.layout.blocos.filter((b) => b.tipo === 'dupla').length}</b>`,
      `Profundidade <b>${cfg.dimensoes.profundidade} mm</b>`,
    ];
  }
  // o que mostrar: o bloco (frontal) ou o conjunto (lateral), ou um tipo de módulo sozinho
  const tiposProj = tiposDeModulo(cfg).tipos;
  const comTipo = !!codigosDaVista(cfg, o.tipo);
  const opcoesBloco =
    vista === 'frontal'
      ? cfg.layout.blocos.map((_, i) => `<option value="b:${i}"${!comTipo && i === o.bloco ? ' selected' : ''}>Bloco ${i + 1}</option>`).join('')
      : `<option value="b:"${comTipo ? '' : ' selected'}>Todos os blocos</option>`;
  const opcoesTipo = tiposProj.map((t) => `<option value="t:${t.codigo}"${comTipo && t.codigo === o.tipo ? ' selected' : ''}>${t.codigo} — ${resumoTipo(t)}</option>`).join('');
  const letras = [...new Set(tiposProj.map((t) => t.letra))];
  const opcoesGrupo =
    `<option value="t:*"${o.tipo === '*' && comTipo ? ' selected' : ''}>Todos os tipos lado a lado (${tiposProj.length})</option>` +
    letras
      .map((l) => {
        const ts = tiposProj.filter((t) => t.letra === l);
        return `<option value="t:${l}*"${o.tipo === `${l}*` && comTipo ? ' selected' : ''}>Todos os ${l} (${ts.length === 1 ? ts[0].codigo : `${ts[0].codigo} a ${ts[ts.length - 1].codigo}`}) · ${ts[0].semCarga ? 'vão livre' : ts[0].tipo === 'tunel' ? 'túnel' : ts[0].tipo === 'especial' ? 'especial' : 'normais'}, vão ${ts[0].largura.toLocaleString('pt-BR')}</option>`;
      })
      .join('');
  const seletor =
    vista === 'frontal' || vista === 'lateral'
      ? `<label class="rc-v2d-sel"><span>Mostrar</span><select data-ver-sel aria-label="O que mostrar nesta vista"><optgroup label="${vista === 'frontal' ? 'Bloco inteiro' : 'Estrutura'}">${opcoesBloco}</optgroup><optgroup label="Tipos lado a lado">${opcoesGrupo}</optgroup><optgroup label="Um tipo de módulo">${opcoesTipo}</optgroup></select></label>`
      : '';
  const desenho = desenhoVista(vista, cfg, o);
  const varios =
    vista === 'planta' || (vista === 'frontal' && !comTipo)
      ? `<button type="button" class="rc-btn rc-btn-mini${o.selecionando ? ' primario' : ''}" data-selecionar-varios aria-pressed="${!!o.selecionando}" title="Marca vários módulos para mudar tipo, vão ou níveis de uma vez (no computador também dá com Shift ou Ctrl + clique)">${o.selecionando ? '✓ Selecionando' : '☐ Selecionar vários'}${o.varios?.length ? ` (${o.varios.length})` : ''}</button>`
      : '';
  return `<div class="rc-v2d-topo"><h2>${TITULOS[vista]}</h2>${seletor}${varios}${(vista === 'frontal' || vista === 'lateral') && comTipo ? botoes3d(codigosDaVista(cfg, o.tipo)!.join(','), o.foco) : ''}<div class="rc-fichas">${fichas
    .map((f) => `<span>${f}</span>`)
    .join('')}</div><small>${dica ? `${dica} · ` : ''}cotas em mm</small><button type="button" class="rc-btn rc-btn-mini" data-baixar-svg title="Baixa esta vista como arquivo SVG (abre no navegador, Inkscape, CorelDRAW, Illustrator)">Baixar SVG</button></div><div class="rc-v2d-desenho">${desenho}</div>`;
}
