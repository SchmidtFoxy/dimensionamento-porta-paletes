// DXF a partir dos desenhos 2D do configurador (SVG gerado aqui mesmo): retângulos, linhas, círculos e
// textos, com os grupos girados ou deslocados (<g transform>), cada classe numa camada. Serve para qualquer
// produto: as vistas viram uma folha de CAD lado a lado (planta, frontal, lateral). Unidade: milímetro.

const COR: Record<string, number> = { COLUNAS: 1, LONGARINAS: 30, CARGAS: 42, TRAVAMENTO: 8, ACESSORIOS: 2, COTAS: 1, TEXTOS: 7, PISO: 9, CONTORNO: 5 };

/** Camada pela classe do elemento */
function camadaDe(cls: string, texto: boolean): string {
  if (/d-cota/.test(cls)) return 'COTAS';
  if (texto) return 'TEXTOS';
  if (/d-col/.test(cls)) return 'COLUNAS';
  if (/d-long|d-pista/.test(cls)) return 'LONGARINAS';
  if (/d-carga|d-palete/.test(cls)) return 'CARGAS';
  if (/d-trav/.test(cls)) return 'TRAVAMENTO';
  if (/d-prot|d-fundo|d-tela|d-piso-nivel/.test(cls)) return 'ACESSORIOS';
  if (/d-piso/.test(cls)) return 'PISO';
  return 'CONTORNO';
}

type Matriz = [number, number, number, number, number, number]; // a b c d e f (como no SVG)
const ID: Matriz = [1, 0, 0, 1, 0, 0];
const mult = (m: Matriz, n: Matriz): Matriz => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const aplicar = (m: Matriz, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** transform="translate(x y) rotate(a cx cy)" → matriz */
function matrizDe(t: string | undefined): Matriz {
  if (!t) return ID;
  let m: Matriz = ID;
  for (const [, op, args] of t.matchAll(/(translate|rotate|scale)\(([^)]*)\)/g)) {
    const v = args.split(/[ ,]+/).filter(Boolean).map(Number);
    if (op === 'translate') m = mult(m, [1, 0, 0, 1, v[0] ?? 0, v[1] ?? 0]);
    else if (op === 'scale') m = mult(m, [v[0] ?? 1, 0, 0, v[1] ?? v[0] ?? 1, 0, 0]);
    else {
      const a = ((v[0] ?? 0) * Math.PI) / 180;
      const [cx, cy] = [v[1] ?? 0, v[2] ?? 0];
      m = mult(m, [1, 0, 0, 1, cx, cy]);
      m = mult(m, [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0]);
      m = mult(m, [1, 0, 0, 1, -cx, -cy]);
    }
  }
  return m;
}

const attr = (tag: string, nome: string): string | undefined => new RegExp(`\\s${nome}="([^"]*)"`).exec(tag)?.[1];
const num = (v: string | undefined) => (v === undefined ? 0 : Number(v));
const textoDxf = (t: string) => [...t].map((ch) => (ch.charCodeAt(0) < 128 ? ch : `\\U+${ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`)).join('');
const desescapar = (t: string) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

export interface FolhaDxf {
  /** Entidades DXF já em texto (pares código/valor) */
  sai: string[];
}

