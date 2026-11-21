// Peças (BIM e montagem em 3D) dos produtos que não são o porta-paletes: drive-in/drive-through, dinâmico,
// push back, mezanino e a cobertura do autoportante. Mesmas medidas e posições do 3D de cada produto, no
// sistema do layout (origem no canto; o 3D só desloca para o centro). As quantidades e os pesos batem com
// os quantitativos de cada produto.

import { coberturaGeo, pesoColunaM, pesoLongarinaM } from './calculo.ts';
import { codigoColuna, codigoLongarina, perfilColuna, perfilLongarina } from './catalogo.ts';
import { type ClassePeca, ETAPAS_MONTAGEM, type EtapaMontagem, type PecaBim, pecasPortaPaletes } from './bim.ts';
import { geometriaDriveIn, trilhoDe } from './driveIn.ts';
import { fluxoDe, geometriaFluxo, sistemaDe } from './fluxo.ts';
import { geometriaMezanino, pilarDe, pisoDe, vigaDe } from './mezanino.ts';
import type { RackConfig } from './modelo.ts';

const ETAPAS_DRIVEIN: EtapaMontagem[] = [
  { titulo: 'Marcação e sapatas', texto: 'Marque no piso as linhas de colunas e a posição de cada quadro; posicione as sapatas.' },
  { titulo: 'Colunas e quadros', texto: 'Levante as colunas de cada linha, ligadas ao longo da rua pelas travessas e diagonais.' },
  { titulo: 'Braços dos trilhos', texto: 'Fixe os braços (consoles) nas colunas, nível a nível, de baixo para cima.' },
  { titulo: 'Trilhos', texto: 'Apoie os trilhos nos braços, dos dois lados de cada rua, conferindo o nível e o alinhamento.' },
  { titulo: 'Vigas de topo e contraventamento', texto: 'Instale as vigas de topo por cima das ruas e o contraventamento em X no fundo.' },
  { titulo: 'Guias de piso, proteções e chumbação', texto: 'Prumo conferido, chumbe as sapatas; instale as guias de piso e os protetores na entrada das ruas.' },
];

const ETAPAS_FLUXO: EtapaMontagem[] = [
  { titulo: 'Marcação e sapatas', texto: 'Marque no piso as linhas de colunas e a posição de cada quadro; posicione as sapatas.' },
  { titulo: 'Colunas e quadros', texto: 'Levante as colunas de cada linha, ligadas ao longo do canal pelas travessas e diagonais.' },
  { titulo: 'Longarinas', texto: 'Instale as longarinas de cada linha de quadros, nível a nível, acompanhando a inclinação.' },
  { titulo: 'Pistas', texto: 'Monte as pistas (roletes ou trilhos do push back) sobre as longarinas, com freios, separadores e batentes.' },
  { titulo: 'Proteções e chumbação', texto: 'Prumo e inclinação conferidos, chumbe as sapatas e instale os protetores de coluna.' },
];

const ETAPAS_MEZANINO: EtapaMontagem[] = [
  { titulo: 'Placas de base', texto: 'Marque a grade de pilares no piso e posicione as placas de base com os chumbadores.' },
  { titulo: 'Pilares', texto: 'Levante os pilares no prumo, linha por linha.' },
  { titulo: 'Vigas principais', texto: 'Apoie as vigas principais sobre os pilares e aparafuse as ligações.' },
  { titulo: 'Vigas secundárias', texto: 'Instale as vigas secundárias entre as principais, no espaçamento do projeto.' },
  { titulo: 'Piso', texto: 'Coloque e fixe o piso sobre as vigas secundárias, painel por painel.' },
  { titulo: 'Escadas', texto: 'Instale as escadas com os corrimãos.' },
  { titulo: 'Guarda-corpo e portões', texto: 'Monte o guarda-corpo com rodapé em todas as bordas livres e os portões de palete.' },
];

