// Exportação BIM em IFC 4 (texto STEP, ISO 10303-21), sem bibliotecas: cada peça da estrutura vira um
// elemento (IfcColumn, IfcBeam, IfcMember, IfcPlate, IfcRailing…) com a geometria extrudada no eixo da
// peça, o material (aço) e as propriedades do configurador (perfil, espessura, comprimento, massa,
// bloco, módulo e etapa de montagem). Abre no Revit, ArchiCAD, Navisworks, BIMcollab Zoom, etc.
// Unidades em milímetro. O IFC usa Z para cima: (x, y, z) do layout → (x, -z, y).

import type { ClassePeca, PecaBim } from './bim.ts';
import { etapasMontagem } from './bimProdutos.ts';
import type { RackConfig } from './modelo.ts';

type V = [number, number, number];

const CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';

/** GlobalId do IFC: 128 bits em 22 caracteres (base 64 do IFC) */
export function guidIfc(): string {
  const b = new Uint8Array(16);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  let n = 0n;
  for (const x of b) n = (n << 8n) | BigInt(x);
  let s = '';
  for (let i = 0; i < 22; i++) {
    s = CHARS[Number(n & 63n)] + s;
    n >>= 6n;
  }
  return s;
}

/** Texto do STEP: aspas dobradas e acentos como \X2\hhhh\X0\ */
export function textoIfc(t: string): string {
  let s = "'";
  for (const ch of t) {
    const c = ch.codePointAt(0)!;
    if (ch === "'") s += "''";
    else if (ch === '\\') s += '\\\\';
    else if (c >= 32 && c < 127) s += ch;
    else if (c <= 0xffff) s += `\\X2\\${c.toString(16).toUpperCase().padStart(4, '0')}\\X0\\`;
    else s += '?';
  }
  return s + "'";
}

/** Número real do STEP (sempre com ponto) */
export function realIfc(x: number): string {
  const r = Math.round(x * 1e6) / 1e6;
  const s = String(Object.is(r, -0) ? 0 : r);
  return s.includes('.') || s.includes('e') ? s : `${s}.`;
}

/** Layout (y para cima) → IFC (z para cima) */
const paraIfc = (v: V): V => [v[0], -v[2], v[1]];

