// Catálogo de perfis e aços.
//
// O catálogo embutido é de EXEMPLO (colunas A, B, C e D; longarinas caixão): os nomes e as
// dimensões de seção usadas no pré-cálculo são ilustrativos.
//
// Para usar o catálogo real sem recompilar, publique um arquivo catalogo.json ao lado do
// index.html (veja public/catalogo.exemplo.json) ou chame definirCatalogo(json) antes do mount.

export interface Aco {
  id: string;
  nome: string;
  /** Tensão de escoamento (MPa) */
  fy: number;
}

/** Propriedades de seção informadas pelo fabricante, por espessura. As ausentes são estimadas pela geometria. */
export interface PropsColuna {
  /** Área bruta (mm²) */
  area?: number;
  /** Área efetiva (mm²), já descontando furos e flambagem local; se faltar, usa 0,85 × área bruta */
  areaEfetiva?: number;
  /** Inércias (mm⁴): ix para flambagem no sentido do corredor, iy no plano do quadro */
  ix?: number;
  iy?: number;
}

export interface PropsLongarina {
  /** Área (mm²), usada para o peso */
  area?: number;
  /** Inércia (mm⁴) e módulo resistente (mm³) em torno do eixo horizontal */
  ix?: number;
  wx?: number;
}

export interface PerfilColuna {
  id: string;
  nome: string;
  /** Largura da face frontal (mm) */
  b: number;
  /** Profundidade das abas (mm) */
  d: number;
  /** Espessuras de chapa disponíveis (mm) */
  espessuras: number[];
  /** Propriedades reais por espessura; a chave é a espessura como texto, ex.: "2.25" */
  props?: Record<string, PropsColuna>;
}

export interface PerfilLongarina {
  id: string;
  nome: string;
  /** Altura do perfil (mm) */
  h: number;
  /** Largura do perfil (mm) */
  b: number;
  espessuras: number[];
  /** Propriedades reais por espessura; a chave é a espessura como texto, ex.: "1.5" */
  props?: Record<string, PropsLongarina>;
}

export interface Catalogo {
  acos: Aco[];
  colunas: PerfilColuna[];
  longarinas: PerfilLongarina[];
  sapatas: string[];
  travessas: string[];
}

// As listas são alteradas no lugar por definirCatalogo(), para que todos os módulos vejam a troca.
export const ACOS: Aco[] = [
  { id: 'ZAR-230', nome: 'ZAR 230 (fy 230 MPa)', fy: 230 },
  { id: 'ZAR-280', nome: 'ZAR 280 (fy 280 MPa)', fy: 280 },
  { id: 'ZAR-345', nome: 'ZAR 345 (fy 345 MPa)', fy: 345 },
];

export const PERFIS_COLUNA: PerfilColuna[] = [
  { id: 'A', nome: 'A', b: 80, d: 60, espessuras: [1.8, 2.0, 2.25, 2.65] },
  { id: 'B', nome: 'B', b: 100, d: 70, espessuras: [1.8, 2.0, 2.25, 2.65, 3.0] },
  { id: 'C', nome: 'C', b: 120, d: 80, espessuras: [2.0, 2.25, 2.65, 3.0] },
  { id: 'D', nome: 'D', b: 140, d: 90, espessuras: [2.25, 2.65, 3.0] },
];

export const PERFIS_LONGARINA: PerfilLongarina[] = [
  { id: 'LC80', nome: 'Caixão 80x50', h: 80, b: 50, espessuras: [1.5, 1.8, 2.0] },
  { id: 'LC100', nome: 'Caixão 100x50', h: 100, b: 50, espessuras: [1.5, 1.8, 2.0] },
  { id: 'LC120', nome: 'Caixão 120x50', h: 120, b: 50, espessuras: [1.5, 1.8, 2.0, 2.25] },
  { id: 'LC140', nome: 'Caixão 140x50', h: 140, b: 50, espessuras: [1.5, 1.8, 2.0, 2.25] },
  { id: 'LC160', nome: 'Caixão 160x50', h: 160, b: 50, espessuras: [1.8, 2.0, 2.25] },
];

/** Perfis de versões anteriores do catálogo embutido e o equivalente atual (para projetos já salvos). */
export const PERFIS_ANTIGOS: Record<string, string> = { C80: 'A', C100: 'B', C120: 'C', 'H5-42x112': 'LC120', 'H5-50x122': 'LC120' };

export const SAPATAS: string[] = ['Sapata RD'];
export const TRAVESSAS: string[] = ['CE#1,2'];

/** Preços unitários padrão para projetos novos (vêm do catalogo.json, campo "precos"). */
export const PRECOS_PADRAO: Record<string, number> = {};

let origem = 'embutido (exemplo)';
/** De onde veio o catálogo em uso (aparece no resumo e no relatório). */
export const origemCatalogo = (): string => origem;

export const catalogoAtual = (): Catalogo => ({
  acos: ACOS.map((a) => ({ ...a })),
  colunas: PERFIS_COLUNA.map((p) => ({ ...p, espessuras: [...p.espessuras] })),
  longarinas: PERFIS_LONGARINA.map((p) => ({ ...p, espessuras: [...p.espessuras] })),
  sapatas: [...SAPATAS],
  travessas: [...TRAVESSAS],
});