const ETAPAS_AUTOPORTANTE: EtapaMontagem[] = [
  ...ETAPAS_MONTAGEM,
  { titulo: 'Cobertura e fechamento', texto: 'Instale as terças sobre as colunas e depois as telhas da cobertura e do fechamento.' },
];

/** Etapas da montagem do produto do projeto */
export function etapasMontagem(cfg: RackConfig): EtapaMontagem[] {
  switch (cfg.produto) {
    case 'driveIn':
      return ETAPAS_DRIVEIN;
    case 'dinamico':
    case 'pushBack':
      return ETAPAS_FLUXO;
    case 'mezanino':
      return ETAPAS_MEZANINO;
    case 'autoportante':
      return ETAPAS_AUTOPORTANTE;
    default:
      return ETAPAS_MONTAGEM;
  }
}

/** Todas as peças do projeto, do produto que ele for */
export function pecasDoProjeto(cfg: RackConfig): PecaBim[] {
  switch (cfg.produto) {
    case 'driveIn':
      return pecasDriveIn(cfg);
    case 'dinamico':
    case 'pushBack':
      return pecasFluxo(cfg);
    case 'mezanino':
      return pecasMezanino(cfg);
    case 'autoportante':
      return [...pecasPortaPaletes(cfg), ...pecasCobertura(cfg)];
    default:
      return pecasPortaPaletes(cfg);
  }
}

type Nova = Omit<PecaBim, 'aco' | 'perfil' | 'bloco' | 'modulo' | 'pesoKg' | 'comprimento'> & Partial<Pick<PecaBim, 'aco' | 'perfil' | 'pesoKg' | 'comprimento'>>;
const peca = (p: Nova): PecaBim => ({ aco: '', perfil: '', pesoKg: null, comprimento: Math.max(...p.s), bloco: -1, modulo: -1, ...p });

/** Colunas, sapatas e o travamento ao longo da rua/canal (drive-in e fluxo têm a mesma estrutura de quadros) */
function quadrosEmLinha(cfg: RackConfig, pecas: PecaBim[], colunasX: number[], quadrosZ: number[], H: number, g: { colB: number; colD: number }): void {
  const colCod = codigoColuna(cfg.coluna.perfilId, cfg.coluna.espessura);
  const pesoCol = pesoColunaM(perfilColuna(cfg.coluna.perfilId), cfg.coluna.espessura);
  const travessa = cfg.estrutura.travessa;
  colunasX.forEach((cx, i) => {
    const x = cx + g.colB / 2;
    const linha = `Linha ${i + 1}`;
    const conjunto = `Linha de colunas ${i + 1}`;
    quadrosZ.forEach((z, k) => {
      pecas.push(peca({ classe: 'sapata', nome: 'Sapata', perfil: cfg.estrutura.sapata, c: [x, 4, z], s: [g.colB + 70, 8, g.colD + 70], etapa: 0, grupo: i, descricao: `${linha}, quadro ${k + 1}` }));
      pecas.push(peca({ classe: 'coluna', nome: 'Coluna', conjunto, perfil: colCod, aco: cfg.coluna.acoId, espessura: cfg.coluna.espessura, secao: { forma: 'C', t: cfg.coluna.espessura, aba: Math.min(25, g.colD / 3) }, c: [x, H / 2, z], s: [g.colB, H, g.colD], pesoKg: (pesoCol * H) / 1000, etapa: 1, grupo: i, descricao: `${linha}, quadro ${k + 1}` }));
    });
    for (let k = 0; k + 1 < quadrosZ.length; k++) {
      const z0 = quadrosZ[k];
      const z1 = quadrosZ[k + 1];
      const dz = z1 - z0;
      const zm = (z0 + z1) / 2;
      for (const y of [150, H - 150]) pecas.push(peca({ classe: 'travessa', nome: 'Travessa horizontal', conjunto, perfil: travessa, c: [x, y, zm], s: [30, 30, dz], etapa: 1, grupo: i, descricao: linha }));
      pecas.push(peca({ classe: 'diagonal', nome: 'Diagonal', conjunto, perfil: travessa, c: [x, H / 2, zm], s: [26, 26, Math.hypot(dz, H - 300)], rotX: -Math.atan2(H - 300, dz), etapa: 1, grupo: i, descricao: linha }));
    }
  });
}

