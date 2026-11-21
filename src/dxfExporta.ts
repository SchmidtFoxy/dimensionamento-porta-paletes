// Planta do armazém em DXF (formato R12, texto), para abrir no AutoCAD ou em qualquer CAD.
// Unidade: milímetro. Mesmo enquadramento da planta do app (x para a direita, y para cima na folha).
// Camadas: PAREDES, ESTRUTURA (contorno das fileiras), COLUNAS (quadros), ZONAS (picking, recebimento,
// expedição), PICKING (estantes e bancadas), DOCAS, PILARES e TEXTOS (ruas, áreas, título); TIPOS (código
// de cada módulo, A01…) e, à direita da planta, as vistas frontal e lateral de cada tipo: ELEVACAO,
// LONGARINAS, ACESSORIOS (pisos de nível, travamento em X) e COTAS.
// Sem DOM e sem bibliotecas.

import { geometria } from './calculo.ts';
import { cenario } from './cenario.ts';
import { enderecamento } from './enderecos.ts';
import type { RackConfig } from './modelo.ts';
import { cenaParaPlanta } from './plantaGalpao.ts';
import { perfilLongarina } from './catalogo.ts';
import { tiposDeModulo } from './tiposModulo.ts';

/** Cores do AutoCAD (índice ACI) por camada */
const COR: Record<string, number> = { PAREDES: 8, ESTRUTURA: 5, COLUNAS: 1, ZONAS: 3, PICKING: 4, DOCAS: 2, PILARES: 9, TEXTOS: 7, TIPOS: 6, ELEVACAO: 5, LONGARINAS: 30, ACESSORIOS: 8, COTAS: 1 };

const num = (v: number) => (Math.round(v * 10) / 10).toString();

/** Texto para DXF R12: caracteres fora do ASCII viram \U+XXXX (o AutoCAD entende). */
const textoDxf = (t: string) => [...t].map((ch) => (ch.charCodeAt(0) < 128 ? ch : `\\U+${ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`)).join('');