/** Escreve as entidades de um SVG do configurador na folha, deslocadas de (dx, dy) e com Y para cima. */
export function svgParaDxf(svg: string, dx: number, dy: number, sai: string[]): void {
  const par = (c: number, v: string | number) => sai.push(String(c), typeof v === 'number' ? (Math.round(v * 10) / 10).toString() : v);
  const pt = (m: Matriz, x: number, y: number): [number, number] => {
    const [X, Y] = aplicar(m, x, y);
    return [X + dx, -Y + dy];
  };
  const pilha: Matriz[] = [ID];
  const re = /<(\/?)(g|rect|line|circle|text)\b([^>]*?)(\/?)>([^<]*)/g;
  for (const [, fecha, nome, resto, auto, conteudo] of svg.matchAll(re)) {
    const m = pilha[pilha.length - 1];
    if (nome === 'g') {
      if (fecha) pilha.pop();
      else if (!auto) pilha.push(mult(m, matrizDe(attr(resto, 'transform'))));
      continue;
    }
    if (fecha) continue;
    const cls = attr(resto, 'class') ?? '';
    const local = mult(m, matrizDe(attr(resto, 'transform')));
    if (nome === 'rect') {
      const x = num(attr(resto, 'x'));
      const y = num(attr(resto, 'y'));
      const w = num(attr(resto, 'width'));
      const hh = num(attr(resto, 'height'));
      if (w <= 0 || hh <= 0 || /d-alvo/.test(cls)) continue;
      const camada = camadaDe(cls, false);
      par(0, 'POLYLINE');
      par(8, camada);
      par(62, COR[camada]);
      par(66, 1);
      par(70, 1);
      for (const [px, py] of [[x, y], [x + w, y], [x + w, y + hh], [x, y + hh]]) {
        const [X, Y] = pt(local, px, py);
        par(0, 'VERTEX');
        par(8, camada);
        par(10, X);
        par(20, Y);
        par(30, 0);
      }
      par(0, 'SEQEND');
      par(8, camada);
    } else if (nome === 'line') {
      const camada = camadaDe(cls, false);
      const [X1, Y1] = pt(local, num(attr(resto, 'x1')), num(attr(resto, 'y1')));
      const [X2, Y2] = pt(local, num(attr(resto, 'x2')), num(attr(resto, 'y2')));
      par(0, 'LINE');
      par(8, camada);
      par(62, COR[camada]);
      par(10, X1);
      par(20, Y1);
      par(30, 0);
      par(11, X2);
      par(21, Y2);
      par(31, 0);
    } else if (nome === 'circle') {
      const camada = camadaDe(cls, false);
      const [X, Y] = pt(local, num(attr(resto, 'cx')), num(attr(resto, 'cy')));
      par(0, 'CIRCLE');
      par(8, camada);
      par(62, COR[camada]);
      par(10, X);
      par(20, Y);
      par(30, 0);
      par(40, num(attr(resto, 'r')));
    } else if (nome === 'text') {
      const t = desescapar(conteudo.trim());
      if (!t) continue;
      const camada = camadaDe(cls, true);
      const [X, Y] = pt(local, num(attr(resto, 'x')), num(attr(resto, 'y')));
      const ang = (-Math.atan2(local[1], local[0]) * 180) / Math.PI;
      const ancora = attr(resto, 'text-anchor') ?? 'start';
      par(0, 'TEXT');
      par(8, camada);
      par(62, COR[camada]);
      par(10, X);
      par(20, Y);
      par(30, 0);
      par(40, num(attr(resto, 'font-size')) * 0.8);
      par(1, textoDxf(t));
      if (Math.abs(ang) > 0.01) par(50, ang);
      if (ancora !== 'start') {
        par(72, ancora === 'middle' ? 1 : 2);
        par(11, X);
        par(21, Y);
        par(31, 0);
      }
    }
  }
}

/** Folha DXF (R12) com vários desenhos SVG lado a lado, cada um com o título embaixo. */
export function dxfDeDesenhos(desenhos: { titulo: string; svg: string }[], tituloFolha: string): string {
  const sai: string[] = [];
  const par = (c: number, v: string | number) => sai.push(String(c), typeof v === 'number' ? (Math.round(v * 10) / 10).toString() : v);
  par(0, 'SECTION');
  par(2, 'HEADER');
  par(9, '$ACADVER');
  par(1, 'AC1009');
  par(0, 'ENDSEC');
  par(0, 'SECTION');
  par(2, 'ENTITIES');
  let x = 0;
  let base = 0;
  for (const d of desenhos) {
    const vb = (attr(d.svg.slice(0, d.svg.indexOf('>')), 'viewBox') ?? '0 0 1000 1000').split(' ').map(Number);
    // encosta a borda esquerda do viewBox em x e a de baixo em 0
    const dx = x - vb[0];
    const dy = vb[1] + vb[3];
    svgParaDxf(d.svg, dx, dy, sai);
    const alt = Math.max(150, vb[3] / 40);
    par(0, 'TEXT');
    par(8, 'TEXTOS');
    par(62, COR.TEXTOS);
    par(10, x);
    par(20, -alt * 2);
    par(30, 0);
    par(40, alt);
    par(1, textoDxf(d.titulo));
    x += vb[2] + Math.max(2000, vb[2] * 0.15);
    base = Math.max(base, alt);
  }
  par(0, 'TEXT');
  par(8, 'TEXTOS');
  par(62, COR.TEXTOS);
  par(10, 0);
  par(20, -base * 5);
  par(30, 0);
  par(40, base * 1.4);
  par(1, textoDxf(`${tituloFolha} (medidas em mm)`));
  par(0, 'ENDSEC');
  par(0, 'EOF');
  return sai.join('\r\n') + '\r\n';
}
