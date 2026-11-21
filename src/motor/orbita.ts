// Câmera orbital: gira em torno de um alvo, aproxima e arrasta a vista. Mouse e toque.
//  - mouse: botão esquerdo gira, direito (ou Shift/Ctrl + esquerdo) arrasta, roda aproxima;
//  - toque: um dedo gira, dois dedos aproximam (pinça) e arrastam;
//  - o zoom vai em direção ao ponto sob o cursor (ou entre os dedos), como nos programas de CAD;
//  - duplo clique/toque: passa a girar em volta do ponto clicado.
// Tudo com inércia (amortecimento), inclusive o zoom, para a navegação ficar contínua.

import type { Camera } from './motor.ts';
import { type V3, esfericaDe, escalar, somar, subtrair, vetorDe, vetorial, normalizar } from './matematica.ts';

export class Orbita {
  habilitada = true;
  amortecimento = 0.08;
  /** Amortecimento do zoom (um pouco mais rápido que o giro) */
  amortecimentoZoom = 0.2;
  anguloPolarMax = Math.PI;
  distanciaMin = 0.1;
  distanciaMax = 1000;
  giroAuto = false;
  /** Velocidade do giro automático (1 = uma volta a cada 60 s) */
  velocidadeGiroAuto = 1;
  aoIniciar: (() => void) | null = null;
  aoTerminar: (() => void) | null = null;
  /** Ponto da cena sob um ponto da tela (para o zoom ir na direção dele); null = sem ponto */
  pontoSob: ((clientX: number, clientY: number) => V3 | null) | null = null;

  private dTeta = 0;
  private dFi = 0;
  /** Zoom pendente, em logaritmo da escala (negativo aproxima) */
  private zoom = 0;
  private pontoZoom: V3 | null = null;
  private arraste: V3 = [0, 0, 0];
  private ponteiros = new Map<number, { x: number; y: number }>();
  private modo: 'girar' | 'arrastar' | 'toque2' | null = null;
  private ultimaDist = 0;
  private ultimoMeio = { x: 0, y: 0 };
  private fimRoda = 0;
  private ultimoToque = { t: 0, x: 0, y: 0 };
  private readonly camera: Camera;
  private readonly dom: HTMLElement;

  constructor(camera: Camera, dom: HTMLElement) {
    this.camera = camera;
    this.dom = dom;
    dom.style.touchAction = 'none';
    dom.addEventListener('pointerdown', this.aoApertar);
    dom.addEventListener('pointermove', this.aoMover);
    dom.addEventListener('pointerup', this.aoSoltar);
    dom.addEventListener('pointercancel', this.aoSoltar);
    dom.addEventListener('wheel', this.aoRolar, { passive: false });
    dom.addEventListener('dblclick', this.aoDuploClique);
    dom.addEventListener('contextmenu', this.semMenu);
  }

  /** Para o movimento que ainda estava em inércia. */
  parar(): void {
    this.dTeta = 0;
    this.dFi = 0;
    this.zoom = 0;
    this.pontoZoom = null;
    this.arraste = [0, 0, 0];
  }

  /** Leva o alvo (centro do giro) até um ponto, suavemente. */
  focar(ponto: V3): void {
    this.arraste = subtrair([ponto[0], Math.max(0, ponto[1]), ponto[2]], this.camera.alvo);
  }

  /** Gira como se arrastasse dx, dy pixels na tela (usado pelo cubo de vistas). */
  girarArrastando(dx: number, dy: number, alturaTela: number): void {
    const h = alturaTela || this.dom.clientHeight || 1;
    this.dTeta -= (2 * Math.PI * dx) / h;
    this.dFi -= (2 * Math.PI * dy) / h;
  }

  /** Arrasta a vista dx, dy pixels (tamanho do arraste proporcional à distância do alvo). */
  private arrastar(dx: number, dy: number): void {
    const c = this.camera;
    const desloc = subtrair(c.posicao, c.alvo);
    const dist = Math.hypot(...desloc) * Math.tan(((c.fov / 2) * Math.PI) / 180);
    const h = this.dom.clientHeight || 1;
    const frente = normalizar(escalar(desloc, -1));
    const direita = normalizar(vetorial(frente, [0, 1, 0]));
    const cima = vetorial(direita, frente);
    this.arraste = somar(this.arraste, somar(escalar(direita, (-2 * dx * dist) / h), escalar(cima, (2 * dy * dist) / h)));
  }

  /** Acumula um zoom (fator < 1 aproxima) em direção a um ponto da tela. */
  private aproximar(fator: number, clientX: number, clientY: number): void {
    if (!(fator > 0)) return;
    this.zoom += Math.log(fator);
    this.pontoZoom = this.pontoSob?.(clientX, clientY) ?? null;
  }

  private aoApertar = (ev: PointerEvent): void => {
    if (!this.habilitada) return;
    if (this.ponteiros.size === 0) {
      this.dom.setPointerCapture(ev.pointerId);
      this.aoIniciar?.();
    }
    this.ponteiros.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (ev.pointerType === 'touch') {
      if (this.ponteiros.size === 1) {
        this.modo = 'girar';
        // dois toques rápidos no mesmo lugar = duplo toque (os celulares não mandam dblclick com touch-action: none)
        const agora = performance.now();
        if (agora - this.ultimoToque.t < 320 && Math.hypot(ev.clientX - this.ultimoToque.x, ev.clientY - this.ultimoToque.y) < 30) this.duplo(ev.clientX, ev.clientY);
        this.ultimoToque = { t: agora, x: ev.clientX, y: ev.clientY };
      } else if (this.ponteiros.size === 2) {
        this.modo = 'toque2';
        const [a, b] = [...this.ponteiros.values()];
        this.ultimaDist = Math.hypot(a.x - b.x, a.y - b.y);
        this.ultimoMeio = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      }
    } else this.modo = ev.button === 2 || ev.shiftKey || ev.ctrlKey || ev.metaKey ? 'arrastar' : ev.button === 0 ? 'girar' : null;
  };