/** Protetores de coluna nas pontas das linhas (entrada; nas duas pontas quando se acessa pelos dois lados) */
function protetores(cfg: RackConfig, pecas: PecaBim[], colunasX: number[], zs: number[], g: { colB: number; colD: number }, etapa: number): void {
  if (!cfg.checklist.protetorGuardRail) return;
  for (const z of zs) colunasX.forEach((cx, i) => pecas.push(peca({ classe: 'protetor', nome: 'Protetor de coluna', c: [cx + g.colB / 2, 200, z], s: [g.colB + 80, 400, 120], etapa, grupo: 1000 + i })));
}

export function pecasDriveIn(cfg: RackConfig): PecaBim[] {
  const d = cfg.driveIn;
  const g = geometriaDriveIn(cfg);
  const t = trilhoDe(d.trilho);
  const H = d.altura;
  const pecas: PecaBim[] = [];
  quadrosEmLinha(cfg, pecas, g.colunasX, g.quadrosZ, H, g);
  const ult = g.colunasX.length - 1;
  // braços: um por lado de coluna que dá para uma rua, em cada nível; trilhos dos dois lados de cada rua
  g.niveis.forEach((y, n) => {
    g.colunasX.forEach((cx, i) => {
      const lados = [...(i > 0 ? [cx - t.aba / 2] : []), ...(i < ult ? [cx + g.colB + t.aba / 2] : [])];
      for (const xl of lados) {
        for (const z of g.quadrosZ) pecas.push(peca({ classe: 'braco', nome: 'Braço do trilho', perfil: t.nome, c: [xl, y - 90, z], s: [t.aba, 120, 40], etapa: 2, grupo: n, descricao: `Nível ${n + 1}` }));
        pecas.push(peca({ classe: 'trilho', nome: 'Trilho', perfil: t.nome, aco: cfg.longarinaAcoId, c: [xl, y - 30, g.profundidade / 2], s: [t.aba, 60, g.profundidade], pesoKg: (t.pesoM * g.profundidade) / 1000, etapa: 3, grupo: n, descricao: `Nível ${n + 1}` }));
      }
    });
  });
  const pc = perfilColuna(cfg.coluna.perfilId);
  if (d.vigasTopo)
    for (let r = 0; r < d.ruas; r++)
      g.quadrosZ.forEach((z, k) => pecas.push(peca({ classe: 'vigaTopo', nome: 'Viga de topo', c: [(g.colunasX[r] + g.colunasX[r + 1]) / 2 + g.colB / 2, H - 40, z], s: [d.vaoRua + pc.b, 80, 60], etapa: 4, grupo: k, descricao: `Rua ${r + 1}` })));
  if (d.tipo === 'driveIn' && d.contraventamentoFundo)
    for (let r = 0; r < d.ruas; r += 2) {
      const x0 = g.colunasX[r] + g.colB;
      const x1 = g.colunasX[r + 1];
      const w = x1 - x0;
      const ang = Math.atan2(H - 300, w);
      for (const rz of [ang, -ang]) pecas.push(peca({ classe: 'travX', nome: 'Contraventamento do fundo', perfil: cfg.estrutura.travessa, c: [(x0 + x1) / 2, H / 2, g.profundidade], s: [Math.hypot(w, H - 300), 26, 26], rotZ: rz, etapa: 4, grupo: 100 + r, descricao: `Rua ${r + 1}` }));
    }
  // guias de piso dos dois lados de cada rua
  g.ruasX.forEach((x, r) => {
    for (const lado of [-1, 1]) pecas.push(peca({ classe: 'guiaPiso', nome: 'Guia de piso', c: [x + lado * (d.vaoRua / 2 - 60), 60, g.profundidade / 2], s: [100, 120, g.profundidade], etapa: 5, grupo: r, descricao: `Rua ${r + 1}` }));
  });
  protetores(cfg, pecas, g.colunasX, d.tipo === 'driveThrough' ? [-120, g.profundidade + 120] : [-120], g, 5);
  return pecas;
}

