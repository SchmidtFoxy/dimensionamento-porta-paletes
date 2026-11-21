// Simulação da operação do armazém (sem DOM): caminhões chegam às docas, empilhadeiras contrabalançadas
// descarregam e carregam, empilhadeiras retráteis guardam e tiram paletes das estruturas, e pessoas
// fazem picking. É uma animação guiada pelo layout real do projeto, não um estudo de capacidade.
//
// Unidades: metros e segundos (de simulação). Mesmo sistema da cena 3D: estrutura centrada na origem,
// X ao longo das fileiras, Z de um bloco para o outro, Y para cima. Direção de um agente: ângulo `giro`
// no plano XZ, com a frente em (cos giro, sin giro).

import { geometria } from './calculo.ts';
import { posicoesPalete, tipoDaPosicao } from './cargas.ts';
import { cenario } from './cenario.ts';
import type { CargaPosicao, RackConfig } from './modelo.ts';
import { ALTURA_CARRETA, COMPRIMENTO_CAMINHAO, GARFO_CONTRA, GARFO_RETRATIL } from './modelos3d.ts';

const MM = 0.001;
type P = [number, number];

// ---------------------------------------------------------------- sorteio com semente

function gerador(semente: number): () => number {
  let a = semente >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- agentes e ações

export type TipoAgente = 'retratil' | 'contrabalancada' | 'caminhao' | 'pessoa';

type Acao =
  | { tipo: 'ir'; pontos: P[]; vel: number; re?: boolean }
  | { tipo: 'girar'; alvo: number }
  | { tipo: 'garfo'; alvo: number }
  | { tipo: 'avanco'; alvo: number }
  | { tipo: 'esperar'; t: number }
  | { tipo: 'fazer'; fn: () => void };

export interface Carga {
  tipo: CargaPosicao;
  semente: number;
}

export interface Agente {
  id: number;
  tipo: TipoAgente;
  x: number;
  /** Altura da base (os caminhões ficam no pátio, abaixo do piso do galpão) */
  y: number;
  z: number;
  giro: number;
  garfo: number;
  avanco: number;
  carga: Carga | null;
  /** Fase da caminhada das pessoas (rad) */
  passo: number;
  andando: boolean;
  abaixada: boolean;
  /** Pessoa empurrando carrinho: quantas caixas já pegou */
  carrinho: number | null;
  portaAberta: boolean;
  /** O que está fazendo, para o painel */
  estado: string;
  acoes: Acao[];
  /** Pode girar parado (empilhadeiras e pessoas); caminhões só seguem o caminho */
  giraParado: boolean;
  velGiro: number;
  /** Caminhão: doca e paletes na carreta (por posição: 0 = junto da porta; null = vazia) */
  doca?: number;
  entrada?: boolean;
  paletes?: (Carga | null)[];
  capacidade?: number;
  saindo?: boolean;
  /** Corredor de referência da retrátil */
  corredor?: number;
  /** Há quanto tempo está parado esperando outro passar (s) */
  espera?: number;
  /** Pontos de desvio ainda pela frente (contornando alguém parado) */
  desvio?: number;
}

/** Posição de palete na estrutura, já com o ponto de acesso pelo corredor. */
interface Vaga {
  chave: string;
  x: number;
  y: number;
  /** Centro do palete em Z */
  z: number;
  /** Z da linha do corredor por onde se chega */
  zCorredor: number;
  /** +1: a estrutura fica em +Z do corredor (a empilhadeira olha para +Z) */
  sentido: 1 | -1;
  indiceCorredor: number;
  carga: Carga | null;
  reservada: boolean;
}

interface Baia {
  x: number;
  z: number;
  carga: Carga | null;
  reservada: boolean;
}

interface Doca {
  x: number;
  /** Face interna da parede */
  zInterno: number;
  lado: 1 | -1;
  entrada: boolean;
  caminhao: Agente | null;
}

export interface Indicadores {
  /** Segundos desde o início (o relógio começa às 7h) */
  tempo: number;
  movimentosHora: number;
  movimentos: number;
  ocupacao: number;
  docasEmUso: number;
  docas: number;
  caminhoesAtendidos: number;
  recebidos: number;
  expedidos: number;
  empilhadeiras: number;
  pessoas: number;
  /** Parte do tempo em que as empilhadeiras estão trabalhando (não aguardando), nos últimos minutos */
  usoFrota: number;
}

/** Amostra do histórico (a cada 2 min simulados), para os gráficos da operação */
export interface AmostraOperacao {
  tempo: number;
  movimentosHora: number;
  ocupacao: number;
  docasEmUso: number;
  usoFrota: number;
}

const INTERVALO_AMOSTRA = 120;

const VEL = { retratil: 2.4, contra: 2.8, garfo: 0.45, avanco: 0.35, pessoa: 1.25, caminhao: 6, manobra: 1.6 };

/** Lado da célula do mapa de calor (m) */
export const CELULA_CALOR = 1;

export class Simulacao {
  tempo = 0;
  /** Tempo (s) que empilhadeiras e pessoas passaram andando em cada célula de 1 m do piso */
  private calor = new Map<string, { x: number; z: number; t: number }>();
  /** Histórico dos indicadores (uma amostra a cada 2 min simulados; guarda as últimas 24 h) */
  readonly historico: AmostraOperacao[] = [];
  private proximaAmostra = 0;
  /** Tempo de empilhadeira trabalhando e total, na janela atual (zerados a cada amostra) */
  private frotaOcupada = 0;
  private frotaTotal = 0;
  private usoFrotaUltimo = 0;
  readonly agentes: Agente[] = [];
  /** Muda sempre que um palete entra ou sai de uma estrutura (a cena redesenha as cargas) */
  versao = 0;
  private vagas: Vaga[] = [];
  private porChave = new Map<string, Vaga>();
  private receb: Baia[] = [];
  private exped: Baia[] = [];
  private docas: Doca[] = [];
  private corredores: number[] = [];
  private xEsq = 0;
  private xDir = 0;
  /** Linha de corredor ao lado das docas (de onde se chega às baias) */
  private zLado = 0;
  /** Sentido das docas (+1 = docas em +Z) */
  private s: 1 | -1 = 1;
  private zFaixaDocas = 0;
  private galpao: ReturnType<typeof cenario> | null = null;
  private eventos: number[] = [];
  private movimentos = 0;
  private atendidos = 0;
  private recebidos = 0;
  private expedidos = 0;
  private proximoCaminhao = 20;
  private proximoId = 1;
  private readonly rnd: () => number;
  private readonly cfg: RackConfig;

  constructor(cfg: RackConfig, semente = 7) {
    this.cfg = cfg;
    this.rnd = gerador(semente);
    this.montar();
  }

  // ---------------------------------------------------------------- leitura

  /** Carga atual de cada posição de palete das estruturas (chave da posição → tipo ou 'vazio'). */
  estadoDasVagas(): Map<string, CargaPosicao> {
    const m = new Map<string, CargaPosicao>();
    for (const v of this.vagas) m.set(v.chave, v.carga ? v.carga.tipo : 'vazio');
    return m;
  }

  /** Paletes no chão (baias de recebimento e expedição) e dentro das carretas nas docas. */
  paletesSoltos(): { x: number; y: number; z: number; giro: number; carga: Carga }[] {
    const lista: { x: number; y: number; z: number; giro: number; carga: Carga }[] = [];
    for (const b of [...this.receb, ...this.exped]) if (b.carga) lista.push({ x: b.x, y: 0, z: b.z, giro: 0, carga: b.carga });
    for (const d of this.docas) {
      const c = d.caminhao;
      if (!c || !c.portaAberta || !c.paletes) continue;
      c.paletes.forEach((carga, k) => {
        if (!carga) return;
        const p = this.vagaCarreta(d, k);
        lista.push({ x: p[0], y: 0, z: p[1], giro: 0, carga });
      });
    }
    return lista;
  }

  /** Células do piso com o tempo de circulação acumulado (para o mapa de calor) e o maior valor. */
  mapaDeCalor(): { celulas: { x: number; z: number; t: number }[]; max: number } {
    const celulas = [...this.calor.values()];
    // o maior valor ignora os 2% mais altos (pontos de espera), para o mapa não ficar todo azul
    const ordenados = celulas.map((c) => c.t).sort((a, b) => a - b);
    const max = ordenados.length ? ordenados[Math.floor(ordenados.length * 0.98)] || ordenados[ordenados.length - 1] : 0;
    return { celulas, max };
  }

  private amostrar(): void {
    this.proximaAmostra = this.tempo + INTERVALO_AMOSTRA;
    if (this.frotaTotal > 0) this.usoFrotaUltimo = this.frotaOcupada / this.frotaTotal;
    this.frotaOcupada = 0;
    this.frotaTotal = 0;
    const ind = this.indicadores();
    this.historico.push({ tempo: this.tempo, movimentosHora: ind.movimentosHora, ocupacao: ind.ocupacao, docasEmUso: ind.docasEmUso, usoFrota: ind.usoFrota });
    if (this.historico.length > 720) this.historico.splice(0, this.historico.length - 720);
  }

  indicadores(): Indicadores {
    const ocupadas = this.vagas.filter((v) => v.carga).length;
    const janela = this.eventos.filter((t) => t > this.tempo - 3600).length;
    return {
      tempo: this.tempo,
      movimentosHora: Math.round(this.tempo < 3600 ? (janela * 3600) / Math.max(this.tempo, 300) : janela),
      movimentos: this.movimentos,
      ocupacao: this.vagas.length ? ocupadas / this.vagas.length : 0,
      docasEmUso: this.docas.filter((d) => d.caminhao).length,
      docas: this.docas.length,
      caminhoesAtendidos: this.atendidos,
      recebidos: this.recebidos,
      expedidos: this.expedidos,
      empilhadeiras: this.agentes.filter((a) => a.tipo === 'retratil' || a.tipo === 'contrabalancada').length,
      pessoas: this.agentes.filter((a) => a.tipo === 'pessoa').length,
      usoFrota: this.frotaTotal > 30 ? this.frotaOcupada / this.frotaTotal : this.usoFrotaUltimo,
    };
  }

  // ---------------------------------------------------------------- montagem do cenário

  private montar(): void {
    const cfg = this.cfg;
    const g = geometria(cfg);
    const L = g.comprimento * MM;
    const W = g.larguraTotal * MM;
    const cor = cfg.layout.corredor * MM;
    const cen = cenario(cfg);
    this.galpao = cen.ativo ? cen : null;
    this.s = this.galpao && cfg.cenario.ladoDocas === 'fundo' ? -1 : 1;
    const s = this.s;

    // corredores: entre blocos, mais o do lado das docas (sem galpão, os dois de fora)
    const zs: number[] = [];
    g.blocos.forEach((b, i) => {
      if (i < g.blocos.length - 1) zs.push((-g.larguraTotal / 2 + b.z0 + b.prof + b.corredorApos / 2) * MM);
    });
    if (this.galpao) zs.push(s * (W / 2 + cor / 2));
    else zs.push(W / 2 + cor / 2, -W / 2 - cor / 2);
    this.corredores = zs.sort((a, b) => a - b);
    this.zLado = s * (W / 2 + cor / 2);
    this.xEsq = -L / 2 - cor / 2;
    this.xDir = L / 2 + cor / 2;

    // vagas: cada posição de palete, ligada ao corredor por onde se alcança
    const prof = cfg.dimensoes.profundidade * MM;
    for (const p of posicoesPalete(cfg)) {
      const f = g.fileiras[p.fileira];
      const z0 = (-g.larguraTotal / 2 + f.z0) * MM;
      const faces: { face: number; sentido: 1 | -1 }[] = [];
      if (!f.dupla || f.primeiraDoBloco) faces.push({ face: z0, sentido: 1 });
      if (!f.dupla || !f.primeiraDoBloco) faces.push({ face: z0 + prof, sentido: -1 });
      let melhor: { zc: number; sentido: 1 | -1; i: number } | null = null;
      for (const { face, sentido } of faces) {
        // corredor do lado de fora desta face
        const i = this.corredores.findIndex((zc) => (sentido === 1 ? zc < face && face - zc < cor : zc > face && zc - face < cor));
        if (i >= 0 && (!melhor || sentido === -1)) melhor = { zc: this.corredores[i], sentido, i };
      }
      if (!melhor) continue;
      const v: Vaga = {
        chave: p.chave,
        x: p.x * MM,
        y: p.y * MM,
        z: p.z * MM,
        zCorredor: melhor.zc,
        sentido: melhor.sentido,
        indiceCorredor: melhor.i,
        carga: p.tipo === 'vazio' ? null : { tipo: p.tipo, semente: p.semente },
        reservada: false,
      };
      this.vagas.push(v);
      this.porChave.set(v.chave, v);
    }

    // galpão: baias de recebimento e expedição, docas, picking
    if (this.galpao) {
      const z = this.galpao;
      const baias = (tipo: 'recebimento' | 'expedicao'): Baia[] => {
        const zona = z.zonas.find((x) => x.tipo === tipo);
        if (!zona) return [];
        // uma fileira de baias perto do corredor (as empilhadeiras chegam pelos dois lados)
        const zPerto = s === 1 ? zona.z0 * MM : zona.z1 * MM;
        const zb = zPerto + s * 2.2;
        const lista: Baia[] = [];
        for (let x = zona.x0 * MM + 1.2; x <= zona.x1 * MM - 1.2; x += 1.6) lista.push({ x, z: zb, carga: null, reservada: false });
        return lista.slice(0, 16);
      };
      this.receb = baias('recebimento');
      this.exped = baias('expedicao');
      this.zFaixaDocas = (this.receb[0]?.z ?? this.zLado + s * 4) + s * 2.6;
      // docas de entrada na frente do recebimento, de saída na frente da expedição
      const rec = z.zonas.find((x) => x.tipo === 'recebimento');
      const meio = rec ? rec.x1 + 300 : (z.interno.x0 + z.interno.x1) / 2;
      this.docas = z.docas.map((d, i) => ({
        x: d.x * MM,
        zInterno: d.z * MM,
        lado: d.lado,
        entrada: z.docas.length === 1 ? i % 2 === 0 : d.x < meio,
        caminhao: null,
      }));
      if (this.docas.length === 1) this.docas[0].entrada = true;
      // para a demonstração começar com todos trabalhando: paletes já separados na expedição e
      // alguns recém-chegados no recebimento; o primeiro caminhão vem logo
      if (this.docas.length) {
        const novo = (): Carga => {
          const semente = Math.floor(this.rnd() * 1e9);
          return { tipo: tipoDaPosicao(cfg.palete.tipoCarga, semente), semente };
        };
        this.exped.slice(0, Math.min(10, this.exped.length)).forEach((b) => (b.carga = novo()));
        this.receb.slice(0, 3).forEach((b) => (b.carga = novo()));
        this.proximoCaminhao = 6;
      }
    }

    // frota: uma retrátil por corredor com vagas (até 6), contrabalançadas nas docas, pessoas no picking
    const usados = [...new Set(this.vagas.map((v) => v.indiceCorredor))].slice(0, 6);
    if (!usados.length && this.vagas.length) usados.push(this.vagas[0].indiceCorredor);
    usados.forEach((ic, k) => {
      const a = this.novoAgente('retratil', this.xDir - 1.5 - k * 0.2, this.corredores[ic], Math.PI);
      a.corredor = ic;
    });
    if (this.docas.length && (this.receb.length || this.exped.length)) {
      const n = Math.max(1, Math.min(4, Math.ceil(this.docas.length / 2)));
      for (let k = 0; k < n; k++) {
        const d = this.docas[k % this.docas.length];
        this.novoAgente('contrabalancada', d.x + 2, this.zFaixaDocas, -s * (Math.PI / 2));
      }
    }
    const zp = this.galpao?.zonas.find((x) => x.tipo === 'picking');
    if (zp && this.galpao?.estantes.length) {
      const n = Math.min(4, Math.max(2, this.galpao.estantes.length));
      for (let k = 0; k < n; k++) {
        const a = this.novoAgente('pessoa', this.galpao.estantes[0].x0 * MM - 1, ((zp.z0 + zp.z1) / 2) * MM, 0);
        a.carrinho = 0;
      }
    }
    if (this.receb.length) this.novoAgente('pessoa', this.receb[0].x, this.zFaixaDocas + s * 1.5, 0); // conferente
    if (!this.galpao) this.novoAgente('pessoa', this.xEsq, this.corredores[0] ?? 0, 0);
  }

  private novoAgente(tipo: TipoAgente, x: number, z: number, giro: number): Agente {
    const a: Agente = {
      id: this.proximoId++,
      tipo,
      x,
      y: 0,
      z,
      giro,
      garfo: tipo === 'pessoa' || tipo === 'caminhao' ? 0 : 0.15,
      avanco: 0,
      carga: null,
      passo: this.rnd() * 6,
      andando: false,
      abaixada: false,
      carrinho: null,
      portaAberta: false,
      estado: 'Parado',
      acoes: [],
      giraParado: tipo !== 'caminhao',
      velGiro: tipo === 'pessoa' ? 5 : tipo === 'caminhao' ? 0.6 : 1.4,
    };
    this.agentes.push(a);
    return a;
  }

  // ---------------------------------------------------------------- rotas

  /** Caminho pelos corredores de (x, z) até (x2, z2); os dois pontos devem estar em linhas de corredor. */
  private rotaCorredores(x: number, z: number, x2: number, z2: number): P[] {
    if (Math.abs(z - z2) < 0.05) return [[x2, z2]];
    const custo = (xc: number) => Math.abs(x - xc) + Math.abs(x2 - xc);
    const xc = custo(this.xEsq) <= custo(this.xDir) ? this.xEsq : this.xDir;
    return [
      [xc, z],
      [xc, z2],
      [x2, z2],
    ];
  }

  /** Corredor mais próximo de um Z. */
  private corredorDe(z: number): number {
    let melhor = this.corredores[0] ?? z;
    for (const c of this.corredores) if (Math.abs(c - z) < Math.abs(melhor - z)) melhor = c;
    return melhor;
  }

  /** Da posição atual da empilhadeira (onde estiver) até um ponto de corredor. */
  private rotaAte(a: Agente, x2: number, z2: number): P[] {
    const pontos: P[] = [];
    const x = a.x;
    let z = a.z;
    // fora de um corredor (nas baias, por exemplo): volta primeiro para a linha mais próxima
    const zc = this.corredorDe(z);
    if (Math.abs(zc - z) > 0.05) {
      pontos.push([x, zc]);
      z = zc;
    }
    pontos.push(...this.rotaCorredores(x, z, x2, z2));
    return pontos;
  }

  // ---------------------------------------------------------------- passo

  /** Avança a simulação `dt` segundos (em passos pequenos). */
  passo(dt: number): void {
    let resta = Math.min(dt, 120);
    while (resta > 1e-6) {
      const h = Math.min(resta, 0.05);
      this.tempo += h;
      for (const a of [...this.agentes]) this.atualizarAgente(a, h);
      this.chegadaDeCaminhoes();
      for (const a of this.agentes) {
        if (a.tipo !== 'retratil' && a.tipo !== 'contrabalancada') continue;
        this.frotaTotal += h;
        if (!a.estado.startsWith('Aguardando') && a.estado !== 'Parado') this.frotaOcupada += h;
      }
      if (this.tempo >= this.proximaAmostra) this.amostrar();
      resta -= h;
    }
  }

  private atualizarAgente(a: Agente, h: number): void {
    let tempo = h;
    a.andando = false;
    // limite de segurança: tarefas sem duração não podem prender o laço
    for (let voltas = 0; tempo > 1e-6 && voltas < 60; voltas++) {
      const acao = a.acoes[0];
      if (!acao) {
        this.novaTarefa(a);
        if (!a.acoes.length) return;
        continue;
      }
      tempo = this.executar(a, acao, tempo);
      if (tempo > 0) a.acoes.shift();
    }
    if (a.andando && a.tipo === 'pessoa') a.passo += h * 7.5;
    if (a.andando && a.tipo !== 'caminhao') {
      const ix = Math.floor(a.x / CELULA_CALOR);
      const iz = Math.floor(a.z / CELULA_CALOR);
      const k = ix + ':' + iz;
      const c = this.calor.get(k);
      if (c) c.t += h;
      else this.calor.set(k, { x: (ix + 0.5) * CELULA_CALOR, z: (iz + 0.5) * CELULA_CALOR, t: h });
    }
  }

  /** Executa parte da ação; devolve o tempo que sobrou (> 0 = a ação terminou). */
  private executar(a: Agente, acao: Acao, t: number): number {
    switch (acao.tipo) {
      case 'fazer':
        acao.fn();
        return t || 1e-6;
      case 'esperar':
        acao.t -= t;
        return acao.t <= 0 ? -acao.t || 1e-6 : 0;
      case 'garfo':
      case 'avanco': {
        const atual = acao.tipo === 'garfo' ? a.garfo : a.avanco;
        const v = acao.tipo === 'garfo' ? VEL.garfo : VEL.avanco;
        const d = acao.alvo - atual;
        const passo = v * t;
        const novo = Math.abs(d) <= passo ? acao.alvo : atual + Math.sign(d) * passo;
        if (acao.tipo === 'garfo') a.garfo = novo;
        else a.avanco = novo;
        return novo === acao.alvo ? t - Math.abs(d) / v || 1e-6 : 0;
      }
      case 'girar': {
        const d = difAngulo(acao.alvo, a.giro);
        const passo = a.velGiro * t;
        if (Math.abs(d) <= passo) {
          a.giro = acao.alvo;
          return t - Math.abs(d) / a.velGiro || 1e-6;
        }
        a.giro += Math.sign(d) * passo;
        return 0;
      }
      case 'ir': {
        let resta = t;
        while (acao.pontos.length && resta > 1e-6) {
          const [tx, tz] = acao.pontos[0];
          const dx = tx - a.x;
          const dz = tz - a.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 1e-4) {
            acao.pontos.shift();
            if (a.desvio) a.desvio--;
            continue;
          }
          const rumo = Math.atan2(dz, dx) + (acao.re ? Math.PI : 0);
          const dif = difAngulo(rumo, a.giro);
          if (a.giraParado && Math.abs(dif) > 0.12) {
            // vira parado antes de seguir
            const passo = a.velGiro * resta;
            if (Math.abs(dif) <= passo) {
              a.giro = rumo;
              resta -= Math.abs(dif) / a.velGiro;
            } else {
              a.giro += Math.sign(dif) * passo;
              resta = 0;
            }
            continue;
          }
          // trânsito: não entra em quem está logo à frente (espera a vez; ver livre())
          const bloqueio = this.bloqueio(a, dx / dist, dz / dist);
          if (bloqueio) {
            a.espera = (a.espera ?? 0) + resta;
            resta = 0;
            // quem está no caminho está parado (trabalhando ou esperando): contorna pelo lado
            if (a.espera > 0.8 && !this.rumoDe(bloqueio)) {
              // parado à toa em cima do caminho: ele mesmo sai da frente; trabalhando: contorna
              if (bloqueio.acoes[0]?.tipo === 'esperar' && bloqueio.estado.startsWith('Aguardando')) this.abrirCaminho(bloqueio, dx / dist, dz / dist, a, acao.pontos);
              else this.contornar(a, acao.pontos, dx / dist, dz / dist, dist, bloqueio);
            }
            break;
          }
          a.espera = 0;
          if (!a.giraParado) a.giro = rumo;
          else a.giro += dif;
          const anda = acao.vel * resta;
          a.andando = true;
          if (anda >= dist) {
            a.x = tx;
            a.z = tz;
            resta -= dist / acao.vel;
            acao.pontos.shift();
            if (a.desvio) a.desvio--;
          } else {
            a.x += (dx / dist) * anda;
            a.z += (dz / dist) * anda;
            resta = 0;
          }
        }
        return acao.pontos.length ? 0 : resta || 1e-6;
      }
    }
  }

  // ---------------------------------------------------------------- trânsito

  /** Para onde o agente está indo agora (vetor unitário), ou null se está parado. */
  private rumoDe(b: Agente): P | null {
    const ac = b.acoes[0];
    if (!ac || ac.tipo !== 'ir' || !ac.pontos.length) return null;
    const dx = ac.pontos[0][0] - b.x;
    const dz = ac.pontos[0][1] - b.z;
    const d = Math.hypot(dx, dz);
    return d > 1e-4 ? [dx / d, dz / d] : null;
  }

  /** `b` está no caminho de quem anda de `a` no sentido (ux, uz)? */
  private noCaminho(a: Agente, ux: number, uz: number, b: Agente): boolean {
    if (b === a || b.tipo === 'caminhao' || Math.abs(b.y - a.y) > 0.5) return false;
    const rx = b.x - a.x;
    const rz = b.z - a.z;
    const frente = rx * ux + rz * uz;
    const lado = Math.abs(rx * uz - rz * ux);
    const pessoa = a.tipo === 'pessoa' && b.tipo === 'pessoa';
    const alcance = pessoa ? 0.9 : a.tipo === 'pessoa' || b.tipo === 'pessoa' ? 1.8 : 2.4;
    const largura = pessoa ? 0.55 : 1.15;
    return frente > 0.05 && frente < alcance && lado < largura;
  }

  /**
   * Pode seguir? Espera quem está logo à frente. Quando os dois se esperam (de frente um para o outro),
   * passa o de menor número; e ninguém espera mais de 6 s (evita qualquer travamento).
   */
  private bloqueio(a: Agente, ux: number, uz: number): Agente | null {
    if (a.tipo === 'caminhao' || (a.espera ?? 0) > 6) return null;
    for (const b of this.agentes) {
      if (!this.noCaminho(a, ux, uz, b)) continue;
      const rb = this.rumoDe(b);
      // contornando: ignora quem está parado (é dele que está desviando)
      if (!rb && a.desvio) continue;
      // o outro também está parado por minha causa: passa o de menor número
      if (rb && a.id < b.id && this.noCaminho(b, rb[0], rb[1], a)) continue;
      return b;
    }
    return null;
  }

  /**
   * `b` está ocioso no caminho de `a`: segue pela mesma linha (um corredor) até ficar depois do destino
   * de `a`; se não houver espaço à frente, recua para trás de `a`... não: vai para o outro lado do destino.
   */
  private abrirCaminho(b: Agente, ux: number, uz: number, a: Agente, pontos: P[]): void {
    const destino = pontos[pontos.length - 1] ?? [b.x, b.z];
    const alem = (destino[0] - b.x) * ux + (destino[1] - b.z) * uz;
    const anda = Math.max(0, alem) + 2.8;
    const zs = [...this.corredores, this.zFaixaDocas];
    const limita = (x: number, z: number): P => [Math.min(this.xDir, Math.max(this.xEsq, x)), Math.min(Math.max(...zs), Math.max(Math.min(...zs), z))];
    let p = limita(b.x + ux * anda, b.z + uz * anda);
    // sem espaço à frente (fim do corredor): passa para trás de quem vem
    if (Math.hypot(p[0] - b.x, p[1] - b.z) < anda - 0.5) p = limita(a.x - ux * 2.8, a.z - uz * 2.8);
    b.acoes.unshift({ tipo: 'ir', pontos: [p], vel: b.tipo === 'pessoa' ? VEL.pessoa : VEL.manobra });
    a.espera = 0;
  }

  /**
   * Contorna `b` (parado no caminho): abre para o lado contrário ao dele, passa e volta à linha.
   * Só se o destino fica depois dele; se ele está em cima do destino, espera (no máximo 6 s).
   */
  private contornar(a: Agente, pontos: P[], ux: number, uz: number, dist: number, b: Agente): void {
    const rx = b.x - a.x;
    const rz = b.z - a.z;
    const frente = rx * ux + rz * uz;
    const pessoa = a.tipo === 'pessoa';
    const passa = pessoa ? 0.9 : 1.6;
    if (dist < frente + passa + 0.6) return;
    const nx = -uz;
    const nz = ux;
    const ladoDele = rx * nx + rz * nz;
    const lado = ladoDele >= 0 ? -1 : 1;
    // nos corredores não há muito espaço: abre o que der sem encostar nas estruturas
    const w = pessoa ? 0.75 : Math.min(1.25, Math.max(0.7, (this.cfg.layout.corredor * MM) / 2 - 0.4));
    const ponto = (f: number, l: number): P => [a.x + ux * f + nx * l, a.z + uz * f + nz * l];
    pontos.unshift(ponto(Math.max(0.2, frente - passa), lado * w), ponto(frente + passa, lado * w), ponto(frente + passa + 0.6, 0));
    a.desvio = 3;
    a.espera = 0;
  }

  // ---------------------------------------------------------------- tarefas

  private novaTarefa(a: Agente): void {
    if (a.tipo === 'retratil') this.tarefaRetratil(a);
    else if (a.tipo === 'contrabalancada') this.tarefaContra(a);
    else if (a.tipo === 'pessoa') this.tarefaPessoa(a);
    else if (a.tipo === 'caminhao') this.tarefaCaminhao(a);
  }

  private sortear<T>(lista: T[]): T | undefined {
    return lista[Math.floor(this.rnd() * lista.length)];
  }

  private registrarMovimento(): void {
    this.movimentos++;
    this.eventos.push(this.tempo);
    if (this.eventos.length > 2000) this.eventos.splice(0, this.eventos.length - 1000);
  }

  /** Ações para pegar (ou deixar) um palete numa vaga da estrutura, a partir do corredor. */
  private naVaga(a: Agente, v: Vaga, pegar: boolean): Acao[] {
    const giro = v.sentido === 1 ? Math.PI / 2 : -Math.PI / 2;
    const alcance = Math.abs(v.z - v.zCorredor) - GARFO_RETRATIL;
    const avanco = Math.min(1.1, Math.max(0, alcance));
    const anda = Math.max(0, alcance - avanco);
    const zParada = v.zCorredor + v.sentido * anda;
    const yAlto = v.y + (pegar ? 0.08 : 0.22);
    const yFim = v.y + (pegar ? 0.22 : 0.06);
    return [
      { tipo: 'girar', alvo: giro },
      { tipo: 'ir', pontos: [[v.x, zParada]], vel: 0.6 },
      { tipo: 'garfo', alvo: yAlto },
      { tipo: 'avanco', alvo: avanco },
      { tipo: 'garfo', alvo: yFim },
      {
        tipo: 'fazer',
        fn: () => {
          if (pegar) {
            a.carga = v.carga;
            v.carga = null;
          } else {
            v.carga = a.carga;
            a.carga = null;
          }
          v.reservada = false;
          this.versao++;
        },
      },
      { tipo: 'avanco', alvo: 0 },
      { tipo: 'ir', pontos: [[v.x, v.zCorredor]], vel: 0.6, re: true },
      { tipo: 'garfo', alvo: pegar ? 0.3 : 0.15 },
    ];
  }

  /** Ações para pegar ou deixar palete numa baia, chegando pelo lado do corredor (retrátil) ou das docas (contrabalançada). */
  private naBaia(a: Agente, b: Baia, pegar: boolean, peloCorredor: boolean): Acao[] {
    const s = this.s;
    const sentido = peloCorredor ? s : -s;
    const recuo = peloCorredor ? GARFO_RETRATIL : GARFO_CONTRA;
    const zParada = b.z - sentido * recuo;
    const zAntes = peloCorredor ? this.zLado : this.zFaixaDocas;
    return [
      { tipo: 'ir', pontos: [[b.x, zAntes]], vel: peloCorredor ? VEL.retratil : VEL.contra },
      { tipo: 'garfo', alvo: pegar ? 0.06 : 0.2 },
      { tipo: 'ir', pontos: [[b.x, zParada]], vel: 0.9 },
      { tipo: 'garfo', alvo: pegar ? 0.22 : 0.05 },
      {
        tipo: 'fazer',
        fn: () => {
          if (pegar) {
            a.carga = b.carga;
            b.carga = null;
          } else {
            b.carga = a.carga;
            a.carga = null;
          }
          b.reservada = false;
        },
      },
      { tipo: 'ir', pontos: [[b.x, zAntes]], vel: 0.9, re: true },
      { tipo: 'garfo', alvo: pegar ? 0.3 : 0.15 },
    ];
  }

  private tarefaRetratil(a: Agente): void {
    const ocupacao = this.vagas.filter((v) => v.carga).length / Math.max(1, this.vagas.length);
    const doCorredor = (lista: Vaga[]) => {
      const meu = lista.filter((v) => v.indiceCorredor === a.corredor);
      return this.sortear(meu.length ? meu : lista);
    };
    const livres = () => this.vagas.filter((v) => !v.carga && !v.reservada);
    const cheias = () => this.vagas.filter((v) => v.carga && !v.reservada);

    // 1) guardar o que chegou no recebimento
    const origem = this.receb.find((b) => b.carga && !b.reservada);
    const destino = origem ? doCorredor(livres()) : undefined;
    if (origem && destino) {
      origem.reservada = true;
      destino.reservada = true;
      a.estado = 'Guardando palete';
      a.acoes.push(
        { tipo: 'ir', pontos: this.rotaAte(a, origem.x, this.zLado), vel: VEL.retratil },
        ...this.naBaia(a, origem, true, true),
        { tipo: 'ir', pontos: this.rotaCorredores(origem.x, this.zLado, destino.x, destino.zCorredor), vel: VEL.retratil },
        ...this.naVaga(a, destino, false),
        { tipo: 'fazer', fn: () => (this.registrarMovimento(), this.recebidos++) },
      );
      return;
    }
    // 2) separar para a expedição
    const baia = this.exped.find((b) => !b.carga && !b.reservada);
    // separa para expedição só com estoque razoável (abaixo de 35%, prioriza guardar o que chega)
    const tirar = baia && ocupacao > 0.35 ? doCorredor(cheias()) : undefined;
    if (baia && tirar) {
      baia.reservada = true;
      tirar.reservada = true;
      a.estado = 'Separando para expedição';
      a.acoes.push(
        { tipo: 'ir', pontos: this.rotaAte(a, tirar.x, tirar.zCorredor), vel: VEL.retratil },
        ...this.naVaga(a, tirar, true),
        { tipo: 'ir', pontos: this.rotaCorredores(tirar.x, tirar.zCorredor, baia.x, this.zLado), vel: VEL.retratil },
        ...this.naBaia(a, baia, false, true),
        { tipo: 'fazer', fn: () => this.registrarMovimento() },
      );
      return;
    }
    // 3) sem docas: reorganiza o estoque (tira de uma posição e guarda em outra)
    if (!this.docas.length) {
      const de = doCorredor(cheias());
      const para = de ? this.sortear(livres()) : undefined;
      if (de && para) {
        de.reservada = true;
        para.reservada = true;
        a.estado = 'Reorganizando estoque';
        a.acoes.push(
          { tipo: 'ir', pontos: this.rotaAte(a, de.x, de.zCorredor), vel: VEL.retratil },
          ...this.naVaga(a, de, true),
          { tipo: 'ir', pontos: this.rotaCorredores(de.x, de.zCorredor, para.x, para.zCorredor), vel: VEL.retratil },
          ...this.naVaga(a, para, false),
          { tipo: 'fazer', fn: () => this.registrarMovimento() },
        );
        return;
      }
    }
    a.estado = 'Aguardando';
    a.acoes.push({ tipo: 'esperar', t: 2 + this.rnd() * 3 });
  }

  /** Posição (x, z) do k-ésimo palete dentro da carreta encostada na doca (2 por fileira, da porta para dentro). */
  private vagaCarreta(d: Doca, k: number): P {
    const traseira = d.zInterno + d.lado * 0.5;
    return [d.x + (k % 2 === 0 ? -0.6 : 0.6), traseira + d.lado * (0.75 + Math.floor(k / 2) * 1.25)];
  }

  private tarefaContra(a: Agente): void {
    const s = this.s;
    const reservadas = this.reservasCarreta;
    /** Entra na carreta pela doca para pegar ou deixar o palete da posição k. */
    const entrarNaCarreta = (d: Doca, c: Agente, k: number, pegar: boolean): Acao[] => {
      const [px, pz] = this.vagaCarreta(d, k);
      const zParada = pz - d.lado * GARFO_CONTRA;
      const zPorta = d.zInterno - d.lado * 2.5;
      return [
        { tipo: 'ir', pontos: [[a.x, this.zFaixaDocas], [px, this.zFaixaDocas], [px, zPorta]], vel: VEL.contra },
        { tipo: 'garfo', alvo: pegar ? 0.06 : 0.2 },
        { tipo: 'ir', pontos: [[px, zParada]], vel: 0.9 },
        { tipo: 'garfo', alvo: pegar ? 0.2 : 0.05 },
        {
          tipo: 'fazer',
          fn: () => {
            if (!c.paletes) return;
            if (pegar) {
              a.carga = c.paletes[k];
              c.paletes[k] = null;
            } else if (a.carga) {
              c.paletes[k] = a.carga;
              a.carga = null;
              this.expedidos++;
            }
            reservadas.delete(c.id);
          },
        },
        { tipo: 'ir', pontos: [[px, zPorta]], vel: 0.9, re: true },
        { tipo: 'garfo', alvo: 0.3 },
      ];
    };
    const disponivel = (d: Doca, entrada: boolean): Agente | null => {
      const c = d.caminhao;
      if (!c || c.entrada !== entrada || !c.portaAberta || c.saindo || reservadas.has(c.id) || !c.paletes) return null;
      return entrada ? (c.paletes.some((p) => p) ? c : null) : c.paletes.some((p) => !p) ? c : null;
    };

    // descarregar um caminhão de entrada: o palete mais perto da porta primeiro
    const baia = this.receb.find((b) => !b.carga && !b.reservada);
    const cEntrada = baia ? this.docas.map((d) => disponivel(d, true)).find((c) => c) : null;
    if (baia && cEntrada) {
      const d = this.docas[cEntrada.doca!];
      const k = cEntrada.paletes!.findIndex((p) => p);
      reservadas.add(cEntrada.id);
      baia.reservada = true;
      a.estado = 'Descarregando caminhão';
      a.acoes.push(...entrarNaCarreta(d, cEntrada, k, true), { tipo: 'ir', pontos: [[baia.x, this.zFaixaDocas]], vel: VEL.contra }, ...this.naBaia(a, baia, false, false));
      return;
    }
    // carregar um caminhão de saída: do fundo da carreta para a porta
    const pronta = this.exped.find((b) => b.carga && !b.reservada);
    const cSaida = pronta ? this.docas.map((d) => disponivel(d, false)).find((c) => c) : null;
    if (pronta && cSaida) {
      const d = this.docas[cSaida.doca!];
      let k = cSaida.paletes!.length - 1;
      while (k > 0 && cSaida.paletes![k]) k--;
      reservadas.add(cSaida.id);
      pronta.reservada = true;
      a.estado = 'Carregando caminhão';
      a.acoes.push({ tipo: 'ir', pontos: [[a.x, this.zFaixaDocas]], vel: VEL.contra }, ...this.naBaia(a, pronta, true, false), ...entrarNaCarreta(d, cSaida, k, false));
      return;
    }
    a.estado = 'Aguardando caminhão';
    a.acoes.push({ tipo: 'ir', pontos: [[a.x, this.zFaixaDocas]], vel: VEL.contra }, { tipo: 'girar', alvo: -s * (Math.PI / 2) }, { tipo: 'esperar', t: 2 + this.rnd() * 2 });
  }
  private reservasCarreta = new Set<number>();

  private tarefaPessoa(a: Agente): void {
    const g = this.galpao;
    if (a.carrinho !== null && g?.estantes.length) {
      // separador: passa por algumas estantes e leva o carrinho até a bancada
      const s = this.s;
      const est = g.estantes.map((e) => ({ x0: e.x0 * MM, x1: e.x1 * MM, z0: e.z0 * MM, z1: e.z1 * MM }));
      const vaos = [est[0].x0 - 1.0, ...est.map((e, i) => (i + 1 < est.length ? (e.x1 + est[i + 1].x0) / 2 : e.x1 + 1.0))];
      const zTopo = s === 1 ? Math.max(...est.map((e) => e.z1)) + 0.9 : Math.min(...est.map((e) => e.z0)) - 0.9;
      const zMin = Math.min(...est.map((e) => e.z0)) + 0.8;
      const zMax = Math.max(...est.map((e) => e.z1)) - 0.8;
      // a rota de cada parada é calculada quando ela começa, a partir de onde a pessoa estiver
      const ir = (x: number, z: number): Acao => ({
        tipo: 'fazer',
        fn: () => {
          // cada um anda pela sua mão (direita): quem vai e quem volta não se trombam na faixa
          const indo = x > a.x ? 1 : -1;
          const zFaixa = zTopo - s * indo * 0.4;
          const xVao = x + (z > zFaixa ? -0.3 : 0.3) * s;
          a.acoes.splice(1, 0, { tipo: 'ir', pontos: [[a.x, zFaixa], [xVao, zFaixa], [xVao, z]], vel: VEL.pessoa });
        },
      });
      a.estado = 'Separando pedido';
      const paradas = 2 + Math.floor(this.rnd() * 3);
      for (let i = 0; i < paradas; i++) {
        const x = this.sortear(vaos)!;
        const z = zMin + this.rnd() * (zMax - zMin);
        const lado = this.rnd() < 0.5 ? 0 : Math.PI;
        a.acoes.push(ir(x, z), { tipo: 'girar', alvo: lado }, { tipo: 'fazer', fn: () => (a.abaixada = this.rnd() < 0.4) }, { tipo: 'esperar', t: 3 + this.rnd() * 3 }, {
          tipo: 'fazer',
          fn: () => {
            a.abaixada = false;
            a.carrinho = Math.min(4, (a.carrinho ?? 0) + 1);
          },
        });
      }
      const b = this.sortear(g.bancadas);
      if (b) {
        const bx = ((b.x0 + b.x1) / 2) * MM;
        const bz = (s === 1 ? b.z0 * MM - 0.6 : b.z1 * MM + 0.6);
        a.acoes.push(ir(bx, bz), { tipo: 'girar', alvo: s * (Math.PI / 2) }, { tipo: 'esperar', t: 5 + this.rnd() * 3 }, { tipo: 'fazer', fn: () => (a.carrinho = 0) });
      }
      return;
    }
    if (g && this.receb.length) {
      // conferente: anda entre as baias de recebimento e expedição
      const todas = [...this.receb, ...this.exped];
      const b = this.sortear(todas)!;
      const z = this.zFaixaDocas + this.s * 1.2;
      a.estado = 'Conferindo paletes';
      a.acoes.push({ tipo: 'ir', pontos: [[a.x, z], [b.x, z]], vel: VEL.pessoa }, { tipo: 'girar', alvo: -this.s * (Math.PI / 2) }, { tipo: 'esperar', t: 4 + this.rnd() * 4 });
      return;
    }
    // sem galpão: caminha pelos corredores
    const zc = this.sortear(this.corredores) ?? 0;
    const x = this.xEsq + this.rnd() * (this.xDir - this.xEsq);
    a.estado = 'Inspecionando';
    a.acoes.push({ tipo: 'ir', pontos: this.rotaAte(a, x, zc), vel: VEL.pessoa }, { tipo: 'esperar', t: 3 + this.rnd() * 4 });
  }

  // ---------------------------------------------------------------- caminhões

  private chegadaDeCaminhoes(): void {
    if (!this.docas.length || this.tempo < this.proximoCaminhao) return;
    this.proximoCaminhao = this.tempo + 40 + this.rnd() * 80;
    const livres = this.vagas.filter((v) => !v.carga && !v.reservada).length;
    const recebLivres = this.receb.filter((b) => !b.carga).length;
    const expedProntas = this.exped.filter((b) => b.carga).length;
    const capSaida = Math.min(10, Math.max(4, this.exped.length));
    const umaDoca = this.docas.length === 1;
    // com uma doca só, ela atende chegada e coleta
    const dEntrada = this.docas.find((d) => (d.entrada || umaDoca) && !d.caminhao);
    const dSaida = this.docas.find((d) => (!d.entrada || umaDoca) && !d.caminhao);
    // equilíbrio do estoque: mais coletas quando está cheio, mais chegadas quando está vazio
    const ocupacao = 1 - livres / Math.max(1, this.vagas.length);
    const podeSair = !!dSaida && this.exped.length > 0 && expedProntas >= capSaida;
    // a carga do caminhão de entrada cabe no espaço livre (projetos pequenos também recebem)
    const capEntrada = Math.min(10, livres - 2, recebLivres + 4);
    const podeEntrar = !!dEntrada && this.receb.length > 0 && capEntrada >= 4 && recebLivres >= 3 && ocupacao < 0.9;
    const preferirSaida = ocupacao > 0.62 || !podeEntrar;
    if (podeSair && preferirSaida) this.trazerCaminhao(dSaida!, false, capSaida);
    else if (podeEntrar) this.trazerCaminhao(dEntrada!, true, capEntrada);
    else if (podeSair) this.trazerCaminhao(dSaida!, false, capSaida);
  }

  /** Quarto de círculo de raio R começando em (x, z) e indo no sentido (dx, dz), virando para (vx, vz). */
  private curva(x: number, z: number, dx: number, dz: number, vx: number, vz: number, R: number): P[] {
    const pontos: P[] = [];
    for (let i = 1; i <= 12; i++) {
      const t = (i / 12) * (Math.PI / 2);
      pontos.push([x + dx * R * Math.sin(t) + vx * R * (1 - Math.cos(t)), z + dz * R * Math.sin(t) + vz * R * (1 - Math.cos(t))]);
    }
    return pontos;
  }

  private trazerCaminhao(d: Doca, entrada: boolean, capacidade: number): void {
    const l = d.lado;
    const externo = d.zInterno + l * 0.2;
    const R = 11;
    // pista de chegada: passa em frente da doca, dá ré fazendo a curva e encosta
    const zEstrada = externo + l * (R + 9);
    const xFim = d.x - R;
    const xEntrada = this.galpao!.interno.x1 * MM + 60;
    const c = this.novoAgente('caminhao', xEntrada, zEstrada, Math.PI);
    c.y = -ALTURA_CARRETA;
    c.doca = this.docas.indexOf(d);
    c.entrada = entrada;
    c.capacidade = capacidade;
    c.paletes = Array.from({ length: capacidade }, () => {
      if (!entrada) return null;
      const semente = Math.floor(this.rnd() * 1e9);
      return { tipo: tipoDaPosicao(this.cfg.palete.tipoCarga, semente), semente };
    });
    d.caminhao = c;
    c.estado = entrada ? 'Chegando para descarregar' : 'Chegando para carregar';
    c.acoes.push(
      { tipo: 'ir', pontos: [[xFim, zEstrada]], vel: VEL.caminhao },
      // de ré: a traseira vai de (xFim, estrada) até ficar alinhada com a doca
      { tipo: 'ir', pontos: this.curva(xFim, zEstrada, 1, 0, 0, -l, R), vel: VEL.manobra, re: true },
      { tipo: 'ir', pontos: [[d.x, externo + l * 0.3]], vel: VEL.manobra * 0.7, re: true },
      { tipo: 'esperar', t: 3 },
      {
        tipo: 'fazer',
        fn: () => {
          c.portaAberta = true;
          c.estado = entrada ? 'Descarregando' : 'Carregando';
        },
      },
    );
  }

  private tarefaCaminhao(c: Agente): void {
    const d = this.docas[c.doca!];
    const pronto = c.entrada ? c.paletes!.every((p) => !p) : c.paletes!.every((p) => p);
    if (!pronto || this.reservasCarreta.has(c.id)) {
      c.acoes.push({ tipo: 'esperar', t: 1 });
      return;
    }
    // vai embora: fecha a porta, sai reto, vira para a pista de saída (mais afastada) e some
    c.saindo = true;
    c.estado = 'Saindo';
    const l = d.lado;
    const externo = d.zInterno + l * 0.2;
    const R = 10;
    const zReta = externo + l * (COMPRIMENTO_CAMINHAO + 4);
    const virada = this.curva(d.x, zReta, 0, l, -1, 0, R);
    const zv = virada[virada.length - 1][1];
    const xSaida = this.galpao!.interno.x0 * MM - 80;
    c.acoes.push(
      { tipo: 'esperar', t: 2 },
      { tipo: 'fazer', fn: () => (c.portaAberta = false) },
      { tipo: 'esperar', t: 2 },
      { tipo: 'ir', pontos: [[d.x, zReta], ...virada, [xSaida, zv]], vel: VEL.caminhao * 0.7 },
      {
        tipo: 'fazer',
        fn: () => {
          d.caminhao = null;
          this.atendidos++;
          if (c.entrada) this.proximoCaminhao = Math.min(this.proximoCaminhao, this.tempo + 20);
          this.agentes.splice(this.agentes.indexOf(c), 1);
        },
      },
      { tipo: 'esperar', t: 1e9 },
    );

  }
}

/** Menor diferença entre dois ângulos, em (-π, π]. */
function difAngulo(a: number, b: number): number {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d <= -Math.PI) d += Math.PI * 2;
  return d;
}