  private aoMover = (ev: PointerEvent): void => {
    const ant = this.ponteiros.get(ev.pointerId);
    if (!ant || !this.habilitada) return;
    const h = this.dom.clientHeight || 1;
    if (this.modo === 'toque2') {
      this.ponteiros.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      const [a, b] = [...this.ponteiros.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const meio = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      if (this.ultimaDist > 0 && dist > 0) this.aproximar(this.ultimaDist / dist, meio.x, meio.y);
      this.arrastar(meio.x - this.ultimoMeio.x, meio.y - this.ultimoMeio.y);
      this.ultimaDist = dist;
      this.ultimoMeio = meio;
      return;
    }
    const dx = ev.clientX - ant.x;
    const dy = ev.clientY - ant.y;
    this.ponteiros.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (this.modo === 'girar') {
      this.dTeta -= (2 * Math.PI * dx) / h;
      this.dFi -= (2 * Math.PI * dy) / h;
    } else if (this.modo === 'arrastar') this.arrastar(dx, dy);
  };

  private aoSoltar = (ev: PointerEvent): void => {
    if (!this.ponteiros.delete(ev.pointerId)) return;
    if (this.dom.hasPointerCapture(ev.pointerId)) this.dom.releasePointerCapture(ev.pointerId);
    if (this.ponteiros.size === 1 && this.modo === 'toque2') this.modo = 'girar';
    if (this.ponteiros.size === 0) {
      this.modo = null;
      this.aoTerminar?.();
    }
  };

  private aoRolar = (ev: WheelEvent): void => {
    if (!this.habilitada) return;
    ev.preventDefault();
    // trackpads mandam passos pequenos e muitos; mouse manda poucos e grandes (por linha)
    const passo = ev.deltaMode === 1 ? ev.deltaY * 33 : ev.deltaY;
    this.aproximar(Math.pow(0.95, -passo * 0.01), ev.clientX, ev.clientY);
    if (!this.fimRoda) this.aoIniciar?.();
    clearTimeout(this.fimRoda);
    this.fimRoda = window.setTimeout(() => {
      this.fimRoda = 0;
      this.aoTerminar?.();
    }, 200);
  };

  private duplo(clientX: number, clientY: number): void {
    const p = this.pontoSob?.(clientX, clientY);
    if (!p) return;
    this.aoIniciar?.();
    this.focar(p);
  }

  private aoDuploClique = (ev: MouseEvent): void => {
    if (this.habilitada) this.duplo(ev.clientX, ev.clientY);
  };

  private semMenu = (ev: Event): void => ev.preventDefault();

  /** Aplica um quadro de movimento. `dt` em segundos. */
  atualizar(dt: number): void {
    const c = this.camera;
    const esf = esfericaDe(subtrair(c.posicao, c.alvo));
    if (this.giroAuto && this.ponteiros.size === 0) esf.teta -= ((2 * Math.PI) / 60) * this.velocidadeGiroAuto * dt;
    // amortecimento independente da taxa de quadros (calibrado para 60 quadros/s)
    const passo = Math.min(dt, 0.1) * 60;
    const k = 1 - Math.pow(1 - this.amortecimento, passo);
    const kz = 1 - Math.pow(1 - this.amortecimentoZoom, passo);
    esf.teta += this.dTeta * k;
    esf.fi = Math.min(this.anguloPolarMax, Math.max(1e-4, esf.fi + this.dFi * k));

    // zoom: escala a distância e, se houver ponto, puxa o alvo na direção dele na mesma proporção
    // (o ponto sob o cursor fica parado na tela)
    if (Math.abs(this.zoom) > 1e-5) {
      const desejado = Math.exp(this.zoom * kz);
      const semLimite = esf.raio * desejado;
      const raio = Math.min(this.distanciaMax, Math.max(this.distanciaMin, semLimite));
      const limitou = raio !== semLimite;
      const s = raio / esf.raio;
      if (this.pontoZoom && Math.abs(s - 1) > 1e-6) {
        const p = this.pontoZoom;
        c.alvo = somar(p, escalar(subtrair(c.alvo, p), s));
      }
      esf.raio = raio;
      // no limite de distância o resto do zoom pendente é descartado
      this.zoom = limitou ? 0 : this.zoom * (1 - kz);
    } else this.zoom = 0;

    c.alvo = somar(c.alvo, escalar(this.arraste, k));
    // o centro do giro nunca afunda abaixo do piso
    if (c.alvo[1] < 0) c.alvo = [c.alvo[0], 0, c.alvo[2]];
    c.posicao = somar(c.alvo, vetorDe(esf));
    this.dTeta *= 1 - k;
    this.dFi *= 1 - k;
    this.arraste = escalar(this.arraste, 1 - k);
  }

  destruir(): void {
    const d = this.dom;
    d.removeEventListener('pointerdown', this.aoApertar);
    d.removeEventListener('pointermove', this.aoMover);
    d.removeEventListener('pointerup', this.aoSoltar);
    d.removeEventListener('pointercancel', this.aoSoltar);
    d.removeEventListener('wheel', this.aoRolar);
    d.removeEventListener('dblclick', this.aoDuploClique);
    d.removeEventListener('contextmenu', this.semMenu);
    clearTimeout(this.fimRoda);
  }
}