export function pecasFluxo(cfg: RackConfig): PecaBim[] {
  const f = fluxoDe(cfg);
  const sis = sistemaDe(cfg);
  const g = geometriaFluxo(cfg);
  const pal = cfg.palete;
  const H = f.altura;
  const k = f.inclinacao / 100;
  const ang = Math.atan(k);
  const pl = perfilLongarina(f.longarinaId);
  const pecas: PecaBim[] = [];
  quadrosEmLinha(cfg, pecas, g.colunasX, g.quadrosZ, H, g);
  const y = (nivel: number, z: number) => nivel - z * k;
  const codLong = codigoLongarina(f.longarinaId, f.espessura);
  const pesoLong = (pesoLongarinaM(pl, f.espessura) * g.vao) / 1000;
  g.niveis.forEach((nv, n) => {
    for (let m = 0; m < f.modulos; m++) {
      const xc = g.colunasX[m] + g.colB + g.vao / 2;
      for (const z of g.quadrosZ) pecas.push(peca({ classe: 'longarina', nome: 'Longarina', perfil: codLong, aco: cfg.longarinaAcoId, espessura: f.espessura, secao: { forma: 'tubo', t: f.espessura }, c: [xc, y(nv, z) - pl.h / 2, z], s: [g.vao, pl.h, pl.b], pesoKg: pesoLong, etapa: 2, grupo: n, descricao: `Nível ${n + 1}, módulo ${m + 1}` }));
    }
    const meio = g.profundidade / 2;
    const comp = g.profundidade / Math.cos(ang);
    g.canaisX.forEach((xc, c) => {
      for (const lado of [-1, 1])
        pecas.push(peca({ classe: 'pista', cor: sis === 'dinamico' ? 0x9aa3b0 : 0x5b6472, nome: sis === 'dinamico' ? 'Pista de roletes' : 'Trilho do push back', perfil: `${Math.round(g.profundidade)} mm, ${f.inclinacao}%`, c: [xc + lado * (pal.largura / 2 - 120), y(nv, meio) + 40, meio], s: [70, 80, comp], rotX: ang, comprimento: comp, etapa: 3, grupo: n, descricao: `Nível ${n + 1}, canal ${c + 1}` }));
    });
  });
  const extremos = sis === 'dinamico' ? [-120, g.profundidade + 120] : [-120];
  protetores(cfg, pecas, g.colunasX, extremos, g, 4);
  return pecas;
}

/** Cor de cada tipo de piso do mezanino */
const CORES_PISO: Record<string, number> = { chapaXadrez: 0x8e98a6, grade: 0x6b7480, osb: 0xc89a64, madeira: 0xa47a4c };

/** Espessuras de alma e mesa dos perfis I de exemplo (aproximadas, para o desenho da seção) */
const ALMA_MESA: Record<string, [number, number]> = { W200: [5.8, 8.4], W250: [6.1, 9.1], W310: [5.8, 9.7], W360: [7.2, 11.6] };

