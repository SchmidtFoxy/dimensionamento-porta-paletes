// Cena 3D do porta-paletes (motor próprio em WebGL2, ver src/motor/) com câmera guiada por etapa.
// Unidades: o modelo é em mm; a cena é em metros. X = comprimento da fileira,
// Y = altura, Z = profundidade. A "frente" da estrutura fica no lado +Z.

import { ALTURA_PALETE, acessorios, geometria, todosPlanos, paineisTravamento, pisoNoVao, planosDoVao, xsPaletes } from './calculo.ts';
import { type Acabamento, type Peca, pecasCarga, pecasPalete, posicoesPalete, sorteio, tipoDaPosicao, tom } from './cargas.ts';
import { type Cenario, cenario } from './cenario.ts';
import { perfilLongarina } from './catalogo.ts';
import { type CuboVista, type FaceCubo, criarCuboVista } from './cuboVista.ts';
import { corDoTipo, tiposDeModulo, type TiposDoProjeto } from './tiposModulo.ts';
import { geometriaDriveIn, trilhoDe } from './driveIn.ts';
import { coberturaGeo } from './calculo.ts';
import { fluxoDe, geometriaFluxo, sistemaDe } from './fluxo.ts';
import { geometriaMezanino, pilarDe, vigaDe } from './mezanino.ts';
import { enderecamento } from './enderecos.ts';
import type { ClassePeca, EtapaMontagem, PecaBim } from './bim.ts';
import { etapasMontagem, pecasCobertura, pecasDoProjeto } from './bimProdutos.ts';
import { cenaParaPlanta, svgPlantaGalpao } from './plantaGalpao.ts';
import { baseadoEmPortaPaletes, type CargaPosicao, type RackConfig } from './modelo.ts';
import { Caminhada, type Obstaculo2D } from './motor/caminhada.ts';
import { caixa, cilindro } from './motor/geometrias.ts';
import { type Caixa, type Quat, type V3, QUAT_ID, comprimento, corLinear, corSrgb, esfericaDe, girar, interpolar, normalizar, quatEixo, quatMult, raioCaixa, somar, escalar, subtrair, vetorDe, vetorial } from './motor/matematica.ts';

/** Vistas extras de uma peça no catálogo: ela sozinha e o produto inteiro com um anel marcando onde ela fica */
export interface VistasExtras {
  isolada?: string;
  produto?: string;
}
import { type Material, Linhas3D, Lote3D, Motor, type Objeto3D, Rotulo3D, material } from './motor/motor.ts';
import { Orbita } from './motor/orbita.ts';
import { GARFO_CONTRA, GARFO_RETRATIL, type Parte, caminhao, carrinho, contrabalancada, pessoa, retratil } from './modelos3d.ts';
import { type Agente, type AmostraOperacao, CELULA_CALOR, type Indicadores, Simulacao } from './simulacao.ts';

const MM = 0.001;
const BRANCO: V3 = [1, 1, 1];
const GEO_CAIXA = caixa();
const GEO_CILINDRO = cilindro(18);
const GIRO_DEITADO = quatEixo([0, 0, 1], Math.PI / 2);
/** Acima disso, paletes e cargas são desenhados com menos peças (celulares e projetos grandes) */
const LIMITE_DETALHE = 1500;
const LIMITE_DETALHE_SIMULANDO = 600;

/** Situação da montagem em 3D, para a barra de controles */
export interface EstadoMontagem {
  etapa: number;
  total: number;
  titulo: string;
  texto: string;
  tocando: boolean;
  /** Peças desta etapa */
  pecas: number;
  /** A câmera acompanha a montagem (de perto na primeira peça de cada etapa, depois abre) */
  cameraGuiada: boolean;
}

/** Identifica uma peça entre duas listas geradas do mesmo projeto (classe + centro) */
const chavePeca = (p: PecaBim): string => `${p.classe}|${Math.round(p.c[0])}|${Math.round(p.c[1])}|${Math.round(p.c[2])}|${p.rotX ?? 0}|${p.rotZ ?? 0}`;

/** Tempo de queda de cada peça até o lugar (s) e de quanto acima ela vem (mm) */
const QUEDA_S = 0.7;
const QUEDA_MM = 2200;
/** Intervalo entre as peças do primeiro conjunto de cada etapa, montado peça por peça (s) */
const PASSO_DETALHE_S = 0.55;
/** Ordem de colocação dentro do conjunto mostrado de perto */
const ORDEM_DETALHE: Partial<Record<ClassePeca, number>> = { sapata: 0, coluna: 1, pilar: 1, travessa: 2, diagonal: 3, longarina: 4, braco: 4, trilho: 5, vigaPrincipal: 4, vigaSecundaria: 5 };
/** Material e cor de cada classe de peça na montagem */
const MAT_MONTAGEM: Partial<Record<ClassePeca, string>> = {
  coluna: 'coluna', pilar: 'coluna', sapata: 'sapata', longarina: 'longarina', piso: 'longarina', trilho: 'longarina', vigaPrincipal: 'longarina', vigaSecundaria: 'longarina', escada: 'longarina',
  tela: 'tela', protetor: 'seguranca', guardRail: 'seguranca', guardaCorpo: 'seguranca', portao: 'seguranca', guiaPiso: 'seguranca',
  pista: 'chapa', pisoMezanino: 'chapa', degrau: 'chapa', telha: 'telha',
};
const COM_COR_LONGARINA = new Set<ClassePeca>(['longarina', 'trilho', 'vigaPrincipal', 'vigaSecundaria', 'escada']);
const COR_MONTAGEM: Partial<Record<ClassePeca, number>> = { piso: 0x8a96a8, pista: 0x9aa3b0, pisoMezanino: 0x8e98a6, degrau: 0x6b7480 };

export type NomePose = 'projeto' | 'layout' | 'dimensoes' | 'colunas' | 'planos' | 'paletes' | 'cores' | 'galpao' | 'checklist' | 'resumo' | 'planta';

/** Conversão de cor sRGB para linear com memória (as cargas repetem muito as mesmas cores). */
const memoCor = new Map<number, V3>();
function corL(hex: number): V3 {
  let c = memoCor.get(hex);
  if (!c) {
    c = corLinear(hex);
    memoCor.set(hex, c);
  }
  return c;
}
const hexDe = (css: string): number => parseInt(css.replace('#', ''), 16) || 0xc9a877;

/** Peças do modelo 3D de um agente da simulação, conforme o estado dele. */
function modeloDe(a: Agente): Parte[] {
  switch (a.tipo) {
    case 'retratil':
      return retratil(a.garfo, a.avanco);
    case 'contrabalancada':
      return contrabalancada(a.garfo);
    case 'caminhao':
      return caminhao(a.portaAberta, [0x2d6cdf, 0xd23c2d, 0xeceff3, 0x2e9e5b][a.id % 4]);
    case 'pessoa':
      return pessoa(a.passo, a.andando, a.carrinho !== null ? 0xf6a21a : 0xd8f23a, a.abaixada);
  }
}

/**
 * Desenha o que se move (veículos, pessoas, paletes soltos): lotes fixos, um por forma e acabamento,
 * esvaziados e preenchidos de novo a cada quadro (sem criar objetos novos na placa de vídeo).
 */
class DesenhistaDinamico {
  private lotes = new Map<string, Lote3D>();
  private readonly motor: Motor;
  private readonly mats: Record<string, Material>;
  constructor(motor: Motor, mats: Record<string, Material>) {
    this.motor = motor;
    this.mats = mats;
  }
  private lote(forma: 'caixa' | 'cilindro', acabamento: Acabamento): Lote3D {
    const chave = forma + ':' + acabamento;
    let l = this.lotes.get(chave);
    if (!l) {
      l = new Lote3D(forma === 'caixa' ? GEO_CAIXA : GEO_CILINDRO, this.mats[acabamento], 512);
      if (acabamento === 'filme') l.projetaSombra = false;
      this.lotes.set(chave, l);
      this.motor.adicionar(l);
    }
    return l;
  }
  limpar(): void {
    for (const l of this.lotes.values()) l.limpar();
  }
  /** Peças de um modelo (metros, frente em +X) colocadas em (x, y, z) virado para `giro`. */
  objeto(partes: Parte[], x: number, y: number, z: number, giro: number): void {
    const q = quatEixo([0, 1, 0], -giro);
    for (const p of partes) {
      const o = girar(q, p.pos);
      this.lote(p.forma, p.acabamento).adicionar([x + o[0], y + o[1], z + o[2]], p.tam, p.rot ? quatMult(q, p.rot) : q, corL(p.cor));
    }
  }
  /** Peças de palete/carga (mm, origem na base do palete) em (x, y, z) metros, giradas `giro` em torno de Y. */
  pecas(pecas: Peca[], x: number, y: number, z: number, giro: number): void {
    const q = quatEixo([0, 1, 0], giro);
    for (const p of pecas) {
      let rot: Quat = p.deitadoX ? GIRO_DEITADO : QUAT_ID;
      if (p.giroY) rot = quatMult(quatEixo([0, 1, 0], p.giroY), rot);
      const o = girar(q, [p.x * MM, p.y * MM, p.z * MM]);
      this.lote(p.forma, p.acabamento).adicionar([x + o[0], y + o[1], z + o[2]], [p.sx * MM, p.sy * MM, p.sz * MM], quatMult(q, rot), corL(p.cor));
    }
  }
  destruir(): void {
    for (const l of this.lotes.values()) this.motor.remover(l);
    this.lotes.clear();
  }
}

/** Acabamentos das peças de carga (a cor vem de cada peça). */
function materiaisCarga(): Record<Acabamento, Material> {
  return {
    fosco: material({ rugosidade: 0.9 }),
    pintado: material({ metal: 0.25, rugosidade: 0.42 }),
    metal: material({ metal: 0.75, rugosidade: 0.35 }),
    plastico: material({ rugosidade: 0.45 }),
    filme: material({ rugosidade: 0.2, transparente: true, opacidade: 0.2, escreveProfundidade: false }),
  };
}

/** Junta as peças de paletes e cargas em lotes (um por forma e acabamento), para desenhar tudo de uma vez. */
class MontadorCargas {
  private mapa = new Map<string, Lote3D>();
  private readonly mats: Record<Acabamento, Material>;
  constructor(mats: Record<Acabamento, Material>) {
    this.mats = mats;
  }
  /** Peças com origem na base do palete; (x, y, z) é onde o palete fica, em mm. */
  adicionar(pecas: Peca[], x: number, y: number, z: number): void {
    for (const p of pecas) {
      const chave = p.forma + ':' + p.acabamento;
      let l = this.mapa.get(chave);
      if (!l) {
        l = new Lote3D(p.forma === 'caixa' ? GEO_CAIXA : GEO_CILINDRO, this.mats[p.acabamento], 1024);
        if (p.acabamento === 'filme') l.projetaSombra = false;
        this.mapa.set(chave, l);
      }
      let rot: Quat = p.deitadoX ? GIRO_DEITADO : QUAT_ID;
      if (p.giroY) rot = quatMult(quatEixo([0, 1, 0], p.giroY), rot);
      l.adicionar([(x + p.x) * MM, (y + p.y) * MM, (z + p.z) * MM], [p.sx * MM, p.sy * MM, p.sz * MM], rot, corL(p.cor));
    }
  }
  /** Lotes prontos; o filme (transparente) por último, para ficar por cima das caixas. */
  lotes(): Lote3D[] {
    return [...this.mapa.entries()].sort(([a], [b]) => Number(a.endsWith('filme')) - Number(b.endsWith('filme'))).map(([, l]) => l);
  }
}

export interface OpcoesCena {
  planoSelId: string | null;
  destacarPlano: boolean;
  mostrarCotas: boolean;
  /** Módulo selecionado (menu de tipo aberto): ganha um contorno */
  modSel: { bloco: number; mod: number; nivel?: string | null } | null;
  /** Vários módulos selecionados: contorno em cada um */
  varios?: { bloco: number; mod: number }[];
}

/** Lote de caixas com medidas em mm (convertidas para metros na hora de acrescentar). */
class LoteMM extends Lote3D {
  add(x: number, y: number, z: number, sx: number, sy: number, sz: number, rotX = 0, cor: V3 = BRANCO): void {
    this.adicionar([x * MM, y * MM, z * MM], [sx * MM, sy * MM, sz * MM], rotX ? quatEixo([1, 0, 0], rotX) : QUAT_ID, cor);
  }
  /** Como `add`, girando em torno do eixo Z (peças no plano da frente, como o travamento em X). */
  addZ(x: number, y: number, z: number, sx: number, sy: number, sz: number, rotZ: number, cor: V3 = BRANCO): void {
    this.adicionar([x * MM, y * MM, z * MM], [sx * MM, sy * MM, sz * MM], quatEixo([0, 0, 1], rotZ), cor);
  }
}

/** Grade do piso: linhas a cada metro, com as linhas centrais destacadas. */
function grade(tamanho: number, corCentro: number, corLinha: number): Linhas3D {
  const l = new Linhas3D();
  const meio = tamanho / 2;
  const cc = corLinear(corCentro);
  const cl = corLinear(corLinha);
  for (let i = -meio; i <= meio; i++) {
    const cor = i === 0 ? cc : cl;
    l.segmento([i, 0.002, -meio], [i, 0.002, meio], cor);
    l.segmento([-meio, 0.002, i], [meio, 0.002, i], cor);
  }
  return l;
}

export class Cena3D {
  private motor: Motor;
  private orbita: Orbita;
  private anim: { p0: V3; t0: V3; p1: V3; t1: V3; inicio: number; dur: number } | null = null;
  private quadro = 0;
  private ultimoQuadro = 0;
  /** Celular/tablet (toque): resolução e sombra mais leves */
  private readonly toque = window.matchMedia('(pointer: coarse)').matches;
  /** Densidade de pixels em uso; cai sozinha se os quadros ficarem lentos */
  private densidade = Math.min(window.devicePixelRatio || 1, window.matchMedia('(pointer: coarse)').matches ? 1.5 : 2);
  /** Há algo novo para desenhar (com a cena parada, não redesenha à toa: poupa bateria e esquenta menos) */
  private redesenhar = true;
  private ultimoDesenho = 0;
  private camAnterior = '';
  private medida = { quadros: 0, tempo: 0 };
  private observador: ResizeObserver;
  /** Objetos da estrutura, refeitos a cada alteração do projeto */
  private daEstrutura: Objeto3D[] = [];
  private cfg: RackConfig | null = null;
  private piso: Lote3D;
  private matPiso = material({ cor: corLinear(0x2b313c), rugosidade: 0.95 });
  private grades: Linhas3D[];
  private opcoes: OpcoesCena | null = null;
  /** Há alteração pendente: a estrutura é reconstruída no próximo quadro visível */
  private sujo = false;
  /** Caixas clicáveis de cada módulo, com a faixa de altura (mm) de cada nível */
  private alvos: { caixa: Caixa; bloco: number; mod: number; fileira: number; niveis: { id: string; base: number }[] }[] = [];
  /** Endereçamento do projeto atual (para a dica ao passar o mouse) */
  private enderecos: ReturnType<typeof enderecamento> | null = null;
  private elDica: HTMLElement;
  private readonly container: HTMLElement;
  private caminhada: Caminhada;
  private cubo: CuboVista;
  /** Troca de vista pelo cubo: gira em volta do alvo (em coordenadas esféricas) */
  private animEsf: { alvo: V3; de: { raio: number; teta: number; fi: number }; para: { raio: number; teta: number; fi: number }; inicio: number; dur: number } | null = null;
  private temaClaro = false;
  /** Galpão desenhado (null sem galpão) e as paredes que somem quando a câmera está do lado de fora */
  private galpao: Cenario | null = null;
  /** Simulação da operação (null = parada) */
  private sim: Simulacao | null = null;
  private assinaturaSim = '';
  /** Velocidade da simulação (1 = tempo real) e pausa */
  velocidadeSimulacao = 1;
  /** Mostra no piso por onde mais se circula durante a simulação */
  mostrarCalor = false;
  /** Pinta as longarinas de cada módulo com a cor do tipo (A01, A02…) */
  private corPorTipo = false;
  /** Tipos do projeto (para a cor e para a dica do mouse) */
  private tipos: TiposDoProjeto | null = null;
  /** Tipos de módulo em foco: destacados (caixa translúcida e contorno) e, com `isolar`, só eles aparecem */
  private focoTipo: { codigos: string[]; isolar: boolean } | null = null;
  /** Gerando uma imagem de apresentação: sem placas de rua e de carga */
  private semRotulos = false;
  private loteCalor: Lote3D | null = null;
  /** Régua: pontos marcados (até 2) e os objetos que desenham a medida */
  private medicao: { pontos: V3[]; objs: Objeto3D[] } | null = null;
  aoMudarMedicao: ((ativa: boolean) => void) | null = null;
  /** Modo apresentação: a câmera passeia sozinha por uma sequência de trechos (chegar e deslizar) */
  private apresentacao: { trechos: { p: V3; t: V3; dur: number }[]; i: number } | null = null;
  aoMudarApresentacao: ((ativa: boolean) => void) | null = null;
  /** Montagem em 3D: a estrutura se monta etapa por etapa (peças do BIM caindo no lugar) */
  private montagem: {
    etapa: number;
    t: number;
    tocando: boolean;
    espera: number;
    pecas: PecaBim[];
    etapas: EtapaMontagem[];
    /** Peças da etapa atual, com o instante (s) em que cada uma começa a cair */
    atuais: { p: PecaBim; inicio: number }[];
    duracao: number;
    lotes: Map<string, LoteMM>;
    origem: [number, number];
    corLong: V3;
    /** Peças da etapa atual numa cor de destaque (imagens do manual) */
    destacar?: boolean;
    /** Movimentos da câmera guiada nesta etapa: no instante t (s), vai até p olhando para alvo */
    cenas?: { t: number; p: V3; alvo: V3; dur: number; feito?: boolean }[];
    /** Grupo mostrado de perto (peça por peça), pintado em destaque durante a etapa */
    realce?: number | null;
    /** Catálogo de peças: tudo montado, só esta classe em destaque */
    realceClasse?: ClassePeca;
    /** …e, dela, só estas peças (chave classe + centro); sem isso, a classe inteira */
    realcePecas?: Set<string>;
    /** Catálogo em sequência: só estas classes aparecem (as peças até a destacada, somando conforme a montagem) */
    classesVisiveis?: Set<ClassePeca>;
    /** Catálogo em sequência: só as peças deste recorte (um pedaço da estrutura em volta do exemplo) */
    recorte?: (p: PecaBim) => boolean;
  } | null = null;
  /** A câmera acompanha a montagem; desliga quando a pessoa mexe na vista */
  private cameraGuiada = true;
  private matDestaque = material({ cor: corLinear(0xe0218a), metal: 0.15, rugosidade: 0.5 });
  aoMudarMontagem: ((e: EstadoMontagem | null) => void) | null = null;
  /** Minimapa dos modos Andar e Dirigir: planta pequena com a posição de quem anda */
  private minimapa: { el: HTMLElement; marca: SVGGElement; escala: number } | null = null;
  /** Empilhadeira dirigida pelo usuário (modo Dirigir) */
  private jogador: DesenhistaDinamico | null = null;
  /** Dirigindo: carga de cada posição (o usuário tira e põe paletes) e o palete nos garfos */
  private estadoJogo: Map<string, CargaPosicao> | null = null;
  private nosGarfos: { tipo: Exclude<CargaPosicao, 'vazio'>; semente: number } | null = null;
  /** Mensagem curta para o usuário (pegou, deixou, não achou posição) */
  aoAvisar: ((texto: string) => void) | null = null;
  private ultimoCalor = 0;
  simulacaoPausada = false;
  private dinamico: DesenhistaDinamico | null = null;
  private versaoCargas = 0;
  private ultimoRedesenhoCargas = 0;
  /** Lotes das cargas nas estruturas (refeitos sozinhos quando a simulação mexe nos paletes) */
  private lotesCargas: Lote3D[] = [];
  /** Tesouras e terças: só aparecem com a câmera abaixo do telhado */
  private telhado: Lote3D | null = null;
  private paredes: { lote: Lote3D; eixo: 0 | 2; valor: number; sinal: 1 | -1 }[] = [];
  /** Raio (m) que enquadra tudo o que está na cena: estrutura ou galpão */
  private raioCena = 20;
  private centroCena: V3 = [0, 0, 0];
  /** Avisado quando o modo andar liga ou desliga (inclusive pelo Esc) */
  aoMudarCaminhada: ((ativa: boolean) => void) | null = null;
  /** Chamado quando o usuário clica (sem arrastar) em um módulo */
  /** Chamado no clique em um módulo; `nivel` é 'piso', o id do nível, ou null se o módulo não tem carga */
  /** `somar`: Shift/Ctrl/Cmd apertado (marca vários) */
  aoClicarModulo: ((bloco: number, mod: number, nivel: string | null, somar: boolean) => void) | null = null;

