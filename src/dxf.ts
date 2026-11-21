// Leitor simples de DXF (texto) para usar a planta do cliente como fundo no calculador.
// Lê LINE, LWPOLYLINE, POLYLINE/VERTEX, CIRCLE e ARC da seção ENTITIES e devolve uma imagem SVG.
// Não lê blocos (INSERT), hachuras nem textos: é só o suficiente para enxergar paredes e pilares.

export interface PlantaDxf {
  /** Imagem SVG (data URL) com o desenho em traço preto sobre fundo branco */
  url: string;
  w: number;
  h: number;
  /** Margem em pixels em volta do desenho */
  margem: number;
  /** Pixels da imagem por unidade de desenho do DXF */
  pxPorUnidade: number;
  entidades: number;
}

const MAX_ENTIDADES = 40000;
const LADO_MAIOR = 2400; // tamanho em pixels do lado maior da imagem gerada

export function lerDxf(texto: string): PlantaDxf | null {
  const linhas = texto.split(/\r?\n/);
  // pares (código, valor)
  const pares: [number, string][] = [];
  for (let i = 0; i + 1 < linhas.length; i += 2) {
    const codigo = parseInt(linhas[i].trim(), 10);
    if (Number.isNaN(codigo)) return null;
    pares.push([codigo, linhas[i + 1].trim()]);
  }
  const ini = pares.findIndex(([c, v], i) => c === 2 && v === 'ENTITIES' && pares[i - 1]?.[1] === 'SECTION');
  if (ini < 0) return null;

  const caminhos: string[] = [];
  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity];
  const ver = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  };
  // pontos acumulados como [x, y] em unidades do desenho; convertidos para pixels no fim
  const formas: { pts: [number, number][]; fechada: boolean }[] = [];
  const arcos: { cx: number; cy: number; r: number; a0: number; a1: number }[] = [];

  let i = ini + 1;
  let polilinha: { pts: [number, number][]; fechada: boolean } | null = null;
  while (i < pares.length && formas.length + arcos.length < MAX_ENTIDADES) {
    const [codigo, tipo] = pares[i];
    if (codigo !== 0) {
      i++;
      continue;
    }
    if (tipo === 'ENDSEC') break;
    // campos da entidade: até o próximo código 0
    const campos: [number, string][] = [];
    i++;
    while (i < pares.length && pares[i][0] !== 0) campos.push(pares[i++]);
    const num = (c: number) => parseFloat(campos.find(([k]) => k === c)?.[1] ?? 'NaN');
    const todos = (c: number) => campos.filter(([k]) => k === c).map(([, v]) => parseFloat(v));

    if (tipo === 'LINE') {
      formas.push({ pts: [[num(10), num(20)], [num(11), num(21)]], fechada: false });
    } else if (tipo === 'LWPOLYLINE') {
      const xs = todos(10);
      const ys = todos(20);
      formas.push({ pts: xs.map((x, k) => [x, ys[k]] as [number, number]), fechada: (num(70) & 1) === 1 });
    } else if (tipo === 'POLYLINE') {
      polilinha = { pts: [], fechada: (num(70) & 1) === 1 };
    } else if (tipo === 'VERTEX' && polilinha) {
      polilinha.pts.push([num(10), num(20)]);
    } else if (tipo === 'SEQEND' && polilinha) {
      formas.push(polilinha);
      polilinha = null;
    } else if (tipo === 'CIRCLE') {
      arcos.push({ cx: num(10), cy: num(20), r: num(40), a0: 0, a1: 360 });
    } else if (tipo === 'ARC') {
      arcos.push({ cx: num(10), cy: num(20), r: num(40), a0: num(50), a1: num(51) });
    }
  }

  const validas = formas.filter((f) => f.pts.length >= 2 && f.pts.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)));
  const arcosOk = arcos.filter((a) => [a.cx, a.cy, a.r, a.a0, a.a1].every(Number.isFinite) && a.r > 0);
  for (const f of validas) for (const [x, y] of f.pts) ver(x, y);
  for (const a of arcosOk) {
    ver(a.cx - a.r, a.cy - a.r);
    ver(a.cx + a.r, a.cy + a.r);
  }
  const largura = maxX - minX;
  const altura = maxY - minY;
  if (!validas.length && !arcosOk.length) return null;
  if (!(largura > 0) && !(altura > 0)) return null;

  const margem = 40;
  const k = (LADO_MAIOR - 2 * margem) / Math.max(largura, altura);
  const w = Math.round(largura * k + 2 * margem);
  const h = Math.round(altura * k + 2 * margem);
  // o DXF tem Y para cima; a imagem, para baixo
  const px = (x: number) => ((x - minX) * k + margem).toFixed(1);
  const py = (y: number) => ((maxY - y) * k + margem).toFixed(1);

  for (const f of validas) caminhos.push(`M${f.pts.map(([x, y]) => `${px(x)} ${py(y)}`).join('L')}${f.fechada ? 'Z' : ''}`);
  for (const a of arcosOk) {
    const r = (a.r * k).toFixed(1);
    if (a.a1 - a.a0 === 360) {
      caminhos.push(`M${px(a.cx - a.r)} ${py(a.cy)}a${r} ${r} 0 1 0 ${(2 * a.r * k).toFixed(1)} 0a${r} ${r} 0 1 0 ${(-2 * a.r * k).toFixed(1)} 0`);
    } else {
      const rad = Math.PI / 180;
      const varredura = (((a.a1 - a.a0) % 360) + 360) % 360;
      const p0: [number, number] = [a.cx + a.r * Math.cos(a.a0 * rad), a.cy + a.r * Math.sin(a.a0 * rad)];
      const p1: [number, number] = [a.cx + a.r * Math.cos(a.a1 * rad), a.cy + a.r * Math.sin(a.a1 * rad)];
      // sentido anti-horário no DXF vira horário-invertido na imagem (Y para baixo): sweep 0
      caminhos.push(`M${px(p0[0])} ${py(p0[1])}A${r} ${r} 0 ${varredura > 180 ? 1 : 0} 0 ${px(p1[0])} ${py(p1[1])}`);
    }
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="#fff"/><path d="${caminhos.join('')}" fill="none" stroke="#111" stroke-width="1.5"/></svg>`;
  return { url: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, w, h, margem, pxPorUnidade: k, entidades: validas.length + arcosOk.length };
}