export function pecasMezanino(cfg: RackConfig): PecaBim[] {
  const m = cfg.mezanino;
  const g = geometriaMezanino(cfg);
  const pl = pilarDe(m.pilar);
  const vp = vigaDe(m.vigaPrincipal);
  const vs = vigaDe(m.vigaSecundaria);
  const H = m.altura;
  const pecas: PecaBim[] = [];
  const secao = (p: typeof vp): PecaBim['secao'] => {
    if (ALMA_MESA[p.id]) return { forma: 'I', tw: ALMA_MESA[p.id][0], tf: ALMA_MESA[p.id][1] };
    // Ue h×b×d×t: espessura pela área (A = t (h + 2b + 2d)); aba = d
    const d = Number(p.nome.split('×')[2]) || 20;
    return { forma: 'C', t: p.A / (p.h + 2 * p.b + 2 * d), aba: d };
  };
  // tubo quadrado b×t: A = 4bt − 4t²
  const tTubo = (pl.b - Math.sqrt(pl.b * pl.b - pl.A)) / 2;
  g.pilaresX.forEach((x, i) =>
    g.pilaresZ.forEach((z, j) => {
      const onde = `Pilar ${String.fromCharCode(65 + j)}${i + 1}`;
      pecas.push(peca({ classe: 'sapata', nome: 'Placa de base', c: [x, 6, z], s: [pl.b + 150, 12, pl.b + 150], etapa: 0, grupo: i, descricao: onde }));
      pecas.push(peca({ classe: 'pilar', nome: 'Pilar', perfil: pl.nome, aco: `fy ${pl.fy} MPa`, secao: { forma: 'tubo', t: tTubo }, c: [x, (H - vp.h) / 2, z], s: [pl.b, H - vp.h, pl.b], pesoKg: (pl.kgm * H) / 1000, etapa: 1, grupo: i, descricao: onde }));
    }),
  );
  g.pilaresX.forEach((x, i) => {
    for (let j = 0; j + 1 < g.pilaresZ.length; j++) pecas.push(peca({ classe: 'vigaPrincipal', nome: 'Viga principal', perfil: vp.nome, aco: `fy ${vp.fy} MPa`, secao: secao(vp), c: [x, H - vp.h / 2, (g.pilaresZ[j] + g.pilaresZ[j + 1]) / 2], s: [vp.b, vp.h, g.sz], comprimento: g.sz, pesoKg: (vp.kgm * g.sz) / 1000, etapa: 2, grupo: i, descricao: `Linha ${i + 1}` }));
  });
  g.secundariasZ.forEach((z, j) => {
    for (let i = 0; i + 1 < g.pilaresX.length; i++) pecas.push(peca({ classe: 'vigaSecundaria', nome: 'Viga secundária', perfil: vs.nome, aco: `fy ${vs.fy} MPa`, secao: secao(vs), c: [(g.pilaresX[i] + g.pilaresX[i + 1]) / 2, H - vs.h / 2, z], s: [g.sx - vp.b, vs.h, vs.b * 0.6], comprimento: g.sx, pesoKg: (vs.kgm * g.sx) / 1000, etapa: 3, grupo: j }));
  });
  // piso em painéis, um por vão da grade
  const piso = pisoDe(m.piso);
  for (let j = 0; j + 1 < g.pilaresZ.length; j++)
    for (let i = 0; i + 1 < g.pilaresX.length; i++)
      pecas.push(peca({ classe: 'pisoMezanino', cor: CORES_PISO[m.piso] ?? 0x8e98a6, nome: 'Piso', perfil: piso.nome, c: [(g.pilaresX[i] + g.pilaresX[i + 1]) / 2, H + 15, (g.pilaresZ[j] + g.pilaresZ[j + 1]) / 2], s: [g.sx, 30, g.sz], etapa: 4, grupo: j }));
  // escadas na borda z = 0, descendo para fora
  const angE = Math.atan2(H, g.pisada);
  const compE = Math.hypot(H, g.pisada);
  for (let e = 0; e < m.escadas; e++) {
    const xc = ((e + 1) * m.comprimento) / (m.escadas + 1);
    for (const lado of [-520, 520]) pecas.push(peca({ classe: 'escada', nome: 'Banzo da escada', c: [xc + lado, H / 2, -g.pisada / 2], s: [60, 200, compE], rotX: -angE, etapa: 5, grupo: e * 3, descricao: `Escada ${e + 1}`, conjunto: `Escada ${e + 1}` }));
    for (let k = 1; k < g.degraus; k++) pecas.push(peca({ classe: 'degrau', nome: 'Degrau', c: [xc, (k * H) / g.degraus, -g.pisada + (k - 0.5) * 270], s: [1000, 30, 270], etapa: 5, grupo: e * 3 + 1, descricao: `Escada ${e + 1}`, conjunto: `Escada ${e + 1}` }));
    for (const lado of [-560, 560]) pecas.push(peca({ classe: 'guardaCorpo', nome: 'Corrimão', c: [xc + lado, H / 2 + 900, -g.pisada / 2], s: [40, 40, compE], rotX: -angE, etapa: 5, grupo: e * 3 + 2, descricao: `Escada ${e + 1}`, conjunto: `Escada ${e + 1}` }));
  }
  // guarda-corpo: montantes a cada 1,5 m, corrimão, travessa intermediária e rodapé nas quatro bordas
  if (m.guardaCorpo) {
    const lados: [number, number, number, number][] = [
      [0, 0, m.comprimento, 0],
      [0, m.largura, m.comprimento, m.largura],
      [0, 0, 0, m.largura],
      [m.comprimento, 0, m.comprimento, m.largura],
    ];
    lados.forEach(([x0, z0, x1, z1], l) => {
      const comp = Math.hypot(x1 - x0, z1 - z0);
      const ao = x1 !== x0;
      const cx = (x0 + x1) / 2;
      const cz = (z0 + z1) / 2;
      const n = Math.max(1, Math.round(comp / 1500));
      for (let k = 0; k <= n; k++) pecas.push(peca({ classe: 'guardaCorpo', nome: 'Montante do guarda-corpo', c: [x0 + ((x1 - x0) * k) / n, H + 550, z0 + ((z1 - z0) * k) / n], s: [50, 1100, 50], etapa: 6, grupo: l * 2 }));
      for (const yy of [H + 1100, H + 550]) pecas.push(peca({ classe: 'guardaCorpo', nome: yy > H + 1000 ? 'Corrimão do guarda-corpo' : 'Travessa do guarda-corpo', c: [cx, yy, cz], s: [ao ? comp : 50, 50, ao ? 50 : comp], etapa: 6, grupo: l * 2 + 1 }));
      pecas.push(peca({ classe: 'guardaCorpo', nome: 'Rodapé', c: [cx, H + 100, cz], s: [ao ? comp : 20, 150, ao ? 20 : comp], etapa: 6, grupo: l * 2 + 1 }));
    });
  }
  for (let i = 0; i < m.portoesPalete; i++) {
    const xc = ((i + 1) * m.comprimento) / (m.portoesPalete + 1);
    pecas.push(peca({ classe: 'portao', nome: 'Portão de palete', c: [xc, H + 1150, m.largura + 40], s: [1600, 60, 60], etapa: 6, grupo: 100 + i * 2 }));
    pecas.push(peca({ classe: 'portao', nome: 'Portão de palete', c: [xc, H + 550, m.largura + 700], s: [1600, 60, 60], etapa: 6, grupo: 100 + i * 2 + 1 }));
  }
  return pecas;
}