  private mats: Record<string, Material> = {
    coluna: material({ metal: 0.35, rugosidade: 0.5 }),
    longarina: material({ metal: 0.3, rugosidade: 0.5 }),
    travamento: material({ metal: 0.5, rugosidade: 0.45 }),
    sapata: material({ cor: corLinear(0x3a3f4a), metal: 0.6, rugosidade: 0.5 }),
    palete: material({ cor: corLinear(0x9a7448), rugosidade: 0.9 }),
    carga: material({ rugosidade: 0.85 }),
    faixa: material({ semLuz: true, transparente: true, opacidade: 0.45, escreveProfundidade: false }),
    seguranca: material({ cor: corLinear(0xf2c21b), metal: 0.2, rugosidade: 0.6 }),
    // chapas (pisos, degraus, pistas): a cor vem de cada peça
    chapa: material({ metal: 0.35, rugosidade: 0.6 }),
    tela: material({ cor: corLinear(0xa9c1d6), semLuz: true, transparente: true, opacidade: 0.22, escreveProfundidade: false }),
    nivel: material({ cor: corLinear(0x5ad1ff), semLuz: true, transparente: true, opacidade: 0.13, escreveProfundidade: false }),
    // cargas: a cor vem de cada peça; o material só define o acabamento
    ...materiaisCarga(),
    // galpão
    concreto: material({ cor: corLinear(0x9ba1a8), rugosidade: 0.85 }),
    pisoGalpao: material({ cor: corLinear(0xa9aeb3), rugosidade: 0.7 }),
    parede: material({ cor: corLinear(0xd6dce3), metal: 0.3, rugosidade: 0.55 }),
    aco: material({ cor: corLinear(0x5c6672), metal: 0.6, rugosidade: 0.45 }),
    porta: material({ cor: corLinear(0x8e9aa8), metal: 0.4, rugosidade: 0.5 }),
    borracha: material({ cor: corLinear(0x1d2026), rugosidade: 0.9 }),
    pintura: material({ rugosidade: 0.7 }),
    telha: material({ cor: corLinear(0xc9d3de), metal: 0.3, rugosidade: 0.5, transparente: true, opacidade: 0.38, escreveProfundidade: false }),
    pedestre: material({ cor: corLinear(0x2e9e5b), semLuz: true, transparente: true, opacidade: 0.55, escreveProfundidade: false }),
  };