const texto = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= 80;
const positivo = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
const espessurasOk = (v: unknown): v is number[] => Array.isArray(v) && v.length > 0 && v.every(positivo);
const unicos = <T extends { id: string }>(lista: T[]): T[] => lista.filter((x, i) => lista.findIndex((y) => y.id === x.id) === i);

/** Mantém só os números positivos das chaves conhecidas, por espessura. */
function lerProps(v: unknown, chaves: string[]): Record<string, Record<string, number>> | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const saida: Record<string, Record<string, number>> = {};
  for (const [esp, valores] of Object.entries(v as Record<string, unknown>)) {
    if (!valores || typeof valores !== 'object' || !positivo(parseFloat(esp))) continue;
    const ok = Object.fromEntries(Object.entries(valores as Record<string, unknown>).filter(([k, x]) => chaves.includes(k) && positivo(x))) as Record<string, number>;
    if (Object.keys(ok).length) saida[String(parseFloat(esp))] = ok;
  }
  return Object.keys(saida).length ? saida : undefined;
}
const comProps = <T extends object>(perfil: T, props: Record<string, Record<string, number>> | undefined): T => (props ? { ...perfil, props } : perfil);

function trocar<T>(alvo: T[], novos: T[]): boolean {
  if (!novos.length) return false;
  alvo.length = 0;
  alvo.push(...novos);
  return true;
}

/**
 * Substitui o catálogo embutido. Cada lista é opcional: as ausentes (ou sem nenhum item válido)
 * ficam como estão. Itens malformados são ignorados. Devolve as listas que foram trocadas.
 */
export function definirCatalogo(json: unknown, nomeOrigem = 'personalizado'): string[] {
  const j = (json && typeof json === 'object' ? json : {}) as Record<string, unknown>;
  const lista = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
  const trocadas: string[] = [];

  const acos = unicos(
    lista(j.acos)
      .filter((a) => texto(a.id) && positivo(a.fy))
      .map((a) => ({ id: a.id as string, nome: texto(a.nome) ? a.nome : `${a.id} (fy ${a.fy} MPa)`, fy: a.fy as number })),
  );
  if (trocar(ACOS, acos)) trocadas.push('acos');

  const colunas = unicos(
    lista(j.colunas)
      .filter((p) => texto(p.id) && positivo(p.b) && positivo(p.d) && espessurasOk(p.espessuras))
      .map((p) => comProps({ id: p.id as string, nome: texto(p.nome) ? p.nome : (p.id as string), b: p.b as number, d: p.d as number, espessuras: [...(p.espessuras as number[])].sort((x, y) => x - y) }, lerProps(p.props, ['area', 'areaEfetiva', 'ix', 'iy']))),
  );
  if (trocar(PERFIS_COLUNA, colunas)) trocadas.push('colunas');

  const longarinas = unicos(
    lista(j.longarinas)
      .filter((p) => texto(p.id) && positivo(p.h) && positivo(p.b) && espessurasOk(p.espessuras))
      .map((p) => comProps({ id: p.id as string, nome: texto(p.nome) ? p.nome : (p.id as string), h: p.h as number, b: p.b as number, espessuras: [...(p.espessuras as number[])].sort((x, y) => x - y) }, lerProps(p.props, ['area', 'ix', 'wx']))),
  );
  if (trocar(PERFIS_LONGARINA, longarinas)) trocadas.push('longarinas');

  const nomes = (v: unknown) => [...new Set((Array.isArray(v) ? v : []).filter(texto).map((s) => s.trim()))];
  if (trocar(SAPATAS, nomes(j.sapatas))) trocadas.push('sapatas');
  if (trocar(TRAVESSAS, nomes(j.travessas))) trocadas.push('travessas');

  if (j.precos && typeof j.precos === 'object') {
    const validos = Object.entries(j.precos as Record<string, unknown>).filter(([, v]) => typeof v === 'number' && Number.isFinite(v) && v >= 0) as [string, number][];
    if (validos.length) {
      for (const k of Object.keys(PRECOS_PADRAO)) delete PRECOS_PADRAO[k];
      Object.assign(PRECOS_PADRAO, Object.fromEntries(validos));
      trocadas.push('precos');
    }
  }

  if (trocadas.length) origem = nomeOrigem;
  return trocadas;
}

export const aco = (id: string): Aco => ACOS.find((a) => a.id === id) ?? ACOS[ACOS.length - 1];
export const perfilColuna = (id: string): PerfilColuna => PERFIS_COLUNA.find((p) => p.id === id) ?? PERFIS_COLUNA[0];
export const perfilLongarina = (id: string): PerfilLongarina => PERFIS_LONGARINA.find((p) => p.id === id) ?? PERFIS_LONGARINA[0];

/** Código da coluna como na planilha de dimensionamento, ex.: "C100#1,80". */
export const codigoColuna = (perfilId: string, espessura: number): string =>
  `${perfilColuna(perfilId).nome}#${espessura.toFixed(2).replace('.', ',')}`;

/** Código da longarina como na planilha de dimensionamento, ex.: "H5 42x112 #1,5mm". */
export const codigoLongarina = (perfilId: string, espessura: number): string =>
  `${perfilLongarina(perfilId).nome} #${String(espessura).replace('.', ',')}mm`;