/** Autoportante: terças e telhas da cobertura e do fechamento (etapa depois das do porta-paletes) */
export function pecasCobertura(cfg: RackConfig): PecaBim[] {
  const c = coberturaGeo(cfg);
  const a = cfg.autoportante;
  const k = a.inclinacao / 100;
  const etapa = ETAPAS_MONTAGEM.length;
  const L = c.x1 - c.x0;
  const xc = (c.x0 + c.x1) / 2;
  const pecas: PecaBim[] = [];
  const aguas: { za: number; zb: number }[] = a.telhado === 'duasAguas' ? [{ za: c.z0, zb: (c.z0 + c.z1) / 2 }, { za: c.z1, zb: (c.z0 + c.z1) / 2 }] : [{ za: c.z1, zb: c.z0 }];
  aguas.forEach(({ za, zb }, iA) => {
    const sobe = zb > za ? 1 : -1;
    const n = Math.ceil(c.agua / a.passoTercas);
    for (let i = 0; i <= n; i++) {
      const f = i / n;
      pecas.push(peca({ classe: 'terca', nome: 'Terça', c: [xc, c.alturaBeiral + f * (c.alturaCumeeira - c.alturaBeiral) + 20, za + f * (zb - za)], s: [L, 80, 60], etapa, grupo: i }));
    }
    pecas.push(peca({ classe: 'telha', nome: 'Telha da cobertura', c: [xc, (c.alturaBeiral + c.alturaCumeeira) / 2 + 60, (za + zb) / 2], s: [L, 40, c.agua], rotX: -sobe * Math.atan(k), etapa, grupo: 100 + iA }));
  });
  const W = c.z1 - c.z0;
  if (a.fechamentoLateral) for (const z of [c.z0, c.z1]) pecas.push(peca({ classe: 'telha', nome: 'Fechamento lateral', c: [xc, c.alturaBeiral / 2, z], s: [L, c.alturaBeiral, 40], etapa, grupo: 200 }));
  if (a.fechamentoFrontal) for (const x of [c.x0, c.x1]) pecas.push(peca({ classe: 'telha', nome: 'Fechamento frontal', c: [x, c.alturaBeiral / 2, (c.z0 + c.z1) / 2], s: [40, c.alturaBeiral, W], etapa, grupo: 201 }));
  return pecas;
}