/** Eixos locais da caixa depois do giro (no sistema do layout) */
function eixos(p: PecaBim): [V, V, V] {
  if (p.rotX) {
    const c = Math.cos(p.rotX);
    const s = Math.sin(p.rotX);
    return [[1, 0, 0], [0, c, s], [0, -s, c]];
  }
  if (p.rotZ) {
    const c = Math.cos(p.rotZ);
    const s = Math.sin(p.rotZ);
    return [[c, s, 0], [-s, c, 0], [0, 0, 1]];
  }
  return [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
}

const ENTIDADE: Record<ClassePeca, [string, string, string]> = {
  // [entidade, tipo predefinido, cor RGB hex]
  sapata: ['IFCPLATE', '.USERDEFINED.', '5a6472'],
  coluna: ['IFCCOLUMN', '.COLUMN.', ''],
  travessa: ['IFCMEMBER', '.BRACE.', ''],
  diagonal: ['IFCMEMBER', '.BRACE.', ''],
  longarina: ['IFCBEAM', '.BEAM.', ''],
  distanciador: ['IFCMEMBER', '.STRUT.', ''],
  travSuperior: ['IFCMEMBER', '.BRACE.', ''],
  travX: ['IFCMEMBER', '.BRACE.', ''],
  piso: ['IFCPLATE', '.SHEET.', 'a0a8b4'],
  tela: ['IFCPLATE', '.USERDEFINED.', 'd8dde4'],
  protetor: ['IFCBUILDINGELEMENTPROXY', '.USERDEFINED.', 'f2c21b'],
  guardRail: ['IFCRAILING', '.GUARDRAIL.', 'f2c21b'],
  limitador: ['IFCMEMBER', '.MEMBER.', ''],
  braco: ['IFCMEMBER', '.MEMBER.', ''],
  trilho: ['IFCMEMBER', '.MEMBER.', ''],
  guiaPiso: ['IFCMEMBER', '.MEMBER.', 'f2c21b'],
  vigaTopo: ['IFCBEAM', '.BEAM.', ''],
  pista: ['IFCMEMBER', '.MEMBER.', '9aa3b0'],
  pilar: ['IFCCOLUMN', '.COLUMN.', ''],
  vigaPrincipal: ['IFCBEAM', '.BEAM.', ''],
  vigaSecundaria: ['IFCBEAM', '.JOIST.', ''],
  pisoMezanino: ['IFCSLAB', '.FLOOR.', '8e98a6'],
  escada: ['IFCMEMBER', '.STRINGER.', ''],
  degrau: ['IFCPLATE', '.USERDEFINED.', '6b7480'],
  guardaCorpo: ['IFCRAILING', '.GUARDRAIL.', 'f2c21b'],
  portao: ['IFCRAILING', '.USERDEFINED.', 'f2c21b'],
  terca: ['IFCMEMBER', '.PURLIN.', ''],
  telha: ['IFCCOVERING', '.ROOFING.', 'b8c2cc'],
};

/** Classes de aço estrutural (recebem o material) */
const ESTRUTURAIS = new Set<ClassePeca>(['coluna', 'longarina', 'travessa', 'diagonal', 'distanciador', 'travSuperior', 'travX', 'limitador', 'sapata', 'braco', 'trilho', 'vigaTopo', 'pilar', 'vigaPrincipal', 'vigaSecundaria', 'escada', 'terca']);
const LONGARINAS = new Set<ClassePeca>(['longarina', 'trilho', 'vigaPrincipal', 'vigaSecundaria', 'escada']);

export function gerarIfc(cfg: RackConfig, pecas: PecaBim[], agora = new Date()): string {
  const L: string[] = [];
  let id = 0;
  const add = (s: string): string => {
    L.push(`#${++id}=${s};`);
    return `#${id}`;
  };
  const cache = new Map<string, string>();
  const uma = (chave: string, s: () => string): string => {
    let r = cache.get(chave);
    if (!r) cache.set(chave, (r = s()));
    return r;
  };
  const ponto = (v: number[]): string => add(`IFCCARTESIANPOINT((${v.map(realIfc).join(',')}))`);
  const dir = (v: number[]): string => uma(`d${v.map((x) => x.toFixed(6)).join(',')}`, () => add(`IFCDIRECTION((${v.map(realIfc).join(',')}))`));
  const origem = ponto([0, 0, 0]);
  const eZ = dir([0, 0, 1]);
  const eX = dir([1, 0, 0]);
  const mundo = add(`IFCAXIS2PLACEMENT3D(${origem},${eZ},${eX})`);
  const ctx = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${mundo},$)`);
  const corpo = add(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,${ctx},$,.MODEL_VIEW.,$)`);
  const unidades = add(
    `IFCUNITASSIGNMENT((${[
      add('IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.)'),
      add('IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)'),
      add('IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)'),
      add('IFCSIUNIT(*,.MASSUNIT.,.KILO.,.GRAM.)'),
      add('IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)'),
    ].join(',')}))`,
  );
  const nomeProjeto = cfg.projeto.nome || 'Projeto';
  const projeto = add(`IFCPROJECT('${guidIfc()}',$,${textoIfc(nomeProjeto)},${textoIfc(cfg.projeto.cliente ? `Cliente: ${cfg.projeto.cliente}` : 'Estrutura de armazenagem')},$,$,$,(${ctx}),${unidades})`);
  const lpSite = add(`IFCLOCALPLACEMENT($,${mundo})`);
  const site = add(`IFCSITE('${guidIfc()}',$,'Terreno',$,$,${lpSite},$,$,.ELEMENT.,$,$,$,$,$)`);
  const lpEdif = add(`IFCLOCALPLACEMENT(${lpSite},${mundo})`);
  const edif = add(`IFCBUILDING('${guidIfc()}',$,'Galp\\X2\\00E3\\X0\\o',$,$,${lpEdif},$,$,.ELEMENT.,$,$,$)`);
  const lpPav = add(`IFCLOCALPLACEMENT(${lpEdif},${mundo})`);
  const pav = add(`IFCBUILDINGSTOREY('${guidIfc()}',$,'T\\X2\\00E9\\X0\\rreo',$,$,${lpPav},$,$,.ELEMENT.,0.)`);
  add(`IFCRELAGGREGATES('${guidIfc()}',$,$,$,${projeto},(${site}))`);
  add(`IFCRELAGGREGATES('${guidIfc()}',$,$,$,${site},(${edif}))`);
  add(`IFCRELAGGREGATES('${guidIfc()}',$,$,$,${edif},(${pav}))`);

  const hex = (h: string): [number, number, number] => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
  const corDe = (p: PecaBim): string => {
    if (p.cor !== undefined) return p.cor.toString(16).padStart(6, '0');
    const fixa = ENTIDADE[p.classe][2];
    if (fixa) return fixa;
    if (p.classe === 'coluna' || p.classe === 'pilar') return cfg.cores.coluna.slice(1);
    if (LONGARINAS.has(p.classe)) return cfg.cores.longarina.slice(1);
    return cfg.cores.travamento.slice(1);
  };
  const estilo = (cor: string): string =>
    uma(`cor${cor}`, () => {
      const [r, g, b] = hex(cor);
      const rgb = add(`IFCCOLOURRGB($,${realIfc(r)},${realIfc(g)},${realIfc(b)})`);
      const sombra = add(`IFCSURFACESTYLESHADING(${rgb},0.)`);
      return add(`IFCSURFACESTYLE($,.BOTH.,(${sombra}))`);
    });

  /** Forma (compartilhada entre as peças iguais): perfil no plano das duas menores medidas, extrudado na maior */
  const forma = (p: PecaBim): string => {
    const [ex, ey, ez] = eixos(p);
    const ax = [ex, ey, ez];
    const k = p.s.indexOf(Math.max(...p.s));
    // lado menor da seção no eixo X do perfil, o maior no Y (a "altura" dos perfis C, I e tubo)
    const [i, j] = p.s[(k + 1) % 3] <= p.s[(k + 2) % 3] ? [(k + 1) % 3, (k + 2) % 3] : [(k + 2) % 3, (k + 1) % 3];
    const sec = p.secao;
    const chave = `${p.classe}|${p.s.map((x) => x.toFixed(1)).join(',')}|${(p.rotX ?? 0).toFixed(5)}|${(p.rotZ ?? 0).toFixed(5)}|${JSON.stringify(sec ?? null)}|${corDe(p)}`;
    return uma(chave, () => {
      const pos2d = uma('p2d', () => add(`IFCAXIS2PLACEMENT2D(${ponto([0, 0])},$)`));
      const xi = p.s[i];
      const yj = p.s[j];
      let perfil: string;
      const nome = textoIfc(p.perfil);
      if (sec?.forma === 'tubo' && Math.min(xi, yj) > 2 * sec.t + 1) perfil = add(`IFCRECTANGLEHOLLOWPROFILEDEF(.AREA.,${nome},${pos2d},${realIfc(xi)},${realIfc(yj)},${realIfc(sec.t)},$,$)`);
      else if (sec?.forma === 'C' && xi > 2 * sec.t) perfil = add(`IFCCSHAPEPROFILEDEF(.AREA.,${nome},${pos2d},${realIfc(yj)},${realIfc(xi)},${realIfc(sec.t)},${realIfc(Math.min(sec.aba, xi / 2))},$)`);
      else if (sec?.forma === 'I' && yj > 2 * sec.tf) perfil = add(`IFCISHAPEPROFILEDEF(.AREA.,${nome},${pos2d},${realIfc(xi)},${realIfc(yj)},${realIfc(sec.tw)},${realIfc(sec.tf)},$,$,$)`);
      else perfil = add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${pos2d},${realIfc(xi)},${realIfc(yj)})`);
      const dk = paraIfc(ax[k]);
      const di = paraIfc(ax[i]);
      const inicio = dk.map((x) => (-x * p.s[k]) / 2);
      const pos = add(`IFCAXIS2PLACEMENT3D(${ponto(inicio)},${dir(dk)},${dir(di)})`);
      const solido = add(`IFCEXTRUDEDAREASOLID(${perfil},${pos},${eZ},${realIfc(p.s[k])})`);
      add(`IFCSTYLEDITEM(${solido},(${estilo(corDe(p))}),$)`);
      const rep = add(`IFCSHAPEREPRESENTATION(${corpo},'Body','SweptSolid',(${solido}))`);
      return add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${rep}))`);
    });
  };

  const etapas = etapasMontagem(cfg);
  const porPset = new Map<string, string[]>();
  const porMaterial = new Map<string, string[]>();
  const elementos: string[] = [];
  const marca = (p: PecaBim): string => (p.bloco >= 0 ? `B${p.bloco + 1}-${p.classe === 'longarina' ? 'M' : 'Q'}${String(p.modulo + 1).padStart(2, '0')}` : '');
  // conjuntos montados (quadros, linhas de colunas, escadas): IfcElementAssembly com as peças agregadas
  const conjuntos = new Map<string, { e: string; lp: string; partes: string[] }>();
  const conjuntoDe = (p: PecaBim) => {
    if (!p.conjunto) return null;
    let c = conjuntos.get(p.conjunto);
    if (!c) {
      const lp = add(`IFCLOCALPLACEMENT(${lpPav},${mundo})`);
      const tipoC = p.conjunto.startsWith('Escada') ? '.USERDEFINED.' : '.BRACED_FRAME.';
      const e = add(`IFCELEMENTASSEMBLY('${guidIfc()}',$,${textoIfc(p.conjunto)},$,${textoIfc(p.conjunto.split(' ')[0])},${lp},$,${textoIfc(p.conjunto.split(' ').at(-1)!)},.SITE.,${tipoC})`);
      c = { e, lp, partes: [] };
      conjuntos.set(p.conjunto, c);
      elementos.push(e);
    }
    return c;
  };
  for (const p of pecas) {
    const [ent, tipo] = ENTIDADE[p.classe];
    const cj = conjuntoDe(p);
    // peças de um conjunto ficam posicionadas em relação a ele (que está na origem do pavimento)
    const lp = add(`IFCLOCALPLACEMENT(${cj ? cj.lp : lpPav},${add(`IFCAXIS2PLACEMENT3D(${ponto(paraIfc(p.c))},$,$)`)})`);
    const desc = p.bloco >= 0 ? `Bloco ${p.bloco + 1}, ${p.classe === 'longarina' ? 'módulo' : 'quadro'} ${p.modulo + 1}` : (p.descricao ?? '');
    const e = add(`${ent}('${guidIfc()}',$,${textoIfc(p.nome)},${desc ? textoIfc(desc) : '$'},${textoIfc(p.perfil || p.nome)},${lp},${forma(p)},${marca(p) ? textoIfc(marca(p)) : '$'},${tipo})`);
    if (cj) cj.partes.push(e);
    else elementos.push(e);
    const props = JSON.stringify([p.nome, p.perfil, p.espessura ?? null, p.aco, Math.round(p.comprimento), p.pesoKg === null ? null : Math.round(p.pesoKg * 100) / 100, p.etapa]);
    (porPset.get(props) ?? porPset.set(props, []).get(props)!).push(e);
    if (p.aco || ESTRUTURAIS.has(p.classe)) {
      const m = p.aco || 'Aço';
      (porMaterial.get(m) ?? porMaterial.set(m, []).get(m)!).push(e);
    }
  }
  // até 2000 elementos por relação, para não fazer linhas gigantes
  const fatias = (l: string[]): string[][] => Array.from({ length: Math.ceil(l.length / 2000) }, (_, i) => l.slice(i * 2000, (i + 1) * 2000));
  for (const c of conjuntos.values()) add(`IFCRELAGGREGATES('${guidIfc()}',$,$,$,${c.e},(${c.partes.join(',')}))`);
  for (const f of fatias(elementos)) add(`IFCRELCONTAINEDINSPATIALSTRUCTURE('${guidIfc()}',$,$,$,(${f.join(',')}),${pav})`);
  for (const [m, els] of porMaterial) {
    const mat = add(`IFCMATERIAL(${textoIfc(m)},$,'A\\X2\\00E7\\X0\\o')`);
    for (const f of fatias(els)) add(`IFCRELASSOCIATESMATERIAL('${guidIfc()}',$,$,$,(${f.join(',')}),${mat})`);
  }
  for (const [chave, els] of porPset) {
    const [nome, perfil, esp, aco, comp, peso, etapa] = JSON.parse(chave) as [string, string, number | null, string, number, number | null, number];
    const props = [
      add(`IFCPROPERTYSINGLEVALUE('Pe\\X2\\00E7\\X0\\a',$,IFCLABEL(${textoIfc(nome)}),$)`),
      perfil && add(`IFCPROPERTYSINGLEVALUE('Perfil',$,IFCLABEL(${textoIfc(perfil)}),$)`),
      esp !== null && add(`IFCPROPERTYSINGLEVALUE('Espessura',$,IFCPOSITIVELENGTHMEASURE(${realIfc(esp)}),$)`),
      aco && add(`IFCPROPERTYSINGLEVALUE('A\\X2\\00E7\\X0\\o',$,IFCLABEL(${textoIfc(aco)}),$)`),
      add(`IFCPROPERTYSINGLEVALUE('Comprimento',$,IFCPOSITIVELENGTHMEASURE(${realIfc(comp)}),$)`),
      peso !== null && add(`IFCPROPERTYSINGLEVALUE('Massa',$,IFCMASSMEASURE(${realIfc(peso)}),$)`),
      add(`IFCPROPERTYSINGLEVALUE('Etapa de montagem',$,IFCLABEL(${textoIfc(`${etapa + 1}. ${etapas[etapa].titulo}`)}),$)`),
    ].filter(Boolean);
    const pset = add(`IFCPROPERTYSET('${guidIfc()}',$,'Pset_Configurador',$,(${props.join(',')}))`);
    for (const f of fatias(els)) add(`IFCRELDEFINESBYPROPERTIES('${guidIfc()}',$,$,$,(${f.join(',')}),${pset})`);
  }

  const data = agora.toISOString().slice(0, 19);
  return [
    'ISO-10303-21;',
    'HEADER;',
    "FILE_DESCRIPTION(('ViewDefinition [ReferenceView_V1.2]'),'2;1');",
    `FILE_NAME(${textoIfc(`${nomeProjeto}.ifc`)},'${data}',(''),(''),'Configurador de armazenagem','Configurador de armazenagem','');`,
    "FILE_SCHEMA(('IFC4'));",
    'ENDSEC;',
    'DATA;',
    ...L,
    'ENDSEC;',
    'END-ISO-10303-21;',
    '',
  ].join('\n');
}