export function gerarDxf(cfg: RackConfig): string {
  const sai: string[] = [];
  const par = (codigo: number, valor: string | number) => sai.push(String(codigo), typeof valor === 'number' ? num(valor) : valor);
  // cena (x, z) em mm → folha (X, Y): igual à planta do app, com Y para cima
  // extensão do que já foi desenhado na folha (as vistas dos tipos vão à direita da planta)
  const ext = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
  const pt = (x: number, z: number): [number, number] => {
    const p = cenaParaPlanta(cfg, x, z);
    const r: [number, number] = [p.u, -p.v];
    ext.x0 = Math.min(ext.x0, r[0]);
    ext.x1 = Math.max(ext.x1, r[0]);
    ext.y0 = Math.min(ext.y0, r[1]);
    ext.y1 = Math.max(ext.y1, r[1]);
    return r;
  };
  /** Retângulo já em coordenadas da folha (X, Y), para as vistas */
  const retFolha = (camada: string, X0: number, Y0: number, X1: number, Y1: number) => {
    par(0, 'POLYLINE');
    par(8, camada);
    par(62, COR[camada]);
    par(66, 1);
    par(70, 1);
    for (const [X, Y] of [[X0, Y0], [X1, Y0], [X1, Y1], [X0, Y1]]) {
      par(0, 'VERTEX');
      par(8, camada);
      par(10, X);
      par(20, Y);
      par(30, 0);
    }
    par(0, 'SEQEND');
    par(8, camada);
  };
  const linhaFolha = (camada: string, X0: number, Y0: number, X1: number, Y1: number) => {
    par(0, 'LINE');
    par(8, camada);
    par(62, COR[camada]);
    par(10, X0);
    par(20, Y0);
    par(30, 0);
    par(11, X1);
    par(21, Y1);
    par(31, 0);
  };
  const textoFolha = (X: number, Y: number, t: string, altura: number, camada = 'TEXTOS', alinhar: 0 | 1 = 1) => {
    par(0, 'TEXT');
    par(8, camada);
    par(62, COR[camada]);
    par(10, X);
    par(20, Y);
    par(30, 0);
    par(40, altura);
    par(1, textoDxf(t));
    if (alinhar) {
      par(72, 1);
      par(73, 2);
      par(11, X);
      par(21, Y);
      par(31, 0);
    }
  };
  const retangulo = (camada: string, x0: number, z0: number, x1: number, z1: number) => {
    par(0, 'POLYLINE');
    par(8, camada);
    par(62, COR[camada]);
    par(66, 1);
    par(70, 1); // fechada
    for (const [x, z] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]) {
      const [X, Y] = pt(x, z);
      par(0, 'VERTEX');
      par(8, camada);
      par(10, X);
      par(20, Y);
      par(30, 0);
    }
    par(0, 'SEQEND');
    par(8, camada);
  };
  const texto = (x: number, z: number, t: string, altura: number, camada = 'TEXTOS') => {
    const [X, Y] = pt(x, z);
    // centrado no ponto (justificação 1 = centro, 2 = meio vertical)
    par(0, 'TEXT');
    par(8, camada);
    par(62, COR[camada]);
    par(10, X);
    par(20, Y);
    par(30, 0);
    par(40, altura);
    par(1, textoDxf(t));
    par(72, 1);
    par(73, 2);
    par(11, X);
    par(21, Y);
    par(31, 0);
  };

  par(0, 'SECTION');
  par(2, 'HEADER');
  par(9, '$ACADVER');
  par(1, 'AC1009');
  par(9, '$INSBASE');
  par(10, 0);
  par(20, 0);
  par(30, 0);
  par(0, 'ENDSEC');
  par(0, 'SECTION');
  par(2, 'ENTITIES');

  const g = geometria(cfg);
  const cen = cenario(cfg);
  const prof = cfg.dimensoes.profundidade;
  const ox = -g.comprimento / 2;
  const oz = -g.larguraTotal / 2;
  const alt = Math.max(250, Math.min(1200, Math.max(g.comprimento, g.larguraTotal) / 60));

  if (cen.ativo) {
    const I = cen.interno;
    const t = cen.espessuraParede;
    retangulo('PAREDES', I.x0, I.z0, I.x1, I.z1);
    retangulo('PAREDES', I.x0 - t, I.z0 - t, I.x1 + t, I.z1 + t);
    for (const z of cen.zonas) {
      retangulo('ZONAS', z.x0, z.z0, z.x1, z.z1);
      texto((z.x0 + z.x1) / 2, (z.z0 + z.z1) / 2, z.nome.toUpperCase(), alt);
    }
    for (const e of [...cen.estantes, ...cen.bancadas]) retangulo('PICKING', e.x0, e.z0, e.x1, e.z1);
    const tp = cen.tamPilar / 2;
    for (const p of cen.pilares) retangulo('PILARES', p.x - tp, p.z - tp, p.x + tp, p.z + tp);
    cen.docas.forEach((d, i) => {
      retangulo('DOCAS', d.x - d.largura / 2, d.z, d.x + d.largura / 2, d.z + d.lado * t);
      texto(d.x, d.z + d.lado * (t + alt * 1.2), `DOCA ${i + 1}`, alt * 0.8);
    });
  }

  // estrutura: contorno de cada fileira e os quadros (duas colunas por quadro)
  for (const f of g.fileiras) {
    const z0 = oz + f.z0;
    retangulo('ESTRUTURA', ox, z0, ox + f.comprimento, z0 + prof);
    for (const qx of f.quadrosX) {
      retangulo('COLUNAS', ox + qx, z0, ox + qx + g.colB, z0 + g.colD);
      retangulo('COLUNAS', ox + qx, z0 + prof - g.colD, ox + qx + g.colB, z0 + prof);
    }
  }
  // código do tipo (A01, A02…) no meio de cada módulo da primeira fileira de cada bloco
  const tipos = tiposDeModulo(cfg);
  for (const f of g.fileiras) {
    if (!f.primeiraDoBloco) continue;
    for (const v of f.vaos) {
      const cod = tipos.codigoDe(f.bloco, v.indice);
      if (cod) texto(ox + v.x + v.largura / 2, oz + f.z0 + (f.dupla ? prof + cfg.layout.espacador / 2 : prof / 2), cod, Math.min(alt * 0.6, v.largura / 4), 'TIPOS');
    }
  }
  // ruas: nome nas duas pontas de cada corredor
  for (const r of enderecamento(cfg).ruas) {
    const nome = `RUA ${String(r.numero).padStart(2, '0')}`;
    texto(r.x0 - alt * 2.5, r.z, nome, alt);
    texto(r.x1 + alt * 2.5, r.z, nome, alt);
  }
  // título embaixo do desenho
  const baixo = cen.ativo ? Math.max(cen.interno.z0, cen.interno.z1) : -oz;
  const esquerda = cen.ativo ? cen.interno.x0 : ox;
  const titulo = [cfg.projeto.nome, cfg.projeto.cliente].filter((x) => x.trim()).join(' · ') || 'Porta-paletes';
  const [tx, ty] = pt(esquerda, baixo);
  par(0, 'TEXT');
  par(8, 'TEXTOS');
  par(10, tx);
  par(20, ty - alt * 4);
  par(30, 0);
  par(40, alt * 1.4);
  par(1, textoDxf(`${titulo} - planta (medidas em mm)`));

  // vistas de cada tipo de módulo (frontal + lateral), à direita da planta, com a base alinhada embaixo
  const pal = cfg.palete;
  let X = ext.x1 + Math.max(4000, alt * 12);
  const base = ext.y0;
  const hTxt = Math.max(120, Math.min(400, cfg.dimensoes.altura / 45));
  for (const t of tipos.tipos) {
    const H = t.altura;
    const W = t.largura + 2 * g.colB;
    // frontal: colunas, longarinas, piso de nível, travamento em X
    retFolha('ELEVACAO', X, base, X + g.colB, base + H);
    retFolha('ELEVACAO', X + W - g.colB, base, X + W, base + H);
    linhaFolha('ELEVACAO', X - 300, base, X + W + 300, base);
    t.planos.forEach((p, k) => {
      const hl = perfilLongarina(p.longarinaId).h;
      retFolha('LONGARINAS', X + g.colB, base + p.altura - hl, X + W - g.colB, base + p.altura);
      if (t.pisos[k]) retFolha('ACESSORIOS', X + g.colB + 10, base + p.altura, X + W - g.colB - 10, base + p.altura + 40);
      textoFolha(X + W + 150, base + p.altura, `N${t.numerosNiveis[k]} +${p.altura}`, hTxt * 0.8, 'COTAS', 0);
    });
    if (t.travX) {
      linhaFolha('ACESSORIOS', X + g.colB, base + 150, X + W - g.colB, base + H - 150);
      linhaFolha('ACESSORIOS', X + g.colB, base + H - 150, X + W - g.colB, base + 150);
    }
    if (pal.usarPiso && t.piso) textoFolha(X + W / 2, base + 300, 'PISO', hTxt * 0.7, 'COTAS');
    // lateral (quadro): colunas e diagonais
    const XL = X + W + hTxt * 10;
    const prf = cfg.dimensoes.profundidade;
    retFolha('ELEVACAO', XL, base, XL + g.colD, base + H);
    retFolha('ELEVACAO', XL + prf - g.colD, base, XL + prf, base + H);
    linhaFolha('ELEVACAO', XL - 300, base, XL + prf + 300, base);
    const paineis = Math.max(1, Math.round((H - 300) / cfg.coluna.passoTravamento));
    const ph = (H - 300) / paineis;
    linhaFolha('ELEVACAO', XL + g.colD, base + 150, XL + prf - g.colD, base + 150);
    linhaFolha('ELEVACAO', XL + g.colD, base + H - 150, XL + prf - g.colD, base + H - 150);
    for (let i = 0; i < paineis; i++) {
      const [a, b] = i % 2 === 0 ? [XL + g.colD, XL + prf - g.colD] : [XL + prf - g.colD, XL + g.colD];
      linhaFolha('ELEVACAO', a, base + 150 + i * ph, b, base + 150 + (i + 1) * ph);
    }
    // títulos e cotas
    textoFolha(X + W / 2, base + H + hTxt * 3, t.codigo, hTxt * 2.2, 'TIPOS');
    textoFolha(X + W / 2, base + H + hTxt * 1.2, 'FRONTAL', hTxt * 0.8);
    textoFolha(XL + prf / 2, base + H + hTxt * 1.2, 'LATERAL', hTxt * 0.8);
    textoFolha(X + W / 2, base - hTxt * 1.6, `V${t.largura} H${H} P${prf}`, hTxt * 0.8, 'COTAS');
    textoFolha(X + W / 2, base - hTxt * 3.2, `${t.quantidade} un.`, hTxt * 0.8, 'COTAS');
    X = XL + prf + hTxt * 14;
  }

  par(0, 'ENDSEC');
  par(0, 'EOF');
  return sai.join('\r\n') + '\r\n';
}