  constructor(container: HTMLElement) {
    this.container = container;
    const canvas = document.createElement('canvas');
    canvas.style.display = 'block';
    this.motor = new Motor(canvas); // lança erro sem WebGL2: o app cai para as vistas 2D
    container.appendChild(canvas);
    const m = this.motor;

    m.hemisferio = { ceu: escalar(corLinear(0xdfe8ff), 1.15), chao: escalar(corLinear(0x3a3f4a), 1.15) };
    m.luz.cor = [2.1, 2.1, 2.1];
    this.definirTema(false);

    this.piso = new Lote3D(GEO_CAIXA, this.matPiso, 1);
    this.piso.adicionar([0, -0.01, 0], [600, 0.02, 600]);
    this.piso.projetaSombra = false;
    this.piso.ordem = -1;
    m.adicionar(this.piso);
    this.grades = [grade(200, 0x4a5262, 0x353c49), grade(200, 0x8b97a8, 0xb4bdc9)];
    this.grades[1].visivel = false;
    this.grades.forEach((g) => m.adicionar(g));

    m.camera.posicao = [-8, 7, 14];
    this.orbita = new Orbita(m.camera, canvas);
    this.orbita.amortecimento = 0.08;
    this.orbita.anguloPolarMax = Math.PI / 2 - 0.02;
    this.orbita.distanciaMin = 0.8;
    this.orbita.distanciaMax = 180;
    this.orbita.velocidadeGiroAuto = 0.6;
    // zoom e duplo clique miram o que estiver sob o cursor (estrutura ou piso)
    this.orbita.pontoSob = (x, y) => this.pontoNaCena(x, y);
    this.orbita.aoIniciar = () => {
      this.anim = null;
      this.animEsf = null;
      this.orbita.giroAuto = false;
      if (this.montagem && this.cameraGuiada) {
        this.cameraGuiada = false;
        this.avisarMontagem();
      }
    };
    this.orbita.aoTerminar = () => this.recentrarGiroscopio();
    this.caminhada = new Caminhada(m.camera, canvas, container);
    this.cubo = criarCuboVista(
      (face) => this.verDe(face),
      (dx, dy) => {
        this.anim = null;
        this.animEsf = null;
        this.orbita.giroAuto = false;
        this.orbita.girarArrastando(dx, dy, this.motor.canvas.clientHeight);
      },
    );
    container.append(this.cubo.el);
    this.caminhada.aoSair = () => this.alternarCaminhada();
    this.caminhada.aoAcao = () => this.acaoGarfo();

    // dica ao passar o mouse: endereço da posição sob o cursor (só com mouse; no toque, o clique abre o menu)
    this.elDica = document.createElement('div');
    this.elDica.className = 'rc-dica-3d';
    this.elDica.hidden = true;
    container.append(this.elDica);
    let pendente: PointerEvent | null = null;
    canvas.addEventListener('pointermove', (ev) => {
      if (ev.pointerType !== 'mouse') return;
      if (!pendente) requestAnimationFrame(() => {
        const e = pendente;
        pendente = null;
        if (e) this.mostrarDica(e);
      });
      pendente = ev;
    });
    canvas.addEventListener('pointerleave', () => (this.elDica.hidden = true));
    canvas.addEventListener('pointerdown', () => (this.elDica.hidden = true));

    // clique simples (sem arrastar) em um módulo
    let px = 0;
    let py = 0;
    let t0 = 0;
    canvas.addEventListener('pointerdown', (ev) => {
      px = ev.clientX;
      py = ev.clientY;
      t0 = performance.now();
    });
    canvas.addEventListener('pointerup', (ev) => {
      if (ev.button !== 0 || Math.hypot(ev.clientX - px, ev.clientY - py) > 5 || performance.now() - t0 > 600) return;
      if (this.medicao) {
        this.cliqueMedida(ev.clientX, ev.clientY);
        return;
      }
      const alvo = this.moduloEm(ev.clientX, ev.clientY);
      if (alvo) this.aoClicarModulo?.(alvo.bloco, alvo.mod, alvo.nivel, ev.shiftKey || ev.ctrlKey || ev.metaKey);
    });

    // mudar o tamanho do canvas apaga o desenho: redesenha na hora (o observador roda antes da tela ser
    // pintada), senão aparece um quadro vazio — era o "pisca" ao mexer na gaveta do celular
    this.observador = new ResizeObserver(() => {
      if (this.redimensionar() && this.cfg) this.desenhar();
    });
    this.observador.observe(container);
    this.redimensionar();
    // mexer na vista (fora dos botões) interrompe a apresentação
    const interromper = (ev: Event): void => {
      if (!this.apresentacao) return;
      const alvo = ev.target as HTMLElement | null;
      if (alvo?.closest?.('.rc-ferr3d, .rc-sim, button')) return;
      this.pararApresentacao();
    };
    for (const ev of ['pointerdown', 'wheel']) container.addEventListener(ev, interromper, { passive: true });
    window.addEventListener('keydown', (ev) => {
      if (this.apresentacao && ev.key !== 'Shift') this.pararApresentacao();
      if (this.medicao && ev.key === 'Escape') this.alternarMedicao();
    });
    // qualquer toque, clique ou rolagem na vista pode mudar algo (destaque, menu): desenha de novo
    for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'keydown']) container.addEventListener(ev, () => (this.redesenhar = true), { passive: true });

    const laco = (agora: number) => {
      this.quadro = requestAnimationFrame(laco);
      const dt = this.ultimoQuadro ? (agora - this.ultimoQuadro) / 1000 : 1 / 60;
      this.ultimoQuadro = agora;
      if (!this.container.clientWidth) return;
      if (this.sujo) {
        this.reconstruir();
        this.redesenhar = true;
      }
      if (this.sim) this.quadroSimulacao(dt);
      if (this.montagem?.tocando) this.quadroMontagem(dt);
      const cam = this.motor.camera;
      if (this.caminhada.ativa) {
        this.caminhada.atualizar(dt);
        this.moverMinimapa();
        if (this.jogador) {
          const c = this.caminhada;
          this.jogador.limpar();
          this.jogador.objeto(retratil(c.garfo, 0), c.x, 0, c.z, c.rumoModelo);
          if (this.nosGarfos && this.cfg) {
            const { largura: w, profundidade: pd, alturaCarga } = this.cfg.palete;
            const n = this.nosGarfos;
            const pecas = [...pecasPalete(w, pd, ALTURA_PALETE, false, n.semente), ...pecasCarga(tipoDaPosicao(n.tipo, n.semente), w, pd, ALTURA_PALETE, alturaCarga, hexDe(this.cfg.cores.carga), false, n.semente)];
            const r = c.rumoModelo;
            this.jogador.pecas(pecas, c.x + Math.cos(r) * GARFO_RETRATIL, c.garfo, c.z + Math.sin(r) * GARFO_RETRATIL, Math.PI / 2 - r);
          }
        }
        this.desenhar(dt);
        return;
      }
      // apresentação: terminou um trecho, começa o próximo (em volta)
      if (this.apresentacao && !this.anim) {
        const a = this.apresentacao;
        a.i = (a.i + 1) % a.trechos.length;
        const tr = a.trechos[a.i];
        this.anim = { p0: [...cam.posicao], t0: [...cam.alvo], p1: tr.p, t1: tr.t, inicio: performance.now(), dur: tr.dur };
      }
      const animando = !!(this.anim || this.animEsf || this.sim || this.montagem?.tocando);
      if (this.animEsf) {
        const a = this.animEsf;
        const k = Math.min(1, (performance.now() - a.inicio) / a.dur);
        const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
        let dTeta = (a.para.teta - a.de.teta) % (Math.PI * 2);
        if (dTeta > Math.PI) dTeta -= Math.PI * 2;
        if (dTeta < -Math.PI) dTeta += Math.PI * 2;
        cam.alvo = a.alvo;
        cam.posicao = somar(a.alvo, vetorDe({ raio: a.de.raio + (a.para.raio - a.de.raio) * e, teta: a.de.teta + dTeta * e, fi: a.de.fi + (a.para.fi - a.de.fi) * e }));
        if (k >= 1) this.animEsf = null;
      }
      if (this.anim) {
        const k = Math.min(1, (performance.now() - this.anim.inicio) / this.anim.dur);
        const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
        cam.posicao = interpolar(this.anim.p0, this.anim.p1, e);
        cam.alvo = interpolar(this.anim.t0, this.anim.t1, e);
        if (k >= 1) this.anim = null;
      }
      this.orbita.atualizar(dt);
      const p = cam.posicao;
      const a = cam.alvo;
      const assinatura = `${p[0]},${p[1]},${p[2]},${a[0]},${a[1]},${a[2]}`;
      const camMudou = assinatura !== this.camAnterior;
      this.camAnterior = assinatura;
      if (camMudou) {
        const esf = esfericaDe(subtrair(p, a));
        this.cubo.orientar(esf.teta, esf.fi);
      }
      // parado: redesenha só quando algo mudou (e, por garantia, 4 vezes por segundo)
      if (camMudou || animando || this.redesenhar || agora - this.ultimoDesenho > 250) this.desenhar(camMudou || animando ? dt : 0);
      else this.medida = { quadros: 0, tempo: 0 };
    };
    this.quadro = requestAnimationFrame(laco);
  }

  /** Desenha um quadro. `dt` > 0 em movimento contínuo: mede o ritmo e baixa a resolução se estiver lento. */
  private desenhar(dt = 0): void {
    this.cortarParedes();
    this.motor.renderizar();
    this.redesenhar = false;
    this.ultimoDesenho = performance.now();
    if (!(dt > 0 && dt < 0.25)) return;
    const m = this.medida;
    m.quadros++;
    m.tempo += dt;
    if (m.quadros < 45) return;
    // abaixo de ~40 quadros por segundo em movimento: menos pixels (até 1×), o que mais pesa no celular
    if (m.tempo / m.quadros > 1 / 40 && this.densidade > 1) {
      this.densidade = Math.max(1, this.densidade - 0.25);
      this.redimensionar();
    }
    this.medida = { quadros: 0, tempo: 0 };
  }

  /** Ajusta o canvas ao tamanho da área; devolve se mudou. */
  /** Giro lento da câmera em volta do alvo (vídeo da montagem): uma volta a cada ~6 min; false para */
  girarDevagar(ligar: boolean): void {
    this.orbita.velocidadeGiroAuto = ligar ? 0.16 : 0.6;
    this.orbita.giroAuto = ligar;
  }

  /** Tamanho fixo do desenho (ex.: 1280 × 656 ao gravar vídeo); null volta a seguir a área da tela */
  private tamanhoFixo: [number, number] | null = null;
  definirTamanhoFixo(t: [number, number] | null): void {
    this.tamanhoFixo = t;
    this.redimensionar();
  }

  private redimensionar(): boolean {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (!w || !h) return false;
    const c = this.motor.canvas;
    const antes = `${c.width}x${c.height}x${c.style.width}x${c.style.height}`;
    if (this.tamanhoFixo) {
      // desenha no tamanho pedido e mostra reduzido na área, sem distorcer
      const [tw, th] = this.tamanhoFixo;
      this.motor.redimensionar(tw, th, 1);
      const k = Math.min(w / tw, h / th);
      c.style.width = `${Math.round(tw * k)}px`;
      c.style.height = `${Math.round(th * k)}px`;
      this.redesenhar = true;
      return true;
    }
    this.motor.redimensionar(w, h, this.densidade);
    this.redesenhar = true;
    return antes !== `${c.width}x${c.height}x${c.style.width}x${c.style.height}`;
  }

  private limpar(): void {
    for (const o of this.daEstrutura) this.motor.remover(o);
    this.daEstrutura = [];
  }

  private incluir<T extends Objeto3D>(o: T): T {
    this.daEstrutura.push(o);
    return this.motor.adicionar(o);
  }

  /**
   * Ponto da cena sob um ponto da tela: a estrutura mais próxima ou, se não houver, o piso.
   * Usado pelo zoom (que vai em direção a ele) e pelo duplo clique (que passa a girar em volta dele).
   */
  private pontoNaCena(clientX: number, clientY: number): V3 | null {
    const r = this.motor.canvas.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    const { origem, direcao } = this.motor.raio(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    let t = Infinity;
    for (const a of this.alvos) {
      const d = raioCaixa(origem, direcao, a.caixa);
      if (d !== null && d < t) t = d;
    }
    // piso (y = 0); olhando para cima não há piso: usa um ponto à distância do alvo
    if (direcao[1] < -1e-4) t = Math.min(t, -origem[1] / direcao[1]);
    if (!Number.isFinite(t)) t = comprimento(subtrair(this.motor.camera.alvo, origem));
    return somar(origem, escalar(direcao, t));
  }

  /** Módulo sob um ponto da tela (o mais próximo da câmera), se houver. */
  private mostrarDica(ev: PointerEvent): void {
    const el = this.elDica;
    if (ev.buttons || this.caminhada.ativa || this.medicao || !this.enderecos) {
      el.hidden = true;
      return;
    }
    const alvo = this.moduloEm(ev.clientX, ev.clientY);
    const p = alvo && this.enderecos.predioDe(alvo.fileira, alvo.mod);
    if (!alvo || !p) {
      el.hidden = true;
      return;
    }
    const dois = (n: number, k: number) => String(n).padStart(k, '0');
    const nivel = alvo.nivelNumero ? ` · Nível ${alvo.nivelNumero}` : '';
    el.replaceChildren();
    const b = document.createElement('b');
    b.textContent = `Rua ${dois(p.rua, 2)} · Prédio ${dois(p.predio, 3)}${nivel}`;
    const sm = document.createElement('small');
    const codigo = this.tipos?.codigoDe(alvo.bloco, alvo.mod);
    sm.textContent = `Bloco ${alvo.bloco + 1} · Módulo ${alvo.mod + 1}${codigo ? ` · tipo ${codigo}` : ''} — clique para editar`;
    el.append(b, sm);
    el.hidden = false;
    const r = this.container.getBoundingClientRect();
    const x = Math.min(r.width - el.offsetWidth - 8, ev.clientX - r.left + 14);
    const y = Math.max(8, ev.clientY - r.top - el.offsetHeight - 12);
    el.style.transform = `translate(${Math.max(8, x)}px, ${y}px)`;
  }

  private moduloEm(clientX: number, clientY: number): { bloco: number; mod: number; fileira: number; nivel: string | null; nivelNumero: number } | null {
    const r = this.motor.canvas.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    const { origem, direcao } = this.motor.raio(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    let melhor: (typeof this.alvos)[number] | null = null;
    let menor = Infinity;
    for (const a of this.alvos) {
      const d = raioCaixa(origem, direcao, a.caixa);
      if (d !== null && d < menor) {
        menor = d;
        melhor = a;
      }
    }
    if (!melhor) return null;
    // nível: o último cuja base fica abaixo do ponto onde o raio entrou no módulo
    const y = (origem[1] + direcao[1] * menor) / MM;
    let nivel = melhor.niveis[0]?.id ?? null;
    let nivelNumero = melhor.niveis.length ? 1 : 0;
    melhor.niveis.forEach((n, i) => {
      if (n.base <= y + 60) {
        nivel = n.id;
        nivelNumero = i + 1;
      }
    });
    return { bloco: melhor.bloco, mod: melhor.mod, fileira: melhor.fileira, nivel, nivelNumero };
  }

  /** Recebe a configuração; a reconstrução acontece no próximo quadro em que a cena estiver visível. */
  atualizar(cfg: RackConfig, o: OpcoesCena): void {
    this.cfg = cfg;
    this.opcoes = o;
    this.sujo = true;
  }

  /** Destaca (ou mostra só) os módulos dos tipos pedidos; null volta ao normal. */
  definirFocoTipo(foco: { codigos: string[]; isolar: boolean } | null): void {
    this.focoTipo = foco && foco.codigos.length ? foco : null;
    this.sujo = true;
    this.redesenhar = true;
  }
  get focoDeTipo(): { codigos: string[]; isolar: boolean } | null {
    return this.focoTipo;
  }

  /**
   * Leva a câmera aos módulos dos tipos pedidos: todos juntos (indice = null) ou só o de número `indice`
   * (na ordem da planta). Devolve quantos módulos há.
   */
  irParaTipo(codigos: string[], indice: number | null = null): number {
    if (this.sujo && this.cfg) this.reconstruir();
    const t = this.tipos;
    if (!t) return 0;
    const vistos = new Set<string>();
    const alvos = this.alvos.filter((x) => codigos.includes(t.codigoDe(x.bloco, x.mod)));
    // um por módulo da planta (nos duplos, as duas costas juntas)
    const porModulo: Caixa[] = [];
    for (const x of alvos) {
      const k = `${x.bloco}:${x.mod}`;
      const i = [...vistos].indexOf(k);
      if (i < 0) {
        vistos.add(k);
        porModulo.push({ min: [...x.caixa.min] as V3, max: [...x.caixa.max] as V3 });
      } else
        for (let e = 0; e < 3; e++) {
          porModulo[i].min[e] = Math.min(porModulo[i].min[e], x.caixa.min[e]);
          porModulo[i].max[e] = Math.max(porModulo[i].max[e], x.caixa.max[e]);
        }
    }
    if (!porModulo.length) return 0;
    const caixas = indice === null ? porModulo : [porModulo[((indice % porModulo.length) + porModulo.length) % porModulo.length]];
    const min: V3 = [Infinity, Infinity, Infinity];
    const max: V3 = [-Infinity, -Infinity, -Infinity];
    for (const c of caixas)
      for (let e = 0; e < 3; e++) {
        min[e] = Math.min(min[e], c.min[e]);
        max[e] = Math.max(max[e], c.max[e]);
      }
    const alvo: V3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
    const raio = Math.max(2.5, Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2);
    const fov = (this.motor.camera.fov * Math.PI) / 180;
    const dist = (raio / Math.tan(fov / 2)) * (indice === null ? 1.15 : 1.6) / Math.min(1, this.motor.camera.aspecto) + 0.5;
    // de frente para o corredor (lado de -z), um pouco de lado e de cima
    this.irSuave(somar(alvo, escalar(normalizar([-0.45, 0.42, -0.85]), dist)), alvo, 1000);
    return porModulo.length;
  }

  /** Liga ou desliga as cores por tipo de módulo. */
  definirCorPorTipo(ligado: boolean): void {
    this.corPorTipo = ligado;
    this.sujo = true;
    this.redesenhar = true;
  }
  get coresPorTipo(): boolean {
    return this.corPorTipo;
  }

  /** Cores do fundo, do piso e da grade conforme o tema da interface. */
  definirTema(claro: boolean): void {
    const fundo = claro ? 0xe3e8ee : 0x1b2029;
    this.motor.fundo = corSrgb(fundo);
    this.motor.neblina.cor = corLinear(fundo);
    this.matPiso.cor = corLinear(claro ? 0xcbd3dc : 0x2b313c);
    this.temaClaro = claro;
    if (this.grades) this.aplicarGrade();
  }

  /**
   * Imagens PNG (data URL) da vista 3D do galpão e da vista de cima, em 1600×900, para a proposta.
   * Move a câmera só durante a captura e volta tudo como estava (nada aparece na tela).
   */
  /**
   * Imagem PNG da vista atual (mesmo ângulo da tela) em alta resolução, com o nome do projeto e a data
   * no canto. Devolve os bytes do PNG, ou null se não der para capturar.
   */
  async capturarImagem(titulo: string): Promise<Uint8Array | null> {
    if (!this.cfg) return null;
    const canvas = this.motor.canvas;
    const cam = this.motor.camera;
    const salvo = { w: canvas.width, h: canvas.height, sw: canvas.style.width, sh: canvas.style.height, asp: cam.aspecto };
    const sw = this.container.clientWidth || 1600;
    const sh = this.container.clientHeight || 900;
    // até 2560 px de largura, mantendo a proporção da tela
    const k = Math.min(2560 / sw, 2560 / sh, 3);
    try {
      if (this.sujo) this.reconstruir();
      this.motor.redimensionar(Math.round(sw * k), Math.round(sh * k), 1);
      this.cortarParedes();
      this.motor.renderizar();
      const saida = document.createElement('canvas');
      saida.width = canvas.width;
      saida.height = canvas.height;
      const c = saida.getContext('2d')!;
      c.drawImage(canvas, 0, 0);
      // carimbo discreto: projeto e data
      const tam = Math.round(saida.height / 45);
      c.font = `600 ${tam}px "Segoe UI", system-ui, sans-serif`;
      const texto = `${titulo} · ${new Date().toLocaleDateString('pt-BR')}`;
      const w = c.measureText(texto).width + tam * 1.4;
      c.fillStyle = 'rgba(16, 20, 28, 0.72)';
      c.beginPath();
      c.roundRect(tam * 0.8, saida.height - tam * 2.6, w, tam * 1.8, tam * 0.5);
      c.fill();
      c.fillStyle = '#fff';
      c.textBaseline = 'middle';
      c.fillText(texto, tam * 1.5, saida.height - tam * 1.7);
      const blob = await new Promise<Blob | null>((ok) => saida.toBlob(ok, 'image/png'));
      return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
    } catch {
      return null;
    } finally {
      canvas.width = salvo.w;
      canvas.height = salvo.h;
      canvas.style.width = salvo.sw;
      canvas.style.height = salvo.sh;
      cam.aspecto = salvo.asp;
      this.motor.renderizar();
    }
  }

  capturarVistas(): Partial<Record<'galpao' | 'planta', string>> {
    if (!this.cfg) return {};
    try {
      if (this.sujo) this.reconstruir();
      const cam = this.motor.camera;
      const canvas = this.motor.canvas;
      const salvo = { p: [...cam.posicao] as V3, t: [...cam.alvo] as V3, w: canvas.width, h: canvas.height, sw: canvas.style.width, sh: canvas.style.height, asp: cam.aspecto };
      this.motor.redimensionar(1600, 900, 1);
      const r: Partial<Record<'galpao' | 'planta', string>> = {};
      for (const nome of ['galpao', 'planta'] as const) {
        const { p, t } = this.pose(nome, null);
        cam.posicao = p;
        cam.alvo = t;
        this.cortarParedes();
        this.motor.renderizar();
        r[nome] = canvas.toDataURL('image/png');
      }
      cam.posicao = salvo.p;
      cam.alvo = salvo.t;
      canvas.width = salvo.w;
      canvas.height = salvo.h;
      canvas.style.width = salvo.sw;
      canvas.style.height = salvo.sh;
      cam.aspecto = salvo.asp;
      this.cortarParedes();
      this.motor.renderizar();
      return r;
    } catch {
      return {};
    }
  }

  /** Miniatura JPEG (data URL) do enquadramento atual, com a largura pedida (px), para a lista de projetos. */
  miniatura(largura = 240): string | null {
    try {
      if (this.sujo) this.reconstruir();
      this.motor.renderizar();
      const fonte = this.motor.canvas;
      if (!fonte.width || !fonte.height) return null;
      const c = document.createElement('canvas');
      c.width = largura;
      c.height = Math.max(60, Math.round((largura * fonte.height) / fonte.width));
      c.getContext('2d')!.drawImage(fonte, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', 0.7);
    } catch {
      return null;
    }
  }

  /**
   * Imagens do catálogo de peças: o produto inteiro montado (sem galpão, tema claro) com uma classe de peça
   * em destaque, enquadrando um trecho de até ~5 m em volta de um exemplo dela. `base` é o projeto já com o
   * produto escolhido. Com `ordem` (as classes na sequência da montagem) cada imagem mostra só as peças até a
   * destacada, somando a cada passo. Devolve classe → JPEG (data URL); a cena volta como estava.
   */
  capturarPecas(base: RackConfig, classes: ClassePeca[], largura = 640, altura = 420, ordem?: ClassePeca[], extras?: Map<ClassePeca, VistasExtras>): Map<ClassePeca, string> {
    const r = new Map<ClassePeca, string>();
    if (!this.cfg) return r;
    const cfgOriginal = this.cfg;
    const montagemOriginal = this.montagem;
    const aviso = this.aoMudarMontagem;
    const cam = this.motor.camera;
    const canvas = this.motor.canvas;
    const salvo = { p: [...cam.posicao] as V3, t: [...cam.alvo] as V3, w: canvas.width, h: canvas.height, sw: canvas.style.width, sh: canvas.style.height, asp: cam.aspecto };
    const temaOriginal = this.temaClaro;
    try {
      if (!temaOriginal) this.definirTema(true);
      const c = structuredClone(base);
      c.cenario.galpao = false;
      c.palete.mostrar = false;
      this.cfg = c;
      this.aoMudarMontagem = null;
      this.motor.redimensionar(largura, altura, 1);
      const etapas = etapasMontagem(c);
      const pecas = pecasDoProjeto(c);
      for (const classe of classes) {
        const daClasse = pecas.filter((p) => p.classe === classe);
        if (!daClasse.length) continue;
        // exemplo: a peça mais baixa perto do canto da frente e as vizinhas dela; o raio acompanha o tamanho
        // da peça (uma sapata de perto, uma coluna com o quadro inteiro)
        const ref = [...daClasse].sort((a, b) => a.c[0] + a.c[2] - (b.c[0] + b.c[2]) || a.c[1] - b.c[1])[0];
        const grande = Math.max(...ref.s);
        // peças altas (coluna, pilar): o raio vem da largura, para mostrar um quadro e não o bloco inteiro
        const pegada = ref.s[1] > 2500 ? Math.max(ref.s[0], ref.s[2]) : ref.rotX ? Math.max(ref.s[0], ref.s[2] * Math.abs(Math.cos(ref.rotX))) : grande;
        const raio = Math.min(5000, Math.max(1500, pegada * 1.5));
        // em sequência (com a ordem das peças): um pedaço da estrutura em volta do exemplo (~6 m de frente, um bloco de
        // fundo, a parte de baixo), mostrando só as peças até esta, somadas na ordem da montagem
        const sequencia = !!ordem?.includes(classe);
        const base = (p: PecaBim) => p.c[1] - p.s[1] / 2;
        const teto = Math.max(4500, base(ref) + 2500);
        const recorte = sequencia ? (p: PecaBim) => p.c[0] >= ref.c[0] - 700 && p.c[0] <= ref.c[0] + 5600 && p.c[2] >= ref.c[2] - 700 && p.c[2] <= ref.c[2] + 2600 && base(p) < teto : undefined;
        const visiveis = sequencia ? new Set(ordem!.slice(0, ordem!.indexOf(classe) + 1)) : undefined;
        const amostra = daClasse.filter((p) => Math.abs(p.c[0] - ref.c[0]) < raio && Math.abs(p.c[2] - ref.c[2]) < raio && (ref.s[1] > 2500 || Math.abs(p.c[1] - ref.c[1]) < raio) && (!recorte || recorte(p)));
        this.montagem = { etapa: 0, t: 1e9, tocando: false, espera: 0, pecas: [], etapas, atuais: [], duracao: 0, lotes: new Map(), origem: [0, 0], corLong: BRANCO, realceClasse: classe, realcePecas: new Set(amostra.map(chavePeca)), classesVisiveis: visiveis, recorte };
        this.reconstruir();
        const alto = ref.s[1] > 5000 || (!!ref.rotX && grande > 5000);
        // em sequência, enquadra o pedaço inteiro (o mesmo lugar de uma imagem para a outra)
        const pedaco = recorte ? pecas.filter((p) => recorte(p) && (!visiveis || visiveis.has(p.classe)) && (p.classe === classe || !['protetor', 'guardRail', 'tela', 'guiaPiso'].includes(p.classe))) : [];
        // a primeira peça da sequência (sapata) sozinha no chão: de perto, nela
        const { p, alvo } = recorte && pedaco.length && (visiveis?.size ?? 0) > 1
          ? this.enquadrar(pedaco, [-0.6, 0.45, -0.75], 1.2, 1.1, teto)
          : this.enquadrar(amostra, [-0.55, 0.45, -0.8], grande < 600 ? 1.35 : 1.6, alto ? 2.6 : Math.max(0.7, grande / 2000), alto ? 4500 : Infinity);
        cam.posicao = p;
        cam.alvo = alvo;
        this.cortarParedes();
        this.motor.renderizar();
        r.set(classe, canvas.toDataURL('image/jpeg', 0.85));
        if (!extras) continue;
        const vistas: VistasExtras = {};
        // 1) a peça sozinha (na cor dela), de perto
        const so = chavePeca(ref);
        this.montagem = { ...this.montagem!, realcePecas: new Set<string>(), classesVisiveis: new Set([classe]), recorte: (q: PecaBim) => chavePeca(q) === so };
        this.reconstruir();
        // enquadramento justo na peça (as altas, só o trecho de baixo, para o perfil aparecer)
        {
          const [ox, oz] = this.montagem?.origem ?? [0, 0];
          const cs = Math.abs(Math.cos(ref.rotX || ref.rotZ || 0));
          const sn = Math.abs(Math.sin(ref.rotX || ref.rotZ || 0));
          const [sx, sy, sz] = ref.s;
          const ext: V3 = ref.rotX ? [sx, cs * sy + sn * sz, sn * sy + cs * sz] : ref.rotZ ? [cs * sx + sn * sy, sn * sx + cs * sy, sz] : [sx, sy, sz];
          const y0 = ref.c[1] - ext[1] / 2;
          const altura = Math.min(ext[1], 2600);
          const alvo: V3 = [(ox + ref.c[0]) * MM, (y0 + altura / 2) * MM, (oz + ref.c[2]) * MM];
          const raio = Math.max(0.12, (Math.hypot(ext[0], altura, ext[2]) / 2) * MM);
          const dist = (raio / Math.tan((cam.fov * Math.PI) / 360)) * 1.2 / Math.min(1, cam.aspecto);
          cam.alvo = alvo;
          cam.posicao = somar(alvo, escalar(normalizar([-0.6, 0.42, -0.75]), dist));
        }
        this.motor.renderizar();
        vistas.isolada = canvas.toDataURL('image/jpeg', 0.85);
        // 2) o produto inteiro, com o exemplo em destaque e um anel em volta dele
        this.montagem = { ...this.montagem!, realcePecas: new Set(amostra.map(chavePeca)), classesVisiveis: undefined, recorte: undefined };
        this.reconstruir();
        const todo = pecas.filter((q) => !['protetor', 'guardRail', 'tela', 'guiaPiso'].includes(q.classe));
        const v2 = this.enquadrar(todo, [-0.62, 0.5, -0.75], 1.05, 2);
        cam.posicao = v2.p;
        cam.alvo = v2.alvo;
        this.motor.renderizar();
        vistas.produto = this.comAnel(amostra, largura, altura);
        extras.set(classe, vistas);
      }
    } catch {
      /* sem 3D: o catálogo sai sem imagens */
    } finally {
      if (!temaOriginal) this.definirTema(false);
      this.cfg = cfgOriginal;
      this.montagem = montagemOriginal;
      this.aoMudarMontagem = aviso;
      cam.posicao = salvo.p;
      cam.alvo = salvo.t;
      canvas.width = salvo.w;
      canvas.height = salvo.h;
      canvas.style.width = salvo.sw;
      canvas.style.height = salvo.sh;
      cam.aspecto = salvo.asp;
      this.sujo = true;
    }
    return r;
  }

  /** Ponto da cena (metros) na tela (pixels), pela câmera atual; null se estiver atrás dela */
  private naTela(pt: V3, largura: number, altura: number): [number, number] | null {
    const cam = this.motor.camera;
    const f = normalizar(subtrair(cam.alvo, cam.posicao));
    const dir = normalizar(vetorial(f, [0, 1, 0]));
    const cima = vetorial(dir, f);
    const d = subtrair(pt, cam.posicao);
    const z = d[0] * f[0] + d[1] * f[1] + d[2] * f[2];
    if (z <= 0.01) return null;
    const x = d[0] * dir[0] + d[1] * dir[1] + d[2] * dir[2];
    const y = d[0] * cima[0] + d[1] * cima[1] + d[2] * cima[2];
    const tg = Math.tan(((cam.fov * Math.PI) / 180) / 2);
    return [((x / (z * tg * cam.aspecto) + 1) / 2) * largura, ((1 - y / (z * tg)) / 2) * altura];
  }

  /** A imagem que acabou de ser desenhada, com um anel em volta das peças (para achar a peça no produto) */
  private comAnel(pecas: PecaBim[], largura: number, altura: number): string {
    const tela = document.createElement('canvas');
    tela.width = largura;
    tela.height = altura;
    const g = tela.getContext('2d');
    if (!g) return this.motor.canvas.toDataURL('image/jpeg', 0.85);
    g.drawImage(this.motor.canvas, 0, 0, largura, altura);
    const [ox, oz] = this.montagem?.origem ?? [0, 0];
    const pts = pecas.map((p) => this.naTela([(ox + p.c[0]) * MM, p.c[1] * MM, (oz + p.c[2]) * MM], largura, altura)).filter((x): x is [number, number] => !!x);
    if (pts.length) {
      const cx = pts.reduce((s, q) => s + q[0], 0) / pts.length;
      const cy = pts.reduce((s, q) => s + q[1], 0) / pts.length;
      const r = Math.min(Math.max(22, ...pts.map((q) => Math.hypot(q[0] - cx, q[1] - cy) + 14)), Math.min(largura, altura) * 0.3);
      g.lineWidth = 6;
      g.strokeStyle = 'rgba(255,255,255,0.9)';
      g.beginPath();
      g.arc(cx, cy, r, 0, Math.PI * 2);
      g.stroke();
      g.lineWidth = 3;
      g.strokeStyle = '#e0218a';
      g.beginPath();
      g.arc(cx, cy, r, 0, Math.PI * 2);
      g.stroke();
      g.fillStyle = 'rgba(224,33,138,0.12)';
      g.fill();
    }
    return tela.toDataURL('image/jpeg', 0.85);
  }

  /**
   * Imagem de apresentação de um projeto (a tela de início usa uma por produto): a estrutura inteira com as
   * cargas, sem o galpão, em 3/4 de frente, no tema claro. A cena volta como estava.
   */
  capturarVitrine(base: RackConfig, largura = 560, altura = 340): string | undefined {
    if (!this.cfg) return undefined;
    const cfgOriginal = this.cfg;
    const montagemOriginal = this.montagem;
    const focoOriginal = this.focoTipo;
    const cam = this.motor.camera;
    const canvas = this.motor.canvas;
    const salvo = { p: [...cam.posicao] as V3, t: [...cam.alvo] as V3, w: canvas.width, h: canvas.height, sw: canvas.style.width, sh: canvas.style.height, asp: cam.aspecto };
    const temaOriginal = this.temaClaro;
    try {
      if (!temaOriginal) this.definirTema(true);
      const c = structuredClone(base);
      c.cenario.galpao = false;
      this.cfg = c;
      this.montagem = null;
      this.focoTipo = null;
      this.semRotulos = true;
      this.motor.redimensionar(largura, altura, 1);
      this.reconstruir();
      const { p, alvo } = this.enquadrar(pecasDoProjeto(c), [-0.62, 0.42, -0.75], 1.5, 2);
      cam.posicao = p;
      cam.alvo = alvo;
      this.cortarParedes();
      this.motor.renderizar();
      return canvas.toDataURL('image/jpeg', 0.88);
    } catch {
      return undefined;
    } finally {
      if (!temaOriginal) this.definirTema(false);
      this.cfg = cfgOriginal;
      this.montagem = montagemOriginal;
      this.focoTipo = focoOriginal;
      this.semRotulos = false;
      cam.posicao = salvo.p;
      cam.alvo = salvo.t;
      canvas.width = salvo.w;
      canvas.height = salvo.h;
      canvas.style.width = salvo.sw;
      canvas.style.height = salvo.sh;
      cam.aspecto = salvo.asp;
      this.sujo = true;
    }
  }

  /**
   * Uma imagem por etapa da montagem (a estrutura como fica ao fim da etapa, sem o galpão em volta), para o
   * manual técnico (`base`: outro projeto/produto; sem ele, o aberto). Monta cada etapa fora da tela e devolve a cena como estava.
   */
  capturarMontagem(largura = 1200, altura = 800, base?: RackConfig): { titulo: string; texto: string; imagem: string }[] {
    if (!this.cfg) return [];
    const cfgOriginal = this.cfg;
    const montagemOriginal = this.montagem;
    const aviso = this.aoMudarMontagem;
    const cam = this.motor.camera;
    const canvas = this.motor.canvas;
    const salvo = { p: [...cam.posicao] as V3, t: [...cam.alvo] as V3, w: canvas.width, h: canvas.height, sw: canvas.style.width, sh: canvas.style.height, asp: cam.aspecto };
    const r: { titulo: string; texto: string; imagem: string }[] = [];
    const temaOriginal = this.temaClaro;
    try {
      if (!temaOriginal) this.definirTema(true);
      const c = structuredClone(base ?? cfgOriginal);
      c.cenario.galpao = false;
      c.palete.mostrar = false;
      this.cfg = c;
      this.aoMudarMontagem = null;
      this.motor.redimensionar(largura, altura, 1);
      const etapas = etapasMontagem(c);
      const pecas = pecasDoProjeto(c);
      let enquadrado = -1;
      etapas.forEach((e, k) => {
        if (!pecas.some((p) => p.etapa === k)) return;
        // t enorme: todas as peças da etapa já no lugar
        this.montagem = { etapa: k, t: 1e9, tocando: false, espera: 0, pecas: [], etapas, atuais: [], duracao: 0, lotes: new Map(), origem: [0, 0], corLong: BRANCO, destacar: true };
        this.reconstruir();
        // a primeira etapa (sapatas, rente ao piso) é vista de perto; as outras, todas do mesmo ponto
        const quadro = k === 0 ? 0 : 1;
        if (enquadrado !== quadro) {
          // enquadra o canto da frente (até 12 × 12 m, para as peças aparecerem), de cima, em 3/4
          const [ox, oz] = this.montagem.origem;
          const LIMITE = quadro === 0 ? 5000 : 12000;
          const min = [Infinity, Infinity, Infinity];
          const max = [-Infinity, -Infinity, -Infinity];
          for (const p of pecas.filter((x) => quadro === 1 || x.etapa === 0)) {
            const raio = Math.max(...p.s) / 2;
            const c3 = [ox + p.c[0], p.c[1], oz + p.c[2]];
            for (let i = 0; i < 3; i++) {
              min[i] = Math.min(min[i], c3[i] - raio);
              max[i] = Math.max(max[i], c3[i] + raio);
            }
          }
          max[0] = Math.min(max[0], min[0] + LIMITE);
          max[2] = Math.min(max[2], min[2] + LIMITE);
          const alvo: V3 = [((min[0] + max[0]) / 2) * MM, Math.max(0, (min[1] + max[1]) / 2) * MM * 0.8, ((min[2] + max[2]) / 2) * MM];
          const raio = (Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2) * MM;
          const fov = (cam.fov * Math.PI) / 180;
          const dist = (raio / Math.tan(fov / 2)) * (quadro === 0 ? 0.9 : 1.05) + 1;
          cam.alvo = alvo;
          cam.posicao = somar(alvo, escalar(normalizar([-0.55, 0.5, -0.8]), dist));
          enquadrado = quadro;
        }
        this.cortarParedes();
        this.motor.renderizar();
        r.push({ titulo: e.titulo, texto: e.texto, imagem: canvas.toDataURL('image/jpeg', 0.85) });
      });
    } catch {
      /* sem 3D: o manual sai sem as imagens */
    } finally {
      if (!temaOriginal) this.definirTema(false);
      this.cfg = cfgOriginal;
      this.montagem = montagemOriginal;
      this.aoMudarMontagem = aviso;
      cam.posicao = salvo.p;
      cam.alvo = salvo.t;
      canvas.width = salvo.w;
      canvas.height = salvo.h;
      canvas.style.width = salvo.sw;
      canvas.style.height = salvo.sh;
      cam.aspecto = salvo.asp;
      this.sujo = true;
    }
    return r;
  }

  /** Imagem PNG (data URL) do enquadramento atual, para o relatório. */
  capturar(): string | null {
    try {
      if (this.sujo) this.reconstruir();
      this.motor.renderizar();
      return this.motor.canvas.toDataURL('image/png');
    } catch {
      return null;
    }
  }

  private reconstruir(): void {
    const cfg = this.cfg;
    const o = this.opcoes;
    if (!cfg || !o) return;
    this.sujo = false;
    this.alvos = [];
    this.limpar();
    const g = geometria(cfg);
    const { altura: H, profundidade: prof } = cfg.dimensoes;
    const ox = -g.comprimento / 2;
    const oz = -g.larguraTotal / 2;

    this.mats.coluna.cor = corLinear(cfg.cores.coluna);
    this.mats.travamento.cor = corLinear(cfg.cores.travamento);
    this.mats.carga.cor = corLinear(cfg.cores.carga);
    const corLong = corLinear(cfg.cores.longarina);
    const corDestaque = interpolar(corLong, BRANCO, 0.38);
    if (cfg.produto === 'driveIn') {
      this.reconstruirDriveIn(cfg);
      return;
    }
    if (cfg.produto === 'dinamico' || cfg.produto === 'pushBack') {
      this.reconstruirFluxo(cfg);
      return;
    }
    if (cfg.produto === 'mezanino') {
      this.reconstruirMezanino(cfg);
      return;
    }

    const novo = (mat: Material): LoteMM => new LoteMM(GEO_CAIXA, mat, 256);
    const col = novo(this.mats.coluna);
    const sap = novo(this.mats.sapata);
    const trav = novo(this.mats.travamento);
    const long = novo(this.mats.longarina);
    const faixa = novo(this.mats.faixa);
    const contornos = new Linhas3D();

    const paineis = paineisTravamento(cfg);
    const nDist = cfg.estrutura.distanciadoresAltura;
    const corTunel = corLinear(0xffd23f);
    const corEspecial = corLinear(0x5ad1ff);

    const destaque = novo(this.mats.nivel);
    this.tipos = tiposDeModulo(cfg);
    const indiceTipo = new Map(this.tipos.tipos.map((t, i) => [t.codigo, i]));
    const corTipo = (bloco: number, mod: number): V3 | null => {
      if (!this.corPorTipo) return null;
      const i = indiceTipo.get(this.tipos!.codigoDe(bloco, mod));
      return i === undefined ? null : corLinear(parseInt(corDoTipo(i).slice(1), 16));
    };
    const corSel = corL(0x5ad1ff);
    const foco = this.focoTipo;
    const noFoco = (bloco: number, mod: number) => !foco || foco.codigos.includes(this.tipos!.codigoDe(bloco, mod));
    const isolar = !!foco?.isolar;
    /** Caixas (mm do layout) dos módulos em foco, para filtrar acessórios e cargas ao isolar */
    const caixasFoco: { x0: number; x1: number; z0: number; z1: number }[] = [];
    if (foco)
      g.fileiras.forEach((f) => {
        for (const v of f.vaos) if (noFoco(f.bloco, v.indice)) caixasFoco.push({ x0: v.x, x1: v.x + v.largura, z0: f.z0, z1: f.z0 + prof });
      });
    const dentroFoco = (x: number, z: number, margem = 0) => !isolar || caixasFoco.some((c) => x >= c.x0 - margem && x <= c.x1 + margem && z >= c.z0 - margem - 900 && z <= c.z1 + margem + 900);
    g.fileiras.forEach((f, fi) => {
      const zf = oz + f.z0;
      const zMeio = zf + prof / 2;

      f.quadrosX.forEach((qx, q) => {
        // isolando: só os quadros que tocam um módulo em foco
        if (isolar && !noFoco(f.bloco, q) && !noFoco(f.bloco, q - 1)) return;
        const H = f.alturasQuadros[q];
        const x = ox + qx + g.colB / 2;
        for (const zc of [zf + g.colD / 2, zf + prof - g.colD / 2]) {
          col.add(x, H / 2, zc, g.colB, H, g.colD);
          sap.add(x, 4, zc, g.colB + 70, 8, g.colD + 70);
        }
        // travamento do quadro: travessas + diagonais em zigue-zague
        const span = prof - 2 * g.colD;
        const y0 = 150;
        const y1 = H - 150;
        const ph = (y1 - y0) / paineis;
        trav.add(x, y0, zMeio, 30, 30, span);
        trav.add(x, y1, zMeio, 30, 30, span);
        for (let i = 0; i < paineis; i++) {
          const dz = i % 2 === 0 ? span : -span;
          trav.add(x, y0 + (i + 0.5) * ph, zMeio, 26, 26, Math.hypot(ph, span), -Math.atan2(ph, dz));
        }
        // distanciadores entre fileiras costas com costas
        if (f.dupla && f.primeiraDoBloco) {
          const e = cfg.layout.espacador;
          for (let k = 0; k < nDist; k++) trav.add(x, (H * (k + 0.5)) / nDist, zf + prof + e / 2, 30, 30, e);
        }
      });

      for (const v of f.vaos) {
        const xc = ox + v.x + v.largura / 2;
        const cx: Caixa = { min: [(ox + v.x) * MM, 0, zf * MM], max: [(ox + v.x + v.largura) * MM, v.altura * MM, (zf + prof) * MM] };
        const planos = planosDoVao(cfg, v);
        const temPiso = pisoNoVao(cfg, v);
        const niveis = v.paletes ? [...(temPiso ? [{ id: 'piso', base: 0 }] : []), ...planos.map((p) => ({ id: p.id, base: p.altura }))] : [];
        this.alvos.push({ caixa: cx, bloco: f.bloco, mod: v.indice, fileira: fi, niveis });
        if (foco && noFoco(f.bloco, v.indice)) {
          // módulo do tipo em foco: caixa translúcida e contorno
          destaque.adicionar(interpolar(cx.min, cx.max, 0.5), subtrair(cx.max, cx.min) as V3);
          contornos.contornoCaixa(cx.min, cx.max, corSel);
        }
        if (isolar && !noFoco(f.bloco, v.indice)) continue;
        const selecionado = o.modSel && o.modSel.bloco === f.bloco && o.modSel.mod === v.indice;
        if (o.varios?.some((x) => x.bloco === f.bloco && x.mod === v.indice)) contornos.contornoCaixa(cx.min, cx.max, BRANCO);
        if (selecionado) {
          contornos.contornoCaixa(cx.min, cx.max, BRANCO);
          // nível escolhido: caixa translúcida em volta das cargas dele
          const k = niveis.findIndex((n) => n.id === o.modSel?.nivel);
          if (k >= 0) {
            const y0 = niveis[k].base;
            const y1 = Math.min(H, k + 1 < niveis.length ? niveis[k + 1].base - 60 : y0 + cfg.palete.alturaCarga + 60);
            const ext = Math.max(prof, cfg.palete.profundidade) + 80;
            const min: V3 = [(ox + v.x + 30) * MM, (y0 + 10) * MM, (zMeio - ext / 2) * MM];
            const max: V3 = [(ox + v.x + v.largura - 30) * MM, y1 * MM, (zMeio + ext / 2) * MM];
            destaque.adicionar(interpolar(min, max, 0.5), subtrair(max, min) as V3);
            contornos.contornoCaixa(min, max, corSel);
          }
        }
        for (const p of planos) {
          const pl = perfilLongarina(p.longarinaId);
          const cor = o.destacarPlano && p.id === o.planoSelId ? corDestaque : (corTipo(f.bloco, v.indice) ?? corLong);
          const y = p.altura - pl.h / 2;
          long.add(xc, y, zf + pl.b / 2, v.largura, pl.h, pl.b, 0, cor);
          long.add(xc, y, zf + prof - pl.b / 2, v.largura, pl.h, pl.b, 0, cor);
        }
        // cores por tipo: faixa no piso com a cor do tipo do módulo (vê-se de cima, mesmo com carga)
        const ct = corTipo(f.bloco, v.indice);
        if (ct) faixa.add(xc, 5, zMeio, v.largura - 60, 6, prof + 300, 0, ct);
        // faixa no piso marcando túnel (amarelo) e módulo especial (azul)
        if (v.tipo !== 'normal') {
          const extra = f.dupla && f.primeiraDoBloco ? cfg.layout.espacador : 0;
          faixa.add(xc, 4, zMeio + extra / 2, v.largura, 6, prof + extra + (v.tipo === 'tunel' ? 600 : 0), 0, v.tipo === 'tunel' ? corTunel : corEspecial);
        }
      }
    });
    this.lotesCargas = [];
    // projeto alterado com a simulação rodando: recomeça com o layout novo
    if (this.sim && JSON.stringify(cfg) !== this.assinaturaSim) this.iniciarSimulacao();
    // projeto mudou: o que foi mexido dirigindo volta ao estado do projeto
    if (this.estadoJogo) {
      this.estadoJogo = new Map(posicoesPalete(cfg).map((p) => [p.chave, p.tipo]));
      this.nosGarfos = null;
    }
    this.desenharCargas(cfg, this.sim?.estadoDasVagas() ?? this.estadoJogo ?? undefined);
    this.versaoCargas = this.sim?.versao ?? 0;
    if (destaque.n) {
      destaque.projetaSombra = false;
      this.incluir(destaque);
    }

    // acessórios (posições em mm no sistema do layout; aqui só desloca para o centro da cena)
    const ac = acessorios(cfg);
    const seg = novo(this.mats.seguranca);
    const tela = novo(this.mats.tela);
    for (const b of [...ac.protetores, ...ac.guardRails]) if (dentroFoco(b.x, b.z, 300)) seg.add(ox + b.x, b.y, oz + b.z, b.sx, b.sy, b.sz);
    for (const b of [...ac.limitadores, ...ac.travSuperiores]) if (dentroFoco(b.x, b.z, 100)) trav.add(ox + b.x, b.y, oz + b.z, b.sx, b.sy, b.sz);
    for (const b of ac.telas) if (dentroFoco(b.x, b.z)) tela.add(ox + b.x, b.y, oz + b.z, b.sx, b.sy, b.sz);
    // ajustes por módulo: travamento em X no fundo e piso dos níveis (bandejas, OSB)
    for (const t of ac.travX) {
      if (!dentroFoco((t.x0 + t.x1) / 2, t.z)) continue;
      const w = t.x1 - t.x0;
      const hh = t.y1 - t.y0;
      const ang = Math.atan2(hh, w);
      const comp = Math.hypot(w, hh);
      const xm = ox + (t.x0 + t.x1) / 2;
      const ym = (t.y0 + t.y1) / 2;
      trav.addZ(xm, ym, oz + t.z, comp, 28, 28, ang);
      trav.addZ(xm, ym, oz + t.z, comp, 28, 28, -ang);
    }
    const CORES_PISO = { aramado: corL(0xc7d0dc), metalico: corL(0x8a96a8), osb: corL(0xc89a64) } as const;
    for (const p of ac.pisos) if (dentroFoco(p.x, p.z)) long.add(ox + p.x, p.y, oz + p.z, p.sx, p.sy, p.sz, 0, CORES_PISO[p.tipo]);

    if (!this.montagem) for (const l of [col, sap, trav, long, seg, faixa, tela]) if (l.n) this.incluir(l);
    faixa.projetaSombra = false;
    tela.projetaSombra = false;
    if (contornos.pontos.length) this.incluir(contornos);

    // plano translúcido indicando o nível selecionado
    const sel = o.destacarPlano ? todosPlanos(cfg).find((p) => p.id === o.planoSelId) : undefined;
    if (sel) {
      const nivel = new Lote3D(GEO_CAIXA, this.mats.nivel, 1);
      nivel.adicionar([0, sel.altura * MM, 0], [g.comprimento * MM + 0.8, 0.001, g.larguraTotal * MM + 0.8]);
      nivel.projetaSombra = false;
      this.incluir(nivel);
    }

    if (o.mostrarCotas) this.desenharCotas(cfg);
    // placas de rua nas duas pontas de cada corredor, como no armazém de verdade
    this.enderecos = enderecamento(cfg);
    const cargaMax = Math.max(0, ...todosPlanos(cfg).map((p) => p.carga));
    // nas imagens geradas para os documentos (montagem, catálogo) as placas das ruas atrapalham
    const semPlacas = !!(this.montagem?.destacar || this.montagem?.realceClasse);
    // isolando um tipo: só as placas dos corredores junto dos módulos que aparecem
    const corredorMax = Math.max(cfg.layout.corredor, ...cfg.layout.blocos.map((b) => b.corredorApos ?? 0));
    const ruaVisivel = (z: number) => !isolar || caixasFoco.some((c) => z >= oz + c.z0 - corredorMax && z <= oz + c.z1 + corredorMax);
    if (!semPlacas) for (const r of this.enderecos.ruas.filter((x) => ruaVisivel(x.z))) {
      const texto = `RUA ${String(r.numero).padStart(2, '0')}`;
      // isolando: a placa fica em cima dos módulos que aparecem, não nas pontas do corredor
      const xs = isolar ? [...new Set(caixasFoco.filter((c) => r.z >= oz + c.z0 - corredorMax && r.z <= oz + c.z1 + corredorMax).map((c) => ox + (c.x0 + c.x1) / 2))] : [r.x0 - 1200, r.x1 + 1200];
      for (const x of xs) this.rotuloEm(texto, [x * MM, H * MM + 0.9, r.z * MM], 3.5);
      // placa de capacidade (NBR 15524): carga máxima por nível de cada módulo
      if (cargaMax) for (const x of xs) this.rotuloEm(`MÁX. ${cargaMax.toLocaleString('pt-BR')} kg/nível`, [x * MM, H * MM + 0.42, r.z * MM], 2.6);
    }

    // autoportante: cobertura e fechamento apoiados na própria estrutura
    // autoportante: terças, telhas e fechamentos (as mesmas peças do BIM e da montagem)
    if (cfg.produto === 'autoportante' && !this.montagem) this.desenharPecas(pecasCobertura(cfg), ox, oz, corLong);

    // galpão em volta (ou só o piso com a grade)
    const cen = cenario(cfg);
    this.galpao = cen.ativo ? cen : null;
    this.paredes = [];
    this.telhado = null;
    if (this.galpao) this.desenharGalpao(this.galpao);
    this.piso.definir(0, [0, this.galpao ? -this.galpao.alturaDoca * MM - 0.01 : -0.01, 0], [600, 0.02, 600]);
    this.aplicarGrade();

    // luz, sombra, neblina e câmera ajustadas ao tamanho do que está na cena
    const m = this.motor;
    const ext = this.galpao ? this.galpao.interno : { x0: -g.comprimento / 2, x1: g.comprimento / 2, z0: -g.larguraTotal / 2, z1: g.larguraTotal / 2 };
    const meiaX = ((ext.x1 - ext.x0) / 2) * MM;
    const meiaZ = ((ext.z1 - ext.z0) / 2) * MM;
    this.centroCena = [((ext.x0 + ext.x1) / 2) * MM, 0, ((ext.z0 + ext.z1) / 2) * MM];
    this.raioCena = Math.max(8, Math.hypot(meiaX, meiaZ));
    const R = this.raioCena + H * MM * 0.5 + 3;
    const c = this.centroCena;
    m.luz.posicao = [c[0] + R * 0.5, R * 1.2 + 6, c[2] + R * 0.8];
    m.luz.alvo = [c[0], 0, c[2]];
    Object.assign(m.sombra, { esq: -R, dir: R, cima: R, baixo: -R, perto: 0.5, longe: R * 4 + 20, tamanho: this.toque ? 2048 : R > 45 ? 4096 : 2048 });
    m.neblina.perto = Math.max(60, R * 3);
    m.neblina.longe = Math.max(220, R * 9);
    m.camera.longe = Math.max(500, R * 12);
    this.orbita.distanciaMax = Math.max(180, this.raioCena * 4);
    if (this.montagem) this.construirMontagem(cfg, ox, oz, corLong);
  }

  /** Estrutura desenhada a partir das peças do BIM (a mesma lista do IFC, da montagem e dos quantitativos) */
  private desenharPecas(pecas: PecaBim[], ox: number, oz: number, corLong: V3): void {
    const lotes = new Map<string, LoteMM>();
    for (const p of pecas) {
      const mat = MAT_MONTAGEM[p.classe] ?? 'travamento';
      let l = lotes.get(mat);
      if (!l) lotes.set(mat, (l = new LoteMM(GEO_CAIXA, this.mats[mat], 512)));
      const corFixa = p.cor ?? COR_MONTAGEM[p.classe];
      const cor = COM_COR_LONGARINA.has(p.classe) ? corLong : corFixa !== undefined ? corL(corFixa) : BRANCO;
      if (p.rotZ) l.addZ(ox + p.c[0], p.c[1], oz + p.c[2], p.s[0], p.s[1], p.s[2], p.rotZ, cor);
      else l.add(ox + p.c[0], p.c[1], oz + p.c[2], p.s[0], p.s[1], p.s[2], p.rotX ?? 0, cor);
    }
    for (const [mat, l] of lotes) {
      if (mat === 'tela' || mat === 'telha') l.projetaSombra = false;
      this.incluir(l);
    }
  }

  // ------------------------------------------------------------ montagem em 3D
  get montando(): boolean {
    return !!this.montagem;
  }

  /** Liga a montagem em 3D, começando da primeira etapa */
  iniciarMontagem(): void {
    if (!this.cfg) return;
    if (this.sim) this.pararSimulacao();
    this.pararApresentacao();
    if (this.caminhada.ativa) this.alternarCaminhada();
    this.cameraGuiada = true;
    this.montagem = { etapa: 0, t: 0, tocando: true, espera: 0, pecas: [], etapas: etapasMontagem(this.cfg), atuais: [], duracao: 0, lotes: new Map(), origem: [0, 0], corLong: BRANCO };
    this.sujo = true;
    this.avisarMontagem();
  }

  pararMontagem(): void {
    if (!this.montagem) return;
    this.montagem = null;
    this.sujo = true;
    this.aoMudarMontagem?.(null);
  }

  /** Vai para uma etapa e toca a animação dela (depois segue sozinha para as próximas) */
  etapaMontagem(k: number): void {
    const m = this.montagem;
    if (!m) return;
    m.etapa = Math.max(0, Math.min(m.etapas.length - 1, k));
    m.t = 0;
    m.espera = 0;
    m.tocando = true;
    this.sujo = true;
    this.avisarMontagem();
  }

  /** Etapa anterior: pula as etapas sem peças neste projeto */
  etapaMontagemAnterior(): void {
    const m = this.montagem;
    if (!m) return;
    let k = m.etapa - 1;
    while (k > 0 && !m.pecas.some((p) => p.etapa === k)) k--;
    this.etapaMontagem(k);
  }

  /** Pausa ou continua; no fim da última etapa, recomeça do início */
  tocarMontagem(): void {
    const m = this.montagem;
    if (!m) return;
    if (!m.tocando && !m.pecas.some((p) => p.etapa > m.etapa) && m.t >= m.duracao + QUEDA_S) return this.etapaMontagem(0);
    m.tocando = !m.tocando;
    this.avisarMontagem();
  }

  private avisarMontagem(): void {
    const m = this.montagem;
    if (!m) return;
    const e = m.etapas[m.etapa];
    this.aoMudarMontagem?.({ etapa: m.etapa, total: m.etapas.length, titulo: e.titulo, texto: e.texto, tocando: m.tocando, pecas: m.atuais.length, cameraGuiada: this.cameraGuiada });
  }

  get cameraGuiadaAtiva(): boolean {
    return this.cameraGuiada;
  }

  /** Liga/desliga a câmera guiada; ao ligar, vai já para o enquadramento da fase atual */
  definirCameraGuiada(ligar: boolean): void {
    this.cameraGuiada = ligar;
    const m = this.montagem;
    if (ligar && m?.cenas?.length) {
      const atual = [...m.cenas].reverse().find((c) => c.t <= m.t) ?? m.cenas[0];
      for (const c of m.cenas) c.feito = c.t <= m.t;
      this.irSuave(atual.p, atual.alvo, 1100);
    }
    this.avisarMontagem();
  }

  private irSuave(p: V3, alvo: V3, dur: number): void {
    const cam = this.motor.camera;
    this.orbita.giroAuto = false;
    this.animEsf = null;
    this.anim = { p0: [...cam.posicao] as V3, t0: [...cam.alvo] as V3, p1: p, t1: alvo, inicio: performance.now(), dur };
  }

  /**
   * Enquadramento de um conjunto de peças (mm, sistema do layout): câmera em 3/4 vinda de `dir`, longe o
   * bastante para a caixa caber na tela. Devolve posição e alvo em metros da cena.
   */
  private enquadrar(pecas: PecaBim[], dir: V3, fator: number, raioMin = 1.5, alturaMax = Infinity): { p: V3; alvo: V3 } {
    const [ox, oz] = this.montagem?.origem ?? [0, 0];
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (const p of pecas) {
      const c3 = [ox + p.c[0], p.c[1], oz + p.c[2]];
      // meias medidas da caixa já girada (giro em torno de X ou de Z)
      const [sx, sy, sz] = p.s.map((v) => v / 2);
      const cs = Math.abs(Math.cos(p.rotX || p.rotZ || 0));
      const sn = Math.abs(Math.sin(p.rotX || p.rotZ || 0));
      const meias = p.rotX ? [sx, cs * sy + sn * sz, sn * sy + cs * sz] : p.rotZ ? [cs * sx + sn * sy, sn * sx + cs * sy, sz] : [sx, sy, sz];
      for (let i = 0; i < 3; i++) {
        const meia = meias[i];
        min[i] = Math.min(min[i], c3[i] - meia);
        max[i] = Math.max(max[i], c3[i] + meia);
      }
    }
    // peças muito altas (colunas, diagonais do drive-in): enquadra só o trecho de baixo, para elas aparecerem
    max[1] = Math.min(max[1], min[1] + alturaMax);
    const alvo: V3 = [((min[0] + max[0]) / 2) * MM, Math.max(0.3, ((min[1] + max[1]) / 2) * MM), ((min[2] + max[2]) / 2) * MM];
    const raio = Math.max(raioMin, (Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2) * MM);
    const fov = (this.motor.camera.fov * Math.PI) / 180;
    const dist = (raio / Math.tan(fov / 2)) * fator / Math.min(1, this.motor.camera.aspecto) + 0.5;
    return { alvo, p: somar(alvo, escalar(normalizar(dir), dist)) };
  }

  private loteMontagem(classe: ClassePeca, fixo: boolean, realce = false): { lote: LoteMM; cor: V3 } {
    const m = this.montagem!;
    const destaque = !fixo && (!!m.destacar || realce);
    const mat = destaque ? 'destaque' : (MAT_MONTAGEM[classe] ?? 'travamento');
    const chave = (fixo ? 'fixo-' : '') + mat;
    let lote = m.lotes.get(chave);
    if (destaque && lote) return { lote, cor: BRANCO };
    if (!lote) {
      lote = new LoteMM(GEO_CAIXA, destaque ? this.matDestaque : this.mats[mat], 1024);
      if (destaque) {
        m.lotes.set(chave, lote);
        this.incluir(lote);
        return { lote, cor: BRANCO };
      }
      if (mat === 'tela' || mat === 'telha') lote.projetaSombra = false;
      m.lotes.set(chave, lote);
      this.incluir(lote);
    }
    return { lote, cor: COM_COR_LONGARINA.has(classe) ? m.corLong : COR_MONTAGEM[classe] ? corL(COR_MONTAGEM[classe]!) : BRANCO };
  }

  /** Cor própria da peça (ex.: tipo de piso do mezanino), quando houver */
  private corDaPeca(p: PecaBim, base: V3): V3 {
    return p.cor !== undefined && !this.montagem?.destacar ? corL(p.cor) : base;
  }

  private pecaNaCena(p: PecaBim, dy: number, fixo: boolean, realce = false): void {
    const { lote, cor: corBase } = this.loteMontagem(p.classe, fixo, realce);
    const cor = fixo || !(this.montagem?.destacar || realce) ? this.corDaPeca(p, corBase) : corBase;
    const [ox, oz] = this.montagem!.origem;
    // no catálogo, peça destacada fina (diagonal, travessa) ganha espessura mínima para aparecer na imagem
    const sz = realce && this.montagem?.realceClasse ? (p.s.map((v) => Math.max(v, 60)) as [number, number, number]) : p.s;
    if (p.rotZ) lote.addZ(ox + p.c[0], p.c[1] + dy, oz + p.c[2], sz[0], sz[1], sz[2], p.rotZ, cor);
    else lote.add(ox + p.c[0], p.c[1] + dy, oz + p.c[2], sz[0], sz[1], sz[2], p.rotX ?? 0, cor);
  }

  /** Monta as peças das etapas já feitas (fixas) e prepara a etapa atual (animada) */
  private construirMontagem(cfg: RackConfig, ox: number, oz: number, corLong: V3): void {
    const m = this.montagem!;
    m.origem = [ox, oz];
    m.corLong = corLong;
    m.lotes = new Map();
    m.pecas = pecasDoProjeto(cfg);
    m.etapas = etapasMontagem(cfg);
    m.etapa = Math.min(m.etapa, m.etapas.length - 1);
    if (m.realceClasse) {
      // protetores, guard rails e telas escondem a base e o fundo: só aparecem quando são eles os destacados
      const esconde = new Set<ClassePeca>(['protetor', 'guardRail', 'tela', 'guiaPiso']);
      const destacada = (p: PecaBim) => p.classe === m.realceClasse && (!m.realcePecas || m.realcePecas.has(chavePeca(p)));
      for (const p of m.pecas) if ((p.classe === m.realceClasse || !esconde.has(p.classe)) && (!m.classesVisiveis || m.classesVisiveis.has(p.classe)) && (!m.recorte || m.recorte(p))) this.pecaNaCena(p, 0, !destacada(p), destacada(p));
      m.atuais = [];
      m.cenas = [];
      m.duracao = 0;
      return;
    }
    // etapas sem peças neste projeto (ex.: sem distanciadores) são puladas
    while (m.etapa < m.etapas.length - 1 && !m.pecas.some((p) => p.etapa === m.etapa)) m.etapa++;
    for (const p of m.pecas) if (p.etapa < m.etapa) this.pecaNaCena(p, 0, true);
    const atuais = m.pecas.filter((p) => p.etapa === m.etapa);
    const grupos = [...new Set(atuais.map((p) => p.grupo))].sort((a, b) => a - b);
    const indice = new Map(grupos.map((g, i) => [g, i]));
    // primeiro conjunto da etapa (um quadro, as longarinas de um vão…): peça por peça, na ordem de montagem
    const primeiro = atuais
      .filter((p) => p.grupo === grupos[0])
      .sort((x, y) => (ORDEM_DETALHE[x.classe] ?? 9) - (ORDEM_DETALHE[y.classe] ?? 9) || x.c[1] - y.c[1] || x.c[2] - y.c[2] || x.c[0] - y.c[0]);
    const detalhe = primeiro.length <= 40;
    const ordem = new Map(primeiro.map((p, i) => [p, i]));
    const fimDetalhe = detalhe ? 0.8 + primeiro.length * PASSO_DETALHE_S + QUEDA_S : 0;
    const resto = grupos.length - 1;
    const durResto = Math.min(9, Math.max(resto ? 2 : 0, resto * 0.2));
    const inicioResto = detalhe ? fimDetalhe + 1.3 : 0;
    m.realce = detalhe && grupos.length > 1 ? grupos[0] : null;
    m.atuais = atuais.map((p) => {
      const i = indice.get(p.grupo)!;
      if (detalhe && i === 0) return { p, inicio: 0.8 + ordem.get(p)! * PASSO_DETALHE_S };
      return { p, inicio: inicioResto + (resto > 1 ? ((i - (detalhe ? 1 : 0)) / Math.max(1, resto - (detalhe ? 1 : 0))) * durResto : 0) };
    });
    m.duracao = Math.max(...m.atuais.map((x) => x.inicio), 0);
    // câmera guiada: de perto no primeiro conjunto (de frente para o plano dele) e depois abre para a estrutura
    m.cenas = [];
    if (!m.destacar && primeiro.length) {
      // plano do conjunto: o eixo (x ou z) em que ele é mais fino; a câmera olha de frente para esse plano
      const extensao = (i: number) => Math.max(...primeiro.map((p) => p.c[i] + ((p.rotX && i !== 0) || (p.rotZ && i !== 2) ? 0 : p.s[i] / 2))) - Math.min(...primeiro.map((p) => p.c[i] - ((p.rotX && i !== 0) || (p.rotZ && i !== 2) ? 0 : p.s[i] / 2)));
      const dims = [extensao(0), 0, extensao(2)];
      const dirPerto: V3 = dims[0] <= dims[2] ? [-0.85, 0.35, -0.4] : [-0.4, 0.35, -0.85];
      const geral = this.enquadrar(m.pecas, [-0.55, 0.5, -0.8], 0.9, 4);
      if (detalhe && resto > 0) {
        const perto = this.enquadrar(primeiro, dirPerto, 1.6);
        m.cenas.push({ t: 0, ...perto, dur: 1400 }, { t: fimDetalhe, ...geral, dur: 2200 });
      } else m.cenas.push({ t: 0, ...geral, dur: 1600 });
    }
    // lotes da etapa atual criados já (vazios), para os materiais existirem mesmo antes da primeira peça cair
    for (const { p } of m.atuais) this.loteMontagem(p.classe, false);
    this.quadroMontagem(0);
    this.avisarMontagem();
  }

  private quadroMontagem(dt: number): void {
    const m = this.montagem;
    if (!m || this.sujo) return;
    m.t += dt;
    if (this.cameraGuiada && m.tocando && m.cenas)
      for (const c of m.cenas)
        if (!c.feito && m.t >= c.t) {
          c.feito = true;
          this.irSuave(c.p, c.alvo, c.dur);
        }
    for (const [k, l] of m.lotes) if (!k.startsWith('fixo-')) l.limpar();
    for (const { p, inicio } of m.atuais) {
      const k = (m.t - inicio) / QUEDA_S;
      if (k < 0) continue;
      const e = 1 - Math.pow(1 - Math.min(1, k), 3);
      this.pecaNaCena(p, (1 - e) * QUEDA_MM, false, p.grupo === m.realce);
    }
    this.redesenhar = true;
    if (m.t < m.duracao + QUEDA_S || !m.tocando) return;
    // etapa terminou: pausa curta e segue para a próxima; na última, para
    if (m.pecas.some((p) => p.etapa > m.etapa)) {
      m.espera += dt;
      if (m.espera > 1.2) this.etapaMontagem(m.etapa + 1);
    } else {
      m.tocando = false;
      this.avisarMontagem();
    }
  }

  /** Drive-in / drive-through: colunas, braços, trilhos, vigas de topo, contraventamento e paletes. */
  private reconstruirDriveIn(cfg: RackConfig): void {
    const d = cfg.driveIn;
    const g = geometriaDriveIn(cfg);
    const t = trilhoDe(d.trilho);
    const pal = cfg.palete;
    const H = d.altura;
    const ox = -g.largura / 2;
    const oz = -g.profundidade / 2;
    const novo = (mat: Material): LoteMM => new LoteMM(GEO_CAIXA, mat, 512);
    const carga = novo(this.mats.carga);
    const madeira = novo(this.mats.sapata);
    const corLong = corLinear(cfg.cores.longarina);
    const corMadeira = corL(0x9a7448);
    void d;
    // paletes e cargas (a estrutura vem das peças do BIM)
    if (pal.mostrar)
      for (const x of g.ruasX)
        for (const b of g.bases)
          for (const z of g.paletesZ) {
            madeira.add(ox + x, b + 72, oz + z + pal.profundidade / 2, pal.largura, 144, pal.profundidade, 0, corMadeira);
            carga.add(ox + x, b + 144 + (pal.alturaCarga - 144) / 2, oz + z + pal.profundidade / 2, pal.largura - 60, pal.alturaCarga - 144, pal.profundidade - 60);
          }
    if (!this.montagem) {
      this.desenharPecas(pecasDoProjeto(cfg), ox, oz, corLong);
      for (const l of [madeira, carga]) if (l.n) this.incluir(l);
    }
    this.desenharCargas(cfg); // tira as cargas do porta-paletes, se houver
    this.alvos = [];
    // placas das ruas na entrada
    if (!(this.montagem?.destacar || this.montagem?.realceClasse)) g.ruasX.forEach((x, i) => this.rotuloEm(`RUA ${String(i + 1).padStart(2, '0')}`, [(ox + x) * MM, H * MM + 0.5, (oz - 300) * MM], 3.2));

    this.galpao = null;
    this.paredes = [];
    this.telhado = null;
    this.piso.definir(0, [0, -0.01, 0], [600, 0.02, 600]);
    this.aplicarGrade();
    const m = this.motor;
    this.centroCena = [0, 0, 0];
    this.raioCena = Math.max(8, Math.hypot(g.largura / 2, g.profundidade / 2) * MM);
    const R = this.raioCena + H * MM * 0.5 + 3;
    m.luz.posicao = [R * 0.5, R * 1.2 + 6, R * 0.8];
    m.luz.alvo = [0, 0, 0];
    Object.assign(m.sombra, { esq: -R, dir: R, cima: R, baixo: -R, perto: 0.5, longe: R * 4 + 20, tamanho: this.toque ? 2048 : 4096 });
    m.neblina.perto = Math.max(60, R * 3);
    m.neblina.longe = Math.max(220, R * 9);
    m.camera.longe = Math.max(500, R * 12);
    this.orbita.distanciaMax = Math.max(180, this.raioCena * 4);
    if (this.montagem) this.construirMontagem(cfg, ox, oz, corLong);
  }

  /** Mezanino: pilares, vigas principais e secundárias, piso, guarda-corpo, escadas e portões de palete. */
  private reconstruirMezanino(cfg: RackConfig): void {
    const m = cfg.mezanino;
    const H = m.altura;
    const ox = -m.comprimento / 2;
    const oz = -m.largura / 2;
    const corLong = corLinear(cfg.cores.longarina);
    // a estrutura vem das peças do BIM (as mesmas do IFC e da montagem)
    if (!this.montagem) this.desenharPecas(pecasDoProjeto(cfg), ox, oz, corLong);
    this.desenharCargas(cfg);
    this.alvos = [];

    this.galpao = null;
    this.paredes = [];
    this.telhado = null;
    this.piso.definir(0, [0, -0.01, 0], [600, 0.02, 600]);
    this.aplicarGrade();
    const mo = this.motor;
    this.centroCena = [0, 0, 0];
    this.raioCena = Math.max(8, Math.hypot(m.comprimento / 2, m.largura / 2) * MM);
    const R = this.raioCena + H * MM * 0.5 + 3;
    mo.luz.posicao = [R * 0.5, R * 1.2 + 6, R * 0.8];
    mo.luz.alvo = [0, 0, 0];
    Object.assign(mo.sombra, { esq: -R, dir: R, cima: R, baixo: -R, perto: 0.5, longe: R * 4 + 20, tamanho: this.toque ? 2048 : 4096 });
    mo.neblina.perto = Math.max(60, R * 3);
    mo.neblina.longe = Math.max(220, R * 9);
    mo.camera.longe = Math.max(500, R * 12);
    this.orbita.distanciaMax = Math.max(180, this.raioCena * 4);
    if (this.montagem) this.construirMontagem(cfg, ox, oz, corLong);
  }

  /** Dinâmico / push back: quadros, longarinas em cada linha, pistas inclinadas e os paletes nelas. */
  private reconstruirFluxo(cfg: RackConfig): void {
    const f = fluxoDe(cfg);
    const sis = sistemaDe(cfg);
    const g = geometriaFluxo(cfg);
    const pal = cfg.palete;
    const H = f.altura;
    const ox = -g.largura / 2;
    const oz = -g.profundidade / 2;
    const k = f.inclinacao / 100;
    const ang = Math.atan(k);
    const hl = perfilLongarina(f.longarinaId).h;
    const novo = (mat: Material): LoteMM => new LoteMM(GEO_CAIXA, mat, 512);
    const carga = novo(this.mats.carga);
    const madeira = novo(this.mats.sapata);
    const corLong = corLinear(cfg.cores.longarina);
    const corMadeira = corL(0x9a7448);
    const y = (nivel: number, z: number) => nivel - z * k;
    // a estrutura (quadros, longarinas, pistas) vem das peças do BIM; aqui só os paletes nas pistas
    for (const xc of g.canaisX)
      for (const nv of g.niveis) {
        if (pal.mostrar)
          for (const z of g.paletesZ) {
            const zc = z + pal.profundidade / 2;
            const base = y(nv, zc) + 80;
            madeira.add(ox + xc, base + 72, oz + zc, pal.largura, 144, pal.profundidade, ang, corMadeira);
            carga.add(ox + xc, base + 144 + (pal.alturaCarga - 144) / 2, oz + zc, pal.largura - 60, pal.alturaCarga - 144, pal.profundidade - 60, ang);
          }
      }
    if (!this.montagem) {
      this.desenharPecas(pecasDoProjeto(cfg), ox, oz, corLong);
      for (const l of [madeira, carga]) if (l.n) this.incluir(l);
    }
    this.desenharCargas(cfg);
    this.alvos = [];
    if (!(this.montagem?.destacar || this.montagem?.realceClasse)) this.rotuloEm(sis === 'dinamico' ? 'CARGA' : 'CARGA E RETIRADA', [0, H * MM + 0.5, oz * MM - 0.6], 3.2);
    if (sis === 'dinamico' && !(this.montagem?.destacar || this.montagem?.realceClasse)) this.rotuloEm('RETIRADA', [0, H * MM + 0.5, -oz * MM + 0.6], 3.2);

    this.galpao = null;
    this.paredes = [];
    this.telhado = null;
    this.piso.definir(0, [0, -0.01, 0], [600, 0.02, 600]);
    this.aplicarGrade();
    const mo = this.motor;
    this.centroCena = [0, 0, 0];
    this.raioCena = Math.max(8, Math.hypot(g.largura / 2, g.profundidade / 2) * MM);
    const R = this.raioCena + H * MM * 0.5 + 3;
    mo.luz.posicao = [R * 0.5, R * 1.2 + 6, R * 0.8];
    mo.luz.alvo = [0, 0, 0];
    Object.assign(mo.sombra, { esq: -R, dir: R, cima: R, baixo: -R, perto: 0.5, longe: R * 4 + 20, tamanho: this.toque ? 2048 : 4096 });
    mo.neblina.perto = Math.max(60, R * 3);
    mo.neblina.longe = Math.max(220, R * 9);
    mo.camera.longe = Math.max(500, R * 12);
    this.orbita.distanciaMax = Math.max(180, this.raioCena * 4);
    if (this.montagem) this.construirMontagem(cfg, ox, oz, corLong);
  }

  private aplicarGrade(): void {
    this.grades[0].visivel = !this.galpao && !this.temaClaro;
    this.grades[1].visivel = !this.galpao && this.temaClaro;
  }

  /** Paletes e cargas de todas as posições ocupadas. */
  /**
   * Paletes e cargas das posições ocupadas. `estado` (da simulação) diz a carga atual de cada posição;
   * sem ele vale a carga inicial (trocas do usuário e ocupação sorteada). Pode ser chamado de novo
   * sozinho: troca só os lotes das cargas, sem refazer a estrutura.
   */
  private desenharCargas(cfg: RackConfig, estado?: ReadonlyMap<string, CargaPosicao>): void {
    for (const l of this.lotesCargas) {
      this.motor.remover(l);
      this.daEstrutura = this.daEstrutura.filter((o) => o !== l);
    }
    this.lotesCargas = [];
    if (!baseadoEmPortaPaletes(cfg) || this.montagem) return;
    // "Tipos" ligado: só a estrutura, para as cores dos tipos aparecerem (com a simulação, as cargas ficam)
    if (this.corPorTipo && !this.sim) return;
    const ocupadas = posicoesPalete(cfg)
      .map((pos) => ({ pos, tipo: estado?.get(pos.chave) ?? pos.tipo }))
      .filter((p) => p.tipo !== 'vazio' && (!this.focoTipo?.isolar || this.focoTipo.codigos.includes(this.tipos?.codigoDe(p.pos.bloco, p.pos.mod) ?? '')));
    // com a simulação rodando as cargas são redesenhadas várias vezes por segundo: menos detalhe antes
    const detalhado = ocupadas.length <= (this.sim ? LIMITE_DETALHE_SIMULANDO : LIMITE_DETALHE);
    const montador = new MontadorCargas(this.mats);
    const { largura: w, profundidade: d, alturaCarga } = cfg.palete;
    const corCarga = hexDe(cfg.cores.carga);
    for (const { pos, tipo } of ocupadas) {
      if (tipo === 'vazio') continue;
      const real = tipoDaPosicao(tipo, pos.semente);
      montador.adicionar([...pecasPalete(w, d, ALTURA_PALETE, detalhado, pos.semente), ...pecasCarga(real, w, d, ALTURA_PALETE, alturaCarga, corCarga, detalhado, pos.semente)], pos.x, pos.y, pos.z);
    }
    for (const l of montador.lotes()) this.lotesCargas.push(this.incluir(l));
  }

  /** Galpão: laje, paredes (as de cima somem quando a câmera está do lado de fora), pilares, docas, telhado, picking e pintura do piso. */
  private desenharGalpao(c: Cenario): void {
    const { x0, x1, z0, z1 } = c.interno;
    const t = c.espessuraParede;
    const Hp = c.alturaParede;
    const hd = c.alturaDoca;
    const BAIXO = 1000; // até aqui a parede fica sempre visível (mureta), mesmo cortada
    const novo = (mat: Material, cap = 64): LoteMM => new LoteMM(GEO_CAIXA, mat, cap);
    /** Caixa pelos cantos (mm) em vez de pelo centro */
    const bloco = (l: LoteMM, ax: number, ay: number, az: number, bx: number, by: number, bz: number, cor?: V3): void =>
      l.add((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, Math.abs(bx - ax), Math.abs(by - ay), Math.abs(bz - az), 0, cor);

    // laje do galpão (o piso de dentro fica na altura da doca; o pátio fica embaixo)
    const laje = novo(this.mats.concreto, 2);
    bloco(laje, x0 - t, -hd, z0 - t, x1 + t, -20, z1 + t);
    const piso = novo(this.mats.pisoGalpao, 1);
    bloco(piso, x0, -20, z0, x1, 0, z1);
    piso.projetaSombra = false;
    laje.projetaSombra = false;

    // paredes: mureta (sempre) + parte alta (some quando atrapalha a vista)
    const mureta = novo(this.mats.concreto, 16);
    const ladoDocas = c.docas[0]?.lado ?? 0;
    const zDocas = ladoDocas === 1 ? z1 : z0;
    const parede = (eixo: 0 | 2, valor: number, sinal: 1 | -1): LoteMM => {
      const alta = novo(this.mats.parede, 32);
      this.paredes.push({ lote: alta, eixo, valor: valor * MM, sinal });
      return alta;
    };
    // paredes laterais (X constante) e do fundo, inteiras
    for (const [xv, s] of [[x0, -1], [x1, 1]] as const) {
      const xa = s === -1 ? x0 - t : x1;
      bloco(mureta, xa, -hd, z0 - t, xa + t, BAIXO, z1 + t);
      bloco(parede(0, xv, s), xa, BAIXO, z0 - t, xa + t, Hp, z1 + t);
    }
    for (const [zv, s] of [[z0, -1], [z1, 1]] as const) {
      const za = s === -1 ? z0 - t : z1;
      const alta = parede(2, zv, s);
      if (zv !== zDocas || !c.docas.length) {
        bloco(mureta, x0, -hd, za, x1, BAIXO, za + t);
        bloco(alta, x0, BAIXO, za, x1, Hp, za + t);
        continue;
      }
      // parede das docas: vãos das portas, verga em cima, face de concreto embaixo
      bloco(mureta, x0, -hd, za, x1, 0, za + t);
      const portas = [...c.docas].sort((a, b) => a.x - b.x);
      let xi = x0;
      for (const d of portas) {
        const a = d.x - d.largura / 2;
        bloco(mureta, xi, 0, za, a, BAIXO, za + t);
        bloco(alta, xi, BAIXO, za, a, Hp, za + t);
        bloco(alta, a, d.altura, za, a + d.largura, Hp, za + t);
        xi = a + d.largura;
      }
      bloco(mureta, xi, 0, za, x1, BAIXO, za + t);
      bloco(alta, xi, BAIXO, za, x1, Hp, za + t);
    }
    // acabamento no topo das paredes (rufo)
    const aco = novo(this.mats.aco, 256);
    bloco(aco, x0 - t - 40, Hp, z0 - t - 40, x1 + t + 40, Hp + 250, z0 - t);
    bloco(aco, x0 - t - 40, Hp, z1 + t, x1 + t + 40, Hp + 250, z1 + t + 40);
    bloco(aco, x0 - t - 40, Hp, z0 - t, x0 - t, Hp + 250, z1 + t);
    bloco(aco, x1 + t, Hp, z0 - t, x1 + t + 40, Hp + 250, z1 + t);

    // docas: porta de enrolar (metade abertas), nivelador, para-choques, vedação e cobertura
    const porta = novo(this.mats.porta, 32);
    const borracha = novo(this.mats.borracha, 64);
    const pintura = novo(this.mats.pintura, 512);
    const amarelo = corL(0xf2c21b);
    const branco = corL(0xeef1f4);
    for (const [i, d] of c.docas.entries()) {
      const zp = d.lado === 1 ? z1 : z0; // face interna
      const fora = d.lado; // sentido do pátio
      const a = d.x - d.largura / 2;
      const b = d.x + d.largura / 2;
      const aberta = i % 2 === 0;
      const zMeioParede = zp + (fora * t) / 2;
      if (aberta) bloco(porta, a - 100, d.altura, zMeioParede - 250, b + 100, d.altura + 450, zMeioParede + 250);
      else bloco(porta, a, 0, zMeioParede - 30, b, d.altura, zMeioParede + 30);
      // nivelador de doca (chapa no piso, com borda pintada)
      bloco(aco, a + 150, -40, zp - fora * 2500, b - 150, 8, zp);
      bloco(pintura, a + 150, 8, zp - fora * 60, b - 150, 14, zp, amarelo);
      // para-choques e vedação do lado de fora
      const zf = zp + fora * t;
      for (const xb of [a + 250, b - 250]) bloco(borracha, xb - 125, -450, zf, xb + 125, -50, zf + fora * 120);
      bloco(borracha, a - 350, -100, zf, a, d.altura + 200, zf + fora * 600);
      bloco(borracha, b, -100, zf, b + 350, d.altura + 200, zf + fora * 600);
      bloco(borracha, a - 350, d.altura, zf, b + 350, d.altura + 450, zf + fora * 600);
      // vaga do caminhão no pátio
      for (const xl of [a - 900, b + 900]) bloco(pintura, xl - 60, -hd + 2, zf, xl + 60, -hd + 8, zf + fora * 16000, branco);
      this.rotuloEm(`Doca ${i + 1}`, [d.x * MM, (d.altura + 700) * MM, (zp - fora * 300) * MM], 2.4);
    }
    if (c.docas.length) {
      // cobertura (marquise) sobre as docas
      const zf = zDocas + ladoDocas * t;
      const xs = c.docas.map((d) => d.x);
      const altaDocas = this.paredes.find((p) => p.eixo === 2 && p.sinal === ladoDocas)?.lote as LoteMM | undefined;
      if (altaDocas) bloco(altaDocas, Math.min(...xs) - 3000, 5200, zf, Math.max(...xs) + 3000, 5320, zf + ladoDocas * 3500);
    }

    // pilares com proteção pintada na base
    const pilar = novo(this.mats.concreto, c.pilares.length + 1);
    const protecao = novo(this.mats.seguranca, c.pilares.length + 1);
    const tp = c.tamPilar;
    for (const p of c.pilares) {
      pilar.add(p.x, Hp / 2, p.z, tp, Hp, tp);
      protecao.add(p.x, 500, p.z, tp + 60, 1000, tp + 60);
    }

    // telhado: tesouras ao longo de Z e terças ao longo de X
    const telhado = novo(this.mats.aco, 512);
    this.telhado = telhado;
    if (this.cfg?.cenario.telhado) {
      for (const x of c.tesouras) {
        bloco(telhado, x - 120, Hp - 900, z0, x + 120, Hp - 700, z1);
        bloco(telhado, x - 120, Hp - 80, z0, x + 120, Hp + 80, z1);
        const nDiag = Math.max(2, Math.round((z1 - z0) / 2500));
        for (let k = 0; k <= nDiag; k++) bloco(telhado, x - 60, Hp - 700, z0 + ((z1 - z0) * k) / nDiag - 50, x + 60, Hp - 80, z0 + ((z1 - z0) * k) / nDiag + 50);
      }
      const nTercas = Math.max(2, Math.round((z1 - z0) / 5000));
      for (let k = 1; k < nTercas; k++) bloco(telhado, x0, Hp - 60, z0 + ((z1 - z0) * k) / nTercas - 60, x1, Hp + 60, z0 + ((z1 - z0) * k) / nTercas + 60);
    }

    // picking: estantes com caixas e bins, bancadas de embalagem
    const montante = novo(this.mats.pintado, 256);
    const prateleira = novo(this.mats.aco, 256);
    const itens = novo(this.mats.fosco, 1024);
    const bins = novo(this.mats.plastico, 1024);
    const azul = corL(0x2f6fb3);
    const cinzaClaro = corL(0xc9ced4);
    const coresBins = [0x2f6fb3, 0xd23c2d, 0xf2c21b, 0x3c9a5a];
    for (const [ei, e] of c.estantes.entries()) {
      const xm = (e.x0 + e.x1) / 2;
      const nMod = Math.max(1, Math.round((e.z1 - e.z0) / 1000));
      const passo = (e.z1 - e.z0) / nMod;
      for (let k = 0; k <= nMod; k++) for (const xu of [e.x0 + 25, xm, e.x1 - 25]) montante.add(xu, e.altura / 2, e.z0 + k * passo, 50, e.altura, 50, 0, azul);
      for (let n = 0; n < e.niveis; n++) {
        const y = 120 + (n * (e.altura - 200)) / (e.niveis - 1);
        bloco(prateleira, e.x0, y - 15, e.z0, e.x1, y + 15, e.z1, cinzaClaro);
        if (n === e.niveis - 1) continue;
        const hLivre = (e.altura - 200) / (e.niveis - 1) - 80;
        for (let k = 0; k < nMod; k++)
          for (const [lado, xa, xb] of [[0, e.x0, xm], [1, xm, e.x1]] as const) {
            const r = sorteio(ei, n, k, lado);
            if (r < 0.12) continue; // posição vazia
            const zc = e.z0 + (k + 0.5) * passo;
            if (r < 0.55) {
              for (const dz of [-0.25, 0.25]) bins.add((xa + xb) / 2, y + 15 + 110, zc + dz * passo, xb - xa - 120, 220, passo * 0.42, 0, corL(coresBins[Math.floor(sorteio(ei, k, n, lado, 3) * 4)]));
            } else {
              const hc = Math.min(hLivre, 250 + sorteio(ei, k, n, 7) * 200);
              itens.add((xa + xb) / 2, y + 15 + hc / 2, zc, xb - xa - 80, hc, passo - 120, 0, corL(tom(0xc9a877, 0.85 + sorteio(ei, k, n, lado, 9) * 0.25)));
            }
          }
      }
    }
    for (const b of c.bancadas) {
      bloco(prateleira, b.x0, 880, b.z0, b.x1, 920, b.z1, corL(0xdad4c6));
      for (const [xa, za] of [[b.x0, b.z0], [b.x1 - 50, b.z0], [b.x0, b.z1 - 50], [b.x1 - 50, b.z1 - 50]]) bloco(montante, xa, 0, za, xa + 50, 880, za + 50, azul);
      itens.add(b.x0 + 500, 1070, (b.z0 + b.z1) / 2, 400, 300, 300, 0, corL(0xc9a877));
    }

    // pintura do piso: faixas amarelas e passagem de pedestres
    const larguraFaixa = 100;
    for (const [ax, az, bx, bz] of c.faixas) {
      const w = larguraFaixa / 2;
      bloco(pintura, Math.min(ax, bx) - w, 0, Math.min(az, bz) - w, Math.max(ax, bx) + w, 4, Math.max(az, bz) + w, amarelo);
    }
    const pedestre = novo(this.mats.pedestre, 8);
    for (const p of c.pedestre) bloco(pedestre, p.x0, 0, p.z0, p.x1, 5, p.z1);
    for (const l of [pintura, pedestre]) l.projetaSombra = false;

    // nomes das áreas, legíveis de cima
    for (const z of c.zonas) {
      const tam = Math.min(7, Math.max(3, (Math.min(z.x1 - z.x0, z.z1 - z.z0) * MM) * 0.4));
      this.rotuloEm(z.nome, [((z.x0 + z.x1) / 2) * MM, 0.5, ((z.z0 + z.z1) / 2) * MM], tam);
    }

    for (const l of [laje, piso, mureta, aco, telhado, porta, borracha, pilar, protecao, montante, prateleira, itens, bins, pintura, pedestre]) if (l.n) this.incluir(l);
    for (const p of this.paredes) if (p.lote.n) this.incluir(p.lote);
  }

  /** Esconde a parte alta das paredes que ficam entre a câmera e o galpão (vista em corte). */
  private cortarParedes(): void {
    if (!this.paredes.length || !this.galpao) return;
    const cam = this.motor.camera.posicao;
    const g = this.galpao;
    if (this.telhado) this.telhado.visivel = cam[1] < g.alturaParede * MM - 0.3;
    const horiz = Math.max(1, Math.hypot(cam[0] - this.centroCena[0], cam[2] - this.centroCena[2]) - this.raioCena * 0.5);
    // olhando bem de cima (planta), todas as paredes aparecem
    const deCima = cam[1] / horiz > 2.2;
    for (const p of this.paredes) {
      const fora = p.sinal * (cam[p.eixo] - p.valor) > 0;
      p.lote.visivel = !fora || deCima || cam[1] > (g.alturaParede * MM) * 4;
    }
  }

  /** Liga/desliga o modo andar. Devolve se ficou ligado. */
  /**
   * Dirigindo: pega o palete da posição à frente do garfo (na altura dele) ou deixa o que está nos
   * garfos numa posição vazia. O garfo precisa estar na altura do nível (±35 cm) e a posição ao alcance.
   */
  private acaoGarfo(): void {
    const cfg = this.cfg;
    const c = this.caminhada;
    if (!cfg || !c.veiculo) return;
    if (this.sim || !this.estadoJogo) {
      this.aoAvisar?.('Pare a simulação para mexer nos paletes dirigindo.');
      return;
    }
    const r = c.rumoModelo;
    const fx = Math.cos(r);
    const fz = Math.sin(r);
    let melhor: { chave: string; semente: number; d: number } | null = null;
    for (const p of posicoesPalete(cfg)) {
      const dx = p.x * MM - c.x;
      const dz = p.z * MM - c.z;
      const frente = dx * fx + dz * fz;
      const lado = Math.abs(dx * fz - dz * fx);
      const alt = Math.abs(p.y * MM - c.garfo);
      if (frente < 0.8 || frente > 2.9 || lado > 0.55 || alt > 0.35) continue;
      const ocupada = this.estadoJogo.get(p.chave) !== 'vazio';
      if (ocupada === !!this.nosGarfos) continue; // pegando: precisa estar cheia; deixando: vazia
      const d = lado + alt + Math.abs(frente - 1.6) * 0.3;
      if (!melhor || d < melhor.d) melhor = { chave: p.chave, semente: p.semente, d };
    }
    if (!melhor) {
      this.aoAvisar?.(this.nosGarfos ? 'Nenhuma posição vazia à frente nessa altura: alinhe com o vão e suba ou desça o garfo (R/F).' : 'Nenhum palete à frente nessa altura: encoste no módulo e acerte o garfo com o nível (R/F).');
      return;
    }
    if (this.nosGarfos) {
      this.estadoJogo.set(melhor.chave, this.nosGarfos.tipo);
      this.nosGarfos = null;
      this.aoAvisar?.('Palete guardado.');
    } else {
      this.nosGarfos = { tipo: this.estadoJogo.get(melhor.chave) as Exclude<CargaPosicao, 'vazio'>, semente: melhor.semente };
      this.estadoJogo.set(melhor.chave, 'vazio');
      this.aoAvisar?.('Palete nos garfos. Leve até uma posição vazia e aperte E de novo.');
    }
    this.desenharCargas(cfg, this.estadoJogo);
  }

  private criarMinimapa(cfg: RackConfig): void {
    this.minimapa?.el.remove();
    const el = document.createElement('div');
    el.className = 'rc-minimapa';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = svgPlantaGalpao(cfg, { mini: true });
    const svg = el.querySelector('svg');
    if (!svg) return;
    // marcador: seta na escala do desenho (mm)
    const vb = (svg.getAttribute('viewBox') ?? '0 0 1 1').split(' ').map(Number);
    const escala = Math.max(vb[2], vb[3]) / 40;
    const marca = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    marca.setAttribute('class', 'p-voce');
    marca.innerHTML = `<circle r="${escala * 1.6}" class="p-voce-halo"/><path d="M ${escala * 1.4} 0 L ${-escala} ${escala * 0.9} L ${-escala * 0.5} 0 L ${-escala} ${-escala * 0.9} Z"/>`;
    svg.append(marca);
    this.container.append(el);
    this.minimapa = { el, marca, escala };
    this.moverMinimapa();
  }

  /** Marcador do minimapa na posição e no rumo de quem anda (ou da empilhadeira). */
  private moverMinimapa(): void {
    const mm = this.minimapa;
    const cfg = this.cfg;
    if (!mm || !cfg) return;
    const c = this.caminhada;
    const p = cenaParaPlanta(cfg, c.x / MM, c.z / MM);
    // rumo: para onde olha (andando) ou para onde a máquina aponta (dirigindo)
    const fx = -Math.sin(c.giro);
    const fz = -Math.cos(c.giro);
    const d = cenaParaPlanta(cfg, fx, fz);
    const ang = (Math.atan2(d.v, d.u) * 180) / Math.PI;
    mm.marca.setAttribute('transform', `translate(${p.u.toFixed(0)} ${p.v.toFixed(0)}) rotate(${ang.toFixed(1)})`);
  }

  /** Dirigindo a empilhadeira (modo andar com veículo) */
  get dirigindo(): boolean {
    return this.caminhada.ativa && this.caminhada.veiculo;
  }

  /** Liga/desliga o modo andar; `veiculo` = dirigir uma empilhadeira em vez de andar a pé. */
  alternarCaminhada(veiculo = false): boolean {
    const cam = this.motor.camera;
    this.pararApresentacao();
    if (this.caminhada.ativa) {
      this.caminhada.desativar();
      this.jogador?.destruir();
      this.jogador = null;
      this.minimapa?.el.remove();
      this.minimapa = null;
      // ao sair, as cargas voltam a ser as do projeto
      if (this.estadoJogo && this.cfg && !this.sim) this.desenharCargas(this.cfg);
      this.estadoJogo = null;
      this.nosGarfos = null;
      // volta à órbita olhando para onde a pessoa estava olhando
      const frente = normalizar(subtrair(cam.alvo, cam.posicao));
      cam.alvo = somar(cam.posicao, escalar(frente, 6));
      cam.posicao = somar(cam.alvo, escalar([-frente[0], 0.9, -frente[2]], 10));
      this.orbita.habilitada = true;
      this.orbita.parar();
      this.aoMudarCaminhada?.(false);
      return false;
    }
    if (!this.cfg) return false;
    const cfg = this.cfg;
    const g = geometria(cfg);
    this.caminhada.veiculo = veiculo;
    // a empilhadeira é mais larga que uma pessoa; o garfo sobe até o último nível
    this.caminhada.raio = veiculo ? 0.75 : 0.4;
    this.caminhada.garfoMax = Math.max(1, (cfg.dimensoes.altura * MM) - 0.3);
    if (veiculo && !this.jogador) this.jogador = new DesenhistaDinamico(this.motor, this.mats);
    if (veiculo && !this.sim) this.estadoJogo = new Map(posicoesPalete(cfg).map((p) => [p.chave, p.tipo]));
    this.criarMinimapa(cfg);
    const m = (r: { x0: number; z0: number; x1: number; z1: number }, folga = 0): Obstaculo2D => ({ x0: r.x0 * MM - folga, z0: r.z0 * MM - folga, x1: r.x1 * MM + folga, z1: r.z1 * MM + folga });
    // a carga passa um pouco da face da estrutura (palete mais fundo que o quadro)
    const sobra = Math.max(0, (cfg.palete.profundidade - cfg.dimensoes.profundidade) / 2) * MM;
    // obstáculos peça por peça: os quadros (colunas) sempre; os módulos com carga também; o módulo túnel
    // fica livre para passar por baixo, entre as colunas
    const obs: Obstaculo2D[] = [];
    const ox = -g.comprimento / 2;
    const oz = -g.larguraTotal / 2;
    const prof = cfg.dimensoes.profundidade;
    for (const f of g.fileiras) {
      const z0 = oz + f.z0;
      const z1 = z0 + prof;
      for (const qx of f.quadrosX) obs.push(m({ x0: ox + qx, x1: ox + qx + g.colB, z0, z1 }, 0.08));
      for (const v of f.vaos) if (v.tipo !== 'tunel') obs.push(m({ x0: ox + v.x, x1: ox + v.x + v.largura, z0, z1 }, sobra + 0.1));
    }
    if (this.galpao) {
      obs.push(...this.galpao.estantes.map((e) => m(e)), ...this.galpao.bancadas.map((b) => m(b)));
      const tp = this.galpao.tamPilar / 2;
      obs.push(...this.galpao.pilares.map((p) => m({ x0: p.x - tp, z0: p.z - tp, x1: p.x + tp, z1: p.z + tp })));
    }
    this.caminhada.obstaculos = obs;
    this.caminhada.limites = this.galpao ? m(this.galpao.interno) : m({ x0: -g.comprimento / 2, x1: g.comprimento / 2, z0: -g.larguraTotal / 2, z1: g.larguraTotal / 2 }, 15);
    // começa na esquina do corredor da frente, olhando ao longo da estrutura
    const zFrente = (g.larguraTotal / 2) * MM;
    const ladoDocas = cfg.cenario.ladoDocas === 'fundo' && this.galpao ? -1 : 1;
    const meioCorredor = (cfg.layout.corredor * MM) / 2;
    const z = ladoDocas * (zFrente + meioCorredor + 1.5);
    const x = (-g.comprimento / 2) * MM - meioCorredor;
    this.anim = null;
    this.orbita.giroAuto = false;
    this.orbita.habilitada = false;
    this.desativarGiroscopio();
    this.caminhada.ativar(x, z, ladoDocas === 1 ? -0.75 : Math.PI + 0.75);
    this.aoMudarCaminhada?.(true);
    return true;
  }

  /** Vista pelo cubo: gira a câmera em volta do ponto que ela está olhando, mantendo a distância. */
  verDe(face: FaceCubo): void {
    this.pararApresentacao();
    if (this.caminhada.ativa) this.alternarCaminhada();
    const cam = this.motor.camera;
    const alvo: V3 = [...cam.alvo];
    const de = esfericaDe(subtrair(cam.posicao, alvo));
    const lateral = Math.PI / 2 - 0.05;
    const raioLado = de.raio;
    const destinos: Record<FaceCubo, { teta: number; fi: number; raio: number }> = {
      frente: { teta: 0, fi: lateral, raio: raioLado },
      tras: { teta: Math.PI, fi: lateral, raio: raioLado },
      direita: { teta: Math.PI / 2, fi: lateral, raio: raioLado },
      esquerda: { teta: -Math.PI / 2, fi: lateral, raio: raioLado },
      topo: { teta: 0, fi: 0.0006, raio: de.raio },
      iso: { teta: -0.614, fi: 1.088, raio: raioLado },
    };
    this.anim = null;
    this.orbita.giroAuto = false;
    this.orbita.parar();
    this.animEsf = { alvo, de, para: destinos[face], inicio: performance.now(), dur: 900 };
  }

  get medindo(): boolean {
    return !!this.medicao;
  }

  /** Liga/desliga a régua: dois cliques na vista medem a distância entre os pontos (piso ou estrutura). */
  alternarMedicao(): boolean {
    if (this.medicao) {
      this.limparMedida();
      this.medicao = null;
    } else {
      if (this.caminhada.ativa) this.alternarCaminhada();
      this.medicao = { pontos: [], objs: [] };
    }
    this.elDica.hidden = true;
    this.redesenhar = true;
    this.aoMudarMedicao?.(!!this.medicao);
    return !!this.medicao;
  }

  private limparMedida(): void {
    if (!this.medicao) return;
    for (const o of this.medicao.objs) this.motor.remover(o);
    this.medicao.objs = [];
  }

  private cliqueMedida(clientX: number, clientY: number): void {
    const m = this.medicao;
    const p = this.pontoNaCena(clientX, clientY);
    if (!m || !p) return;
    if (m.pontos.length >= 2) m.pontos = [];
    m.pontos.push(p);
    this.desenharMedida();
  }

  private desenharMedida(): void {
    const m = this.medicao;
    if (!m) return;
    this.limparMedida();
    const cor = corLinear(0xff3b6b);
    const l = new Linhas3D();
    l.testeProfundidade = false;
    l.ordem = 12;
    // marca em cruz em cada ponto
    for (const p of m.pontos) {
      const k = 0.25;
      l.segmento([p[0] - k, p[1], p[2]], [p[0] + k, p[1], p[2]], cor);
      l.segmento([p[0], p[1], p[2] - k], [p[0], p[1], p[2] + k], cor);
      l.segmento([p[0], p[1], p[2]], [p[0], p[1] + k * 1.6, p[2]], cor);
    }
    if (m.pontos.length === 2) {
      const [a, b] = m.pontos;
      l.segmento(a, b, cor);
      const total = comprimento(subtrair(b, a));
      const horiz = Math.hypot(b[0] - a[0], b[2] - a[2]);
      const dy = Math.abs(b[1] - a[1]);
      const fmt = (v: number) => `${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m`;
      const texto = dy > 0.1 ? `${fmt(total)} (horiz. ${fmt(horiz)} · alt. ${fmt(dy)})` : fmt(total);
      const meio: V3 = [(a[0] + b[0]) / 2, Math.max(a[1], b[1]) + 0.5, (a[2] + b[2]) / 2];
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 112;
      const c = canvas.getContext('2d')!;
      c.font = '700 50px "Segoe UI", system-ui, sans-serif';
      const w = Math.min(500, c.measureText(texto).width + 44);
      c.fillStyle = 'rgba(255, 59, 107, 0.95)';
      c.beginPath();
      c.roundRect((512 - w) / 2, 10, w, 92, 22);
      c.fill();
      c.fillStyle = '#fff';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(texto, 256, 58, 470);
      // tamanho do rótulo proporcional à distância da câmera, para dar para ler de longe e de perto
      const dist = comprimento(subtrair(this.motor.camera.posicao, meio));
      const larg = Math.max(1.6, dist * 0.18);
      m.objs.push(this.motor.adicionar(new Rotulo3D(canvas, meio, larg, larg * (112 / 512))));
      this.aoAvisar?.(`Distância: ${texto}. Clique de novo para medir outra.`);
    }
    m.objs.push(this.motor.adicionar(l));
    this.redesenhar = true;
  }

  get apresentando(): boolean {
    return !!this.apresentacao;
  }

  /** Começa o passeio automático da câmera (vista geral, docas, corredor, planta, outro ângulo). */
  iniciarApresentacao(): void {
    if (!this.cfg) return;
    if (this.caminhada.ativa) this.alternarCaminhada();
    if (this.sujo) this.reconstruir();
    const pontos = this.pontosApresentacao();
    const trechos: { p: V3; t: V3; dur: number }[] = [];
    for (const k of pontos) {
      // chega ao ponto e depois desliza devagar em volta do alvo (uns 14°)
      trechos.push({ p: k.p, t: k.t, dur: 3200 });
      const d = subtrair(k.p, k.t);
      const a = (k.giro ?? 14) * (Math.PI / 180);
      const girado: V3 = [d[0] * Math.cos(a) - d[2] * Math.sin(a), d[1], d[0] * Math.sin(a) + d[2] * Math.cos(a)];
      trechos.push({ p: k.avanco ? somar(k.p, k.avanco) : somar(k.t, girado), t: k.avanco ? somar(k.t, k.avanco) : k.t, dur: 5200 });
    }
    this.orbita.giroAuto = false;
    this.orbita.parar();
    this.animEsf = null;
    this.anim = null;
    this.apresentacao = { trechos, i: -1 };
    this.aoMudarApresentacao?.(true);
  }

  pararApresentacao(): void {
    if (!this.apresentacao) return;
    this.apresentacao = null;
    this.anim = null;
    this.orbita.parar();
    this.aoMudarApresentacao?.(false);
  }

  /** Pontos de câmera da apresentação, calculados a partir do projeto e do galpão. */
  private pontosApresentacao(): { p: V3; t: V3; giro?: number; avanco?: V3 }[] {
    const cfg = this.cfg!;
    const H = cfg.dimensoes.altura * MM;
    const c = this.centroCena;
    const lista: { p: V3; t: V3; giro?: number; avanco?: V3 }[] = [];
    const geral = this.pose('galpao', null);
    lista.push({ p: geral.p, t: geral.t, giro: 18 });
    // docas: de dentro do galpão, olhando para o recebimento e a expedição
    const g = this.galpao;
    if (g) {
      const zonas = g.zonas.filter((z) => z.tipo === 'recebimento' || z.tipo === 'expedicao');
      if (zonas.length) {
        const x0 = Math.min(...zonas.map((z) => z.x0)) * MM;
        const x1 = Math.max(...zonas.map((z) => z.x1)) * MM;
        const zc = (zonas[0].z0 + zonas[0].z1) / 2 * MM;
        const lado = g.docas[0]?.lado ?? 1;
        const t: V3 = [(x0 + x1) / 2, 1, zc + lado * 2];
        lista.push({ p: [t[0] - (x1 - x0) * 0.25, 7, zc - lado * 14], t, giro: -16 });
      }
    }
    // dentro de um corredor, na altura dos olhos, andando ao longo dele
    const ruas = this.enderecos?.ruas ?? [];
    if (ruas.length) {
      const r = ruas[Math.floor(ruas.length / 2)];
      const z = r.z * MM;
      const x0 = r.x0 * MM;
      const comp = (r.x1 - r.x0) * MM;
      const anda = Math.min(18, comp * 0.6);
      lista.push({ p: [x0 - 1.5, 1.9, z], t: [x0 + 8, 1.6 + H * 0.15, z], avanco: [anda, 0, 0] });
    }
    // de cima (planta) e o outro lado
    const planta = this.pose('planta', null);
    lista.push({ p: planta.p, t: planta.t, giro: 10 });
    lista.push({ p: [2 * c[0] - geral.p[0], geral.p[1] * 0.8, 2 * c[2] - geral.p[2]], t: geral.t, giro: 18 });
    return lista;
  }

  get andando(): boolean {
    return this.caminhada.ativa;
  }

  // ---------------------------------------------------------------- simulação

  get simulando(): boolean {
    return !!this.sim;
  }

  /** Começa (ou recomeça) a simulação com o projeto atual. */
  iniciarSimulacao(): void {
    if (!this.cfg) return;
    this.sim = new Simulacao(this.cfg, 7);
    this.assinaturaSim = JSON.stringify(this.cfg);
    if (!this.dinamico) this.dinamico = new DesenhistaDinamico(this.motor, this.mats);
    this.versaoCargas = -1;
  }

  pararSimulacao(): void {
    if (!this.sim) return;
    this.sim = null;
    this.apagarCalor();
    this.dinamico?.destruir();
    this.dinamico = null;
    if (this.cfg) this.desenharCargas(this.cfg);
  }

  private apagarCalor(): void {
    if (!this.loteCalor) return;
    this.motor.remover(this.loteCalor);
    this.loteCalor = null;
  }

  /** Mapa de calor: quadrados de 1 m no piso, de azul (pouco) a vermelho (muito movimento). */
  private desenharCalor(sim: Simulacao): void {
    const { celulas, max } = sim.mapaDeCalor();
    if (!this.loteCalor) {
      this.loteCalor = new Lote3D(GEO_CAIXA, material({ semLuz: true, transparente: true, opacidade: 0.62, escreveProfundidade: false }), Math.max(256, celulas.length));
      this.loteCalor.projetaSombra = false;
      this.loteCalor.ordem = 5;
      this.motor.adicionar(this.loteCalor);
    }
    const l = this.loteCalor;
    l.limpar();
    if (!max) return;
    // escala de cores: azul → ciano → verde → amarelo → vermelho
    const paleta: V3[] = [corLinear(0x2f6bff), corLinear(0x22d3ee), corLinear(0x34d399), corLinear(0xfacc15), corLinear(0xef4444)];
    const cor = (k: number): V3 => {
      const p = Math.min(0.9999, Math.max(0, k)) * (paleta.length - 1);
      const i = Math.floor(p);
      return interpolar(paleta[i], paleta[i + 1], p - i);
    };
    for (const c of celulas) {
      const k = c.t / max;
      if (k < 0.04) continue;
      l.adicionar([c.x, 0.015, c.z], [CELULA_CALOR * 0.94, 0.004, CELULA_CALOR * 0.94], QUAT_ID, cor(Math.sqrt(k)));
    }
  }

  /** Histórico dos indicadores da simulação (para os gráficos) */
  historicoSimulacao(): readonly AmostraOperacao[] {
    return this.sim?.historico ?? [];
  }

  indicadoresSimulacao(): Indicadores | null {
    return this.sim?.indicadores() ?? null;
  }

  private quadroSimulacao(dt: number): void {
    const sim = this.sim!;
    const cfg = this.cfg!;
    if (!this.simulacaoPausada) sim.passo(Math.min(dt, 0.1) * this.velocidadeSimulacao);
    // paletes que entraram ou saíram das estruturas: redesenha as cargas no máximo 4 vezes por segundo
    const agora = performance.now();
    if (sim.versao !== this.versaoCargas && agora - this.ultimoRedesenhoCargas > 250) {
      this.desenharCargas(cfg, sim.estadoDasVagas());
      this.versaoCargas = sim.versao;
      this.ultimoRedesenhoCargas = agora;
    }
    if (this.mostrarCalor && agora - this.ultimoCalor > 500) {
      this.desenharCalor(sim);
      this.ultimoCalor = agora;
    } else if (!this.mostrarCalor && this.loteCalor) this.apagarCalor();
    const d = this.dinamico!;
    d.limpar();
    const { largura: w, profundidade: pd, alturaCarga } = cfg.palete;
    const corCarga = hexDe(cfg.cores.carga);
    const pecasDe = (tipo: CargaPosicao, semente: number): Peca[] =>
      tipo === 'vazio' ? [] : [...pecasPalete(w, pd, ALTURA_PALETE, false, semente), ...pecasCarga(tipoDaPosicao(tipo, semente), w, pd, ALTURA_PALETE, alturaCarga, corCarga, false, semente)];
    for (const a of sim.agentes) {
      d.objeto(modeloDe(a), a.x, a.y, a.z, a.giro);
      if (a.tipo === 'pessoa' && a.carrinho !== null) d.objeto(carrinho(a.carrinho), a.x + Math.cos(a.giro) * 0.75, 0, a.z + Math.sin(a.giro) * 0.75, a.giro);
      if (a.carga) {
        // palete nos garfos: a profundidade do palete fica no sentido da empilhadeira
        const frente = a.tipo === 'retratil' ? GARFO_RETRATIL + a.avanco : GARFO_CONTRA;
        const x = a.x + Math.cos(a.giro) * frente;
        const z = a.z + Math.sin(a.giro) * frente;
        d.pecas(pecasDe(a.carga.tipo, a.carga.semente), x, a.y + a.garfo, z, Math.PI / 2 - a.giro);
      }
    }
    for (const p of sim.paletesSoltos()) d.pecas(pecasDe(p.carga.tipo, p.carga.semente), p.x, p.y, p.z, p.giro);
  }

  private rotuloEm(texto: string, pos: V3, largura: number): void {
    if (this.semRotulos) return; // imagem de apresentação: sem placas
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 112;
    const c = canvas.getContext('2d')!;
    c.font = '700 54px "Segoe UI", system-ui, sans-serif';
    const w = Math.min(500, c.measureText(texto).width + 48);
    c.fillStyle = 'rgba(20, 24, 32, 0.78)';
    c.beginPath();
    c.roundRect((512 - w) / 2, 10, w, 92, 22);
    c.fill();
    c.fillStyle = '#ffffff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(texto, 256, 58, 470);
    this.incluir(new Rotulo3D(canvas, pos, largura, largura * (112 / 512)));
  }

  private desenharCotas(cfg: RackConfig): void {
    const g = geometria(cfg);
    const { altura: H, profundidade: prof, vao } = cfg.dimensoes;
    const x0 = (-g.comprimento / 2) * MM;
    const zF = (g.larguraTotal / 2) * MM;
    const linhas = new Linhas3D();
    linhas.testeProfundidade = false;
    linhas.ordem = 10;
    const cor = corLinear(0xffe08a);
    const seg = (a: V3, b: V3) => linhas.segmento(a, b, cor);
    const tq = 0.12;

    // altura
    const xa = x0 - 0.35;
    seg([xa, 0, zF], [xa, H * MM, zF]);
    seg([xa - tq, 0, zF], [xa + tq, 0, zF]);
    seg([xa - tq, H * MM, zF], [xa + tq, H * MM, zF]);
    this.rotulo(`Altura ${H} mm`, xa - 0.15, (H * MM) / 2, zF + 0.5);

    // vão
    const zv = zF + 0.45;
    const xv0 = x0 + g.colB * MM;
    const xv1 = xv0 + vao * MM;
    seg([xv0, 0.02, zv], [xv1, 0.02, zv]);
    seg([xv0, 0.02, zv - tq], [xv0, 0.02, zv + tq]);
    seg([xv1, 0.02, zv - tq], [xv1, 0.02, zv + tq]);
    this.rotulo(`Vão ${vao} mm`, (xv0 + xv1) / 2, 0.3, zv + 0.25);

    // profundidade
    const zp0 = zF - prof * MM;
    seg([xa, 0.02, zp0], [xa, 0.02, zF]);
    seg([xa - tq, 0.02, zp0], [xa + tq, 0.02, zp0]);
    this.rotulo(`Prof. ${prof} mm`, xa - 0.5, 0.3, (zp0 + zF) / 2);

    this.incluir(linhas);
  }

  private rotulo(texto: string, x: number, y: number, z: number): void {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 112;
    const c = canvas.getContext('2d')!;
    c.font = '600 52px "Segoe UI", system-ui, sans-serif';
    const w = Math.min(500, c.measureText(texto).width + 44);
    c.fillStyle = 'rgba(20, 24, 32, 0.88)';
    c.beginPath();
    c.roundRect((512 - w) / 2, 10, w, 92, 18);
    c.fill();
    c.fillStyle = '#ffe08a';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(texto, 256, 58, 470);
    this.incluir(new Rotulo3D(canvas, [x, y, z], 1.9, 1.9 * (112 / 512)));
  }

  /** Move a câmera suavemente para o enquadramento da etapa. */
  /** Posição e alvo da câmera para um enquadramento (sem mover a câmera). */
  private pose(nome: NomePose, planoSelId: string | null): { p: V3; t: V3; girar: boolean } {
    if (nome === 'projeto') nome = 'layout';
    const cfg = this.cfg!;
    if (!baseadoEmPortaPaletes(cfg)) {
      // drive-in, dinâmico, push back: de frente para a entrada, em 3/4; de cima na "planta"
      const medidas =
        cfg.produto === 'driveIn'
          ? { ...geometriaDriveIn(cfg), altura: cfg.driveIn.altura }
          : cfg.produto === 'mezanino'
            ? { largura: cfg.mezanino.comprimento, profundidade: cfg.mezanino.largura + geometriaMezanino(cfg).pisada, altura: cfg.mezanino.altura + 1100 }
            : { ...geometriaFluxo(cfg), altura: fluxoDe(cfg).altura };
      const Ld = medidas.largura * MM;
      const Pd = medidas.profundidade * MM;
      const Hd = medidas.altura * MM;
      const cam = this.motor.camera;
      const fov = (cam.fov * Math.PI) / 180;
      const t: V3 = [0, Hd * 0.35, 0];
      if (nome === 'planta') {
        const dist = Math.max(Ld / cam.aspecto, Pd) / (2 * Math.tan(fov / 2)) * 1.15 + Hd;
        return { t: [0, 0, 0], p: somar([0, 0, 0], vetorDe({ raio: dist, teta: 0, fi: 0.0006 })), girar: false };
      }
      const R = (Math.max(Ld, Pd, Hd) / (2 * Math.tan(fov / 2) * Math.min(1, cam.aspecto))) * 1.6 + Math.max(Ld, Pd) * 0.5 + 4;
      const dir: V3 = nome === 'planos' || nome === 'paletes' ? [-0.25, 0.3, -1] : [-0.55, 0.5, -0.8];
      return { t, p: somar(t, escalar(normalizar(dir), R)), girar: nome === 'resumo' };
    }
    const g = geometria(cfg);
    const L = g.comprimento * MM;
    const W = g.larguraTotal * MM;
    const H = cfg.dimensoes.altura * MM;
    const vao = cfg.dimensoes.vao * MM;
    const prof = cfg.dimensoes.profundidade * MM;
    const x0 = -L / 2;
    const zF = W / 2;
    const xVao = x0 + g.colB * MM + vao / 2;
    const zFileira = zF - prof / 2;
    const cam = this.motor.camera;
    const fov = (cam.fov * Math.PI) / 180;
    // distância para enquadrar tudo, corrigida quando a área 3D é mais alta que larga
    const R = Math.max(L, W, H) / (2 * Math.tan(fov / 2) * Math.min(1, cam.aspecto)) + Math.max(L, W) * 0.35 + 3;

    let p: V3;
    let t: V3;
    let girar = false;
    switch (nome) {
      case 'dimensoes':
        t = [xVao - vao * 0.15, H * 0.45, zFileira];
        p = [xVao - vao * 1.3 - 1.5, H * 0.6, zF + Math.max(H, vao) * 1.7 + 2.5];
        break;
      case 'colunas':
        t = [x0 + 0.05, 0.75, zF - 0.15];
        p = [x0 - 1.7, 1.35, zF + 2.5];
        break;
      case 'planos': {
        const sel = todosPlanos(cfg).find((x) => x.id === planoSelId) ?? cfg.planos[0];
        const y = (sel?.altura ?? 1400) * MM;
        t = [xVao, y, zFileira];
        p = [xVao - vao * 0.7, y + 1.5, zF + vao * 2.1 + 1.8];
        break;
      }
      case 'paletes':
        t = [xVao, Math.min(H * 0.35, 2.2), zFileira];
        p = [xVao + vao * 0.9, Math.min(H * 0.45, 3) + 0.4, zF + 4.6];
        break;
      case 'cores':
        t = [x0 + Math.min(L, 6) / 2, H * 0.45, zF - prof / 2];
        p = [x0 + Math.min(L, 6) + 2.5, H * 0.75, zF + Math.max(5, H * 1.1)];
        break;
      case 'galpao':
      case 'planta': {
        // o galpão inteiro (ou só a estrutura, sem galpão): em 3/4 ou de cima, como planta baixa
        const cen = cenario(cfg);
        const r = cen.ativo ? cen.interno : { x0: -g.comprimento / 2, x1: g.comprimento / 2, z0: -g.larguraTotal / 2, z1: g.larguraTotal / 2 };
        const X = (r.x1 - r.x0) * MM;
        const Z = (r.z1 - r.z0) * MM;
        t = [((r.x0 + r.x1) / 2) * MM, 0, ((r.z0 + r.z1) / 2) * MM];
        if (nome === 'planta') {
          const d = Math.max(X / cam.aspecto, Z) / (2 * Math.tan(fov / 2)) * 1.1 + H;
          p = somar(t, vetorDe({ raio: d, teta: 0, fi: 0.0006 }));
        } else {
          const d = Math.max(X, Z) / (2 * Math.tan(fov / 2) * Math.min(1, cam.aspecto)) + 4;
          p = somar(t, escalar(normalizar([-0.5, 0.62, 0.75]), d));
        }
        break;
      }
      case 'resumo':
        girar = true;
      // eslint-disable-next-line no-fallthrough
      default:
        t = [0, H * 0.4, 0];
        p = somar(t, escalar(normalizar([-0.55, 0.5, 0.78]), R));
    }

    return { p, t, girar };
  }

  irPara(nome: NomePose, planoSelId: string | null = null, imediato = false): void {
    if (!this.cfg) return;
    this.pararApresentacao();
    const { p, t, girar } = this.pose(nome, planoSelId);
    const cam = this.motor.camera;
    if (this.caminhada.ativa) this.alternarCaminhada();
    this.orbita.giroAuto = girar;
    this.orbita.parar();
    this.animEsf = null;
    if (imediato) {
      this.anim = null;
      cam.posicao = p;
      cam.alvo = t;
      return;
    }
    this.anim = { p0: [...cam.posicao], t0: [...cam.alvo], p1: p, t1: t, inicio: performance.now(), dur: 1300 };
  }

  // ---------------------------------------------------------------- giroscópio (celular)
  private giro: { alfa0: number; inclinacao0: number; teta0: number; fi0: number } | null = null;
  private giroAtivo = false;
  /** Avisado quando o giroscópio liga ou desliga (inclusive sozinho, ao entrar no modo andar) */
  aoMudarGiroscopio: ((ativo: boolean) => void) | null = null;

  get giroscopioAtivo(): boolean {
    return this.giroAtivo;
  }

  private aoOrientar = (ev: DeviceOrientationEvent): void => {
    if (ev.alpha == null || ev.beta == null || ev.gamma == null) return;
    // com o aparelho deitado, quem mede a inclinação para frente/trás é o gamma
    const angulo = screen.orientation?.angle ?? 0;
    const inclinacao = angulo === 90 ? -ev.gamma : angulo === 270 ? ev.gamma : ev.beta;
    const cam = this.motor.camera;
    const esf = esfericaDe([cam.posicao[0] - cam.alvo[0], cam.posicao[1] - cam.alvo[1], cam.posicao[2] - cam.alvo[2]]);
    if (!this.giro) {
      this.giro = { alfa0: ev.alpha, inclinacao0: inclinacao, teta0: esf.teta, fi0: esf.fi };
      return;
    }
    const grau = Math.PI / 180;
    const dAlfa = ((ev.alpha - this.giro.alfa0 + 540) % 360) - 180; // menor diferença, em graus
    const teta = this.giro.teta0 + dAlfa * grau;
    const fi = Math.min(Math.PI / 2 - 0.02, Math.max(0.15, this.giro.fi0 + (inclinacao - this.giro.inclinacao0) * grau));
    // suaviza o tremor da mão; o raio vem da câmera atual, então o zoom por pinça continua valendo
    esf.teta += (teta - esf.teta) * 0.25;
    esf.fi += (fi - esf.fi) * 0.25;
    cam.posicao = somar(cam.alvo, vetorDe(esf));
  };

  /** Liga a câmera ao giroscópio do aparelho. No iPhone o navegador pede permissão ao usuário. */
  async ativarGiroscopio(): Promise<boolean> {
    const Evento = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }).DeviceOrientationEvent;
    if (!Evento) return false;
    if (typeof Evento.requestPermission === 'function') {
      try {
        if ((await Evento.requestPermission()) !== 'granted') return false;
      } catch {
        return false;
      }
    }
    this.desativarGiroscopio();
    this.anim = null;
    this.orbita.giroAuto = false;
    this.giroAtivo = true;
    window.addEventListener('deviceorientation', this.aoOrientar);
    this.aoMudarGiroscopio?.(true);
    return true;
  }

  desativarGiroscopio(): void {
    const estava = this.giroAtivo;
    if (estava) window.removeEventListener('deviceorientation', this.aoOrientar);
    this.giroAtivo = false;
    if (estava) this.aoMudarGiroscopio?.(false);
    this.giro = null;
  }

  /** Recomeça a referência do giroscópio (depois de o usuário arrastar a cena com o dedo). */
  private recentrarGiroscopio(): void {
    this.giro = null;
  }

  destruir(): void {
    this.pararSimulacao();
    this.cubo.destruir();
    this.desativarGiroscopio();
    cancelAnimationFrame(this.quadro);
    this.observador.disconnect();
    this.orbita.destruir();
    this.motor.destruir();
    this.motor.canvas.remove();
  }
}

// ---------------------------------------------------------------- miniaturas das cargas

const memoMiniaturas = new Map<string, Map<CargaPosicao, string>>();

/**
 * Imagem (data URL) de um palete com cada tipo de carga, desenhada pelo próprio motor num canvas fora da
 * tela. Usada nos cartões de escolha da carga. Fica em memória por cor e medida do palete.
 */
export function miniaturasCarga(cfg: RackConfig, tipos: CargaPosicao[]): Map<CargaPosicao, string> {
  const { largura: w, profundidade: d, alturaCarga } = cfg.palete;
  const chave = `${cfg.cores.carga}|${w}|${d}|${alturaCarga}`;
  const memo = memoMiniaturas.get(chave) ?? new Map<CargaPosicao, string>();
  memoMiniaturas.set(chave, memo);
  const faltam = tipos.filter((t) => !memo.has(t));
  if (!faltam.length) return memo;

  const canvas = document.createElement('canvas');
  let motor: Motor;
  try {
    motor = new Motor(canvas);
  } catch {
    return memo; // sem WebGL: os cartões ficam só com o nome
  }
  motor.redimensionar(168, 126, 2);
  motor.fundo = corSrgb(0x2a303b);
  motor.neblina = { cor: corLinear(0x2a303b), perto: 50, longe: 200 };
  motor.hemisferio = { ceu: escalar(corLinear(0xdfe8ff), 1.25), chao: escalar(corLinear(0x3a3f4a), 1.25) };
  motor.luz = { posicao: [2.5, 6, 4], alvo: [0, 0, 0], cor: [2.2, 2.2, 2.2] };
  Object.assign(motor.sombra, { tamanho: 1024, esq: -4, dir: 4, baixo: -4, cima: 4, perto: 0.5, longe: 20 });
  const piso = new Lote3D(GEO_CAIXA, material({ cor: corLinear(0x3d4552), rugosidade: 0.9 }), 1);
  piso.adicionar([0, -0.01, 0], [12, 0.02, 12]);
  piso.projetaSombra = false;
  motor.adicionar(piso);

  const corCarga = hexDe(cfg.cores.carga);
  const mats = materiaisCarga();
  const H = Math.max(alturaCarga, 900) * MM;
  for (const tipo of faltam) {
    const objetos: Objeto3D[] = [];
    const montador = new MontadorCargas(mats);
    // o misto mostra três paletes diferentes lado a lado
    const lista: [Exclude<CargaPosicao, 'misto' | 'vazio'>, number][] =
      tipo === 'misto' ? [['caixas', -w - 120], ['tambores', 0], ['sacaria', w + 120]] : tipo === 'vazio' ? [] : [[tipo, 0]];
    for (const [t, x] of lista) montador.adicionar([...pecasPalete(w, d, ALTURA_PALETE, true, 7), ...pecasCarga(t, w, d, ALTURA_PALETE, alturaCarga, corCarga, true, 7)], x, 0, 0);
    objetos.push(...montador.lotes());
    if (tipo === 'vazio') {
      // posição vazia: só o contorno tracejado no chão
      const l = new Linhas3D();
      const a: V3 = [(-w / 2) * MM, 0.01, (-d / 2) * MM];
      const b: V3 = [(w / 2) * MM, 0.01, (d / 2) * MM];
      const cor = corLinear(0xaab4c2);
      const passo = 0.12;
      for (let x = a[0]; x < b[0]; x += passo * 2) for (const z of [a[2], b[2]]) l.segmento([x, 0.01, z], [Math.min(b[0], x + passo), 0.01, z], cor);
      for (let z = a[2]; z < b[2]; z += passo * 2) for (const x of [a[0], b[0]]) l.segmento([x, 0.01, z], [x, 0.01, Math.min(b[2], z + passo)], cor);
      objetos.push(l);
    }
    for (const o of objetos) motor.adicionar(o);
    const largo = tipo === 'misto' ? 3.3 : 1.2;
    motor.camera.alvo = [0, H * 0.42, 0];
    motor.camera.posicao = somar(motor.camera.alvo, escalar(normalizar([0.75, 0.62, 1]), largo * 1.25 + H * 0.6));
    motor.renderizar();
    memo.set(tipo, canvas.toDataURL('image/png'));
    for (const o of objetos) motor.remover(o);
  }
  motor.destruir();
  return memo;
}