/**
 * Tempo de montagem de referência por peça (minutos × pessoa), para planejar a obra: inclui buscar, posicionar
 * e fixar. Sapatas incluem furar e chumbar; telhas e pisos de mezanino vão por m². São valores médios de
 * referência — a produtividade real depende da equipe, do acesso, da altura e dos equipamentos.
 */
export const MINUTOS_POR_PECA: Record<ClassePeca, number> = {
  sapata: 20, coluna: 15, travessa: 5, diagonal: 4, longarina: 6, distanciador: 4, travSuperior: 10, travX: 8, piso: 4, tela: 10,
  protetor: 8, guardRail: 15, limitador: 3, braco: 6, trilho: 15, guiaPiso: 12, vigaTopo: 15, pista: 20,
  pilar: 40, vigaPrincipal: 45, vigaSecundaria: 30, pisoMezanino: 0, escada: 60, degrau: 10, guardaCorpo: 10, portao: 60, terca: 20, telha: 0,
};
/** Peças medidas por área: minutos × pessoa por m² */
const MINUTOS_POR_M2: Partial<Record<ClassePeca, number>> = { pisoMezanino: 12, telha: 6 };
/** Equipe e jornada usadas no prazo de referência */
export const EQUIPE_MONTAGEM = 4;
export const HORAS_POR_DIA = 8;

/** Fator da produtividade informada na proposta (1 = referência) */
const fatorProdutividade = (cfg: RackConfig): number => Math.max(0.25, (cfg.proposta?.produtividadeMontagem || 100) / 100);

/** Minutos × pessoa para montar uma peça */
export function minutosDaPeca(p: PecaBim): number {
  const m2 = MINUTOS_POR_M2[p.classe];
  if (m2 !== undefined) {
    const [a, b] = [...p.s].sort((x, y) => y - x);
    return ((a * b) / 1e6) * m2;
  }
  return MINUTOS_POR_PECA[p.classe] ?? 5;
}

/**
 * Cronograma de referência: as etapas uma depois da outra, com a equipe inteira em cada uma. Início e fim em
 * dias úteis (com fração) a partir do começo da montagem.
 */
export function cronogramaMontagem(cfg: RackConfig, equipe = cfg.proposta?.equipeMontagem || EQUIPE_MONTAGEM): { etapa: number; titulo: string; horas: number; inicio: number; fim: number }[] {
  let dia = 0;
  return pecasPorEtapa(cfg).map((e) => {
    const inicio = dia;
    dia += e.horas / (equipe * HORAS_POR_DIA);
    return { etapa: e.etapa, titulo: e.titulo, horas: e.horas, inicio, fim: dia };
  });
}

/** Prazo de montagem de referência: horas × pessoa e dias úteis com a equipe padrão */
export function prazoMontagem(cfg: RackConfig, equipe = cfg.proposta?.equipeMontagem || EQUIPE_MONTAGEM): { horas: number; dias: number; equipe: number } {
  const horas = pecasDoProjeto(cfg).reduce((s, p) => s + minutosDaPeca(p), 0) / 60 / fatorProdutividade(cfg);
  return { horas, dias: Math.max(1, Math.ceil(horas / (equipe * HORAS_POR_DIA))), equipe };
}

export interface ItemEtapa {
  nome: string;
  perfil: string;
  /** Comprimento (mm), arredondado a 10 mm */
  comprimento: number;
  quantidade: number;
  pesoKg: number;
}

/** Peças de cada etapa da montagem, agrupadas por peça, perfil e comprimento (o que separar antes de cada etapa) */
export function pecasPorEtapa(cfg: RackConfig): { etapa: number; titulo: string; itens: ItemEtapa[]; horas: number }[] {
  const pecas = pecasDoProjeto(cfg);
  return etapasMontagem(cfg)
    .map((e, k) => {
      const grupos = new Map<string, ItemEtapa>();
      let minutos = 0;
      for (const p of pecas) {
        if (p.etapa !== k) continue;
        minutos += minutosDaPeca(p);
        const comprimento = Math.round(p.comprimento / 10) * 10;
        const chave = `${p.nome}|${p.perfil}|${comprimento}`;
        const g = grupos.get(chave) ?? { nome: p.nome, perfil: p.perfil, comprimento, quantidade: 0, pesoKg: 0 };
        g.quantidade++;
        g.pesoKg += p.pesoKg ?? 0;
        grupos.set(chave, g);
      }
      const itens = [...grupos.values()].sort((x, y) => x.nome.localeCompare(y.nome, 'pt-BR') || y.comprimento - x.comprimento);
      return { etapa: k, titulo: e.titulo, itens, horas: minutos / 60 / fatorProdutividade(cfg) };
    })
    .filter((e) => e.itens.length);
}

/** CSV (Excel, ponto e vírgula) das peças por etapa da montagem */
export function pecasPorEtapaCsv(cfg: RackConfig): string {
  const campo = (v: string | number) => {
    const t = typeof v === 'number' ? v.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : v;
    return /[;"\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const linhas = ['Etapa;Peça;Especificação;Comprimento (mm);Quantidade;Peso (kg);Separado;Horas × pessoa (ref.)'];
  for (const e of pecasPorEtapa(cfg))
    e.itens.forEach((i, k) => linhas.push([`${e.etapa + 1}. ${e.titulo}`, i.nome, i.perfil, i.comprimento, i.quantidade, i.pesoKg ? Math.round(i.pesoKg) : '', '', k === 0 ? Math.round(e.horas * 10) / 10 : ''].map(campo).join(';')));
  const p = prazoMontagem(cfg);
  linhas.push(['Total', '', '', '', '', '', '', Math.round(p.horas)].map(campo).join(';'));
  linhas.push([`Prazo de referência: ${p.dias} dia(s) úteis com equipe de ${p.equipe} montadores, ${HORAS_POR_DIA} h/dia`].map(campo).join(';'));
  return '\uFEFF' + linhas.join('\r\n') + '\r\n';
}
