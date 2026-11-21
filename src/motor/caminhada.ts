// Modo "andar": câmera em primeira pessoa, na altura dos olhos, que colide com obstáculos.
//  - computador: W A S D ou setas andam, arrastar com o mouse olha em volta, Shift corre, Esc sai;
//  - celular: analógico da esquerda anda, o da direita (ou arrastar na tela) olha em volta.
// Modo "dirigir" (veiculo = true): uma empilhadeira retrátil vista de trás (terceira pessoa).
//  - computador: W/S acelera e dá ré, A/D vira, R/F sobem e descem o garfo, arrastar gira a câmera;
//  - celular: analógico da esquerda dirige; o da direita sobe/desce o garfo (vertical) e gira a câmera.

import type { Camera } from './motor.ts';

/** Retângulo no piso, em metros (X e Z). */
export interface Obstaculo2D {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

const TECLAS_FRENTE = ['KeyW', 'ArrowUp'];
const TECLAS_TRAS = ['KeyS', 'ArrowDown'];
const TECLAS_ESQ = ['KeyA', 'ArrowLeft'];
const TECLAS_DIR = ['KeyD', 'ArrowRight'];

export class Caminhada {
  ativa = false;
  x = 0;
  z = 0;
  /** Para onde está virado: 0 = olhando para -Z; positivo gira para a esquerda */
  giro = 0;
  inclinacao = 0;
  alturaOlhos = 1.65;
  raio = 0.4;
  velocidade = 1.8;
  velocidadeCorrida = 4.5;
  obstaculos: Obstaculo2D[] = [];
  /** Área por onde se pode andar (paredes do galpão, ou uma margem em volta da estrutura) */
  limites: Obstaculo2D | null = null;
  /** Dirigindo uma empilhadeira (câmera atrás dela) em vez de andar a pé */
  veiculo = false;
  /** Altura do garfo (m) e o máximo que ele sobe */
  garfo = 0.15;
  garfoMax = 6;
  /** Giro da câmera em volta da empilhadeira (rad, 0 = atrás dela) */
  camGiro = 0;
  /** Velocidade atual da empilhadeira (m/s): acelera e freia aos poucos */
  private vel = 0;
  /** Dirigindo: E (ou o botão na tela) pega ou deixa o palete à frente do garfo */
  aoAcao: (() => void) | null = null;
  /** Chamado quando o usuário aperta Esc */
  aoSair: (() => void) | null = null;

  private teclas = new Set<string>();
  private joy = { x: 0, y: 0 };
  /** Analógico da direita: gira a vista (velocidade proporcional ao quanto o pino foi empurrado) */
  private joyOlhar = { x: 0, y: 0 };
  private olhando: { id: number; x: number; y: number } | null = null;
  private elJoys: HTMLElement[] = [];
  private elDica: HTMLElement | null = null;
  private readonly camera: Camera;
  private readonly dom: HTMLElement;
  private readonly sobre: HTMLElement;

  /** `dom`: onde se arrasta para olhar (o canvas). `sobre`: onde ficam o joystick e a dica. */
  constructor(camera: Camera, dom: HTMLElement, sobre: HTMLElement) {
    this.camera = camera;
    this.dom = dom;
    this.sobre = sobre;
  }

  ativar(x: number, z: number, giro: number): void {
    if (this.ativa) this.desativar();
    this.ativa = true;
    this.x = x;
    this.z = z;
    this.giro = giro;
    this.inclinacao = this.veiculo ? -0.32 : -0.05;
    this.camGiro = 0;
    this.vel = 0;
    this.garfo = 0.15;
    this.teclas.clear();
    window.addEventListener('keydown', this.aoTecla);
    window.addEventListener('keyup', this.aoSoltarTecla);
    window.addEventListener('blur', this.aoPerderFoco);
    this.dom.addEventListener('pointerdown', this.aoApertar);
    this.dom.addEventListener('pointermove', this.aoMover);
    this.dom.addEventListener('pointerup', this.aoSoltar);
    this.dom.addEventListener('pointercancel', this.aoSoltar);
    this.criarControles();
    this.aplicarCamera();
  }

  desativar(): void {
    if (!this.ativa) return;
    this.ativa = false;
    window.removeEventListener('keydown', this.aoTecla);
    window.removeEventListener('keyup', this.aoSoltarTecla);
    window.removeEventListener('blur', this.aoPerderFoco);
    this.dom.removeEventListener('pointerdown', this.aoApertar);
    this.dom.removeEventListener('pointermove', this.aoMover);
    this.dom.removeEventListener('pointerup', this.aoSoltar);
    this.dom.removeEventListener('pointercancel', this.aoSoltar);
    this.elJoys.forEach((j) => j.remove());
    this.elDica?.remove();
    this.elJoys = [];
    this.elDica = null;
    this.joy = { x: 0, y: 0 };
    this.joyOlhar = { x: 0, y: 0 };
    this.olhando = null;
  }

  private criarControles(): void {
    const toque = window.matchMedia('(pointer: coarse)').matches;
    const dica = document.createElement('div');
    dica.className = 'rc-caminhada-dica';
    dica.textContent = this.veiculo
      ? toque
        ? 'Esquerda: dirigir · direita: garfo (↕) e câmera (↔)'
        : 'W/S acelera e ré · A/D vira · R/F garfo · E pega/deixa palete · arraste gira a câmera · Esc sai'
      : toque
        ? 'Esquerda: andar · direita: olhar em volta'
        : 'W A S D ou setas para andar · arraste para olhar · Shift corre · Esc sai';
    this.sobre.append(dica);
    this.elDica = dica;
    if (!toque) return;
    if (this.veiculo) {
      // botão de pegar/deixar o palete, acima do analógico da direita
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'rc-btn rc-btn-garfo';
      b.textContent = '⇅ Pegar / deixar';
      b.addEventListener('pointerdown', (ev) => ev.stopPropagation());
      b.addEventListener('click', () => this.aoAcao?.());
      this.sobre.append(b);
      this.elJoys.push(b);
    }
    // dois analógicos, como nos jogos de celular: o da esquerda anda, o da direita olha
    this.elJoys = [...this.elJoys, this.criarJoystick('rc-joystick', (v) => (this.joy = v)), this.criarJoystick('rc-joystick olhar', (v) => (this.joyOlhar = v))];
  }

  /** Analógico na tela: avisa a posição do pino (-1..1 em x e y) enquanto o dedo está nele. */
  private criarJoystick(classe: string, aoMover: (v: { x: number; y: number }) => void): HTMLElement {
    const base = document.createElement('div');
    base.className = classe;
    const pino = document.createElement('div');
    base.append(pino);
    this.sobre.append(base);
    let id: number | null = null;
    const mover = (ev: PointerEvent): void => {
      const r = base.getBoundingClientRect();
      const raio = r.width / 2;
      let dx = (ev.clientX - (r.left + raio)) / raio;
      let dy = (ev.clientY - (r.top + raio)) / raio;
      const n = Math.hypot(dx, dy);
      if (n > 1) {
        dx /= n;
        dy /= n;
      }
      aoMover({ x: dx, y: dy });
      pino.style.transform = `translate(${dx * raio * 0.6}px, ${dy * raio * 0.6}px)`;
    };
    base.addEventListener('pointerdown', (ev) => {
      id = ev.pointerId;
      try {
        base.setPointerCapture(ev.pointerId);
      } catch {
        // ponteiro já solto (alguns navegadores): segue sem captura
      }
      mover(ev);
      ev.stopPropagation();
    });
    base.addEventListener('pointermove', (ev) => {
      if (ev.pointerId === id) mover(ev);
    });
    const soltar = (ev: PointerEvent): void => {
      if (ev.pointerId !== id) return;
      id = null;
      aoMover({ x: 0, y: 0 });
      pino.style.transform = '';
    };
    base.addEventListener('pointerup', soltar);
    base.addEventListener('pointercancel', soltar);
    return base;
  }

  private aoTecla = (ev: KeyboardEvent): void => {
    const alvo = ev.target as HTMLElement | null;
    if (alvo && /^(INPUT|TEXTAREA|SELECT)$/.test(alvo.tagName)) return;
    if (ev.code === 'Escape') {
      this.aoSair?.();
      return;
    }
    if (ev.code === 'KeyE' && this.veiculo && !ev.repeat) {
      this.aoAcao?.();
      return;
    }
    if ([...TECLAS_FRENTE, ...TECLAS_TRAS, ...TECLAS_ESQ, ...TECLAS_DIR, 'PageUp', 'PageDown'].includes(ev.code)) ev.preventDefault();
    this.teclas.add(ev.code);
  };
  private aoSoltarTecla = (ev: KeyboardEvent): void => {
    this.teclas.delete(ev.code);
  };
  private aoPerderFoco = (): void => this.teclas.clear();

  private aoApertar = (ev: PointerEvent): void => {
    if (this.olhando) return;
    this.olhando = { id: ev.pointerId, x: ev.clientX, y: ev.clientY };
    this.dom.setPointerCapture(ev.pointerId);
  };
  private aoMover = (ev: PointerEvent): void => {
    const o = this.olhando;
    if (!o || o.id !== ev.pointerId) return;
    const sens = ev.pointerType === 'touch' ? 0.006 : 0.0045;
    if (this.veiculo) this.camGiro += (ev.clientX - o.x) * sens;
    else this.giro += (ev.clientX - o.x) * sens;
    this.inclinacao = Math.max(-1.2, Math.min(1.2, this.inclinacao - (ev.clientY - o.y) * sens));
    o.x = ev.clientX;
    o.y = ev.clientY;
  };
  private aoSoltar = (ev: PointerEvent): void => {
    if (this.olhando?.id === ev.pointerId) this.olhando = null;
  };

  private bloqueado(x: number, z: number): boolean {
    const r = this.raio;
    const l = this.limites;
    if (l && (x < l.x0 + r || x > l.x1 - r || z < l.z0 + r || z > l.z1 - r)) return true;
    return this.obstaculos.some((o) => x > o.x0 - r && x < o.x1 + r && z > o.z0 - r && z < o.z1 + r);
  }

  private aplicarCamera(): void {
    if (this.veiculo) {
      // atrás e acima da empilhadeira, olhando um pouco à frente dela; a inclinação sobe ou desce a câmera
      const g = this.giro + this.camGiro;
      const fx = -Math.sin(g);
      const fz = -Math.cos(g);
      const dist = 5.2;
      const alt = Math.max(0.9, Math.min(9, 2.4 - Math.sin(this.inclinacao) * 6));
      const foco = 1 + this.garfo * 0.35;
      this.camera.posicao = [this.x - fx * dist, alt, this.z - fz * dist];
      this.camera.alvo = [this.x + fx * 2.2, foco, this.z + fz * 2.2];
      return;
    }
    const cp = Math.cos(this.inclinacao);
    const dir: [number, number, number] = [-Math.sin(this.giro) * cp, Math.sin(this.inclinacao), -Math.cos(this.giro) * cp];
    this.camera.posicao = [this.x, this.alturaOlhos, this.z];
    this.camera.alvo = [this.x + dir[0], this.alturaOlhos + dir[1], this.z + dir[2]];
  }

  /** Um quadro dirigindo a empilhadeira: aceleração suave, giro proporcional, garfo e câmera. */
  private dirigir(dt: number): void {
    const k = Math.min(dt, 0.1);
    const tem = (lista: string[]) => lista.some((t) => this.teclas.has(t));
    const acel = Math.max(-1, Math.min(1, (tem(TECLAS_FRENTE) ? 1 : 0) - (tem(TECLAS_TRAS) ? 1 : 0) - this.joy.y));
    const virar = Math.max(-1, Math.min(1, (tem(TECLAS_ESQ) ? 1 : 0) - (tem(TECLAS_DIR) ? 1 : 0) - this.joy.x));
    // velocidade: até 2,8 m/s à frente e 1,4 m/s de ré, chegando lá em ~1 s
    const alvo = acel >= 0 ? acel * 2.8 : acel * 1.4;
    const dv = alvo - this.vel;
    this.vel += Math.sign(dv) * Math.min(Math.abs(dv), (Math.abs(alvo) > Math.abs(this.vel) ? 2.8 : 4.5) * k);
    // a retrátil gira quase no lugar; de ré o volante inverte, como num carro
    this.giro += virar * (this.vel < -0.05 ? -1 : 1) * 1.25 * k;
    // garfo: R/F ou analógico da direita (vertical)
    const g = (this.teclas.has('KeyR') || this.teclas.has('PageUp') ? 1 : 0) - (this.teclas.has('KeyF') || this.teclas.has('PageDown') ? 1 : 0) - this.joyOlhar.y;
    if (Math.abs(g) > 0.15) this.garfo = Math.max(0.05, Math.min(this.garfoMax, this.garfo + g * 0.6 * k));
    // câmera: analógico da direita (horizontal) gira em volta; solta, volta devagar para trás da máquina
    if (Math.abs(this.joyOlhar.x) > 0.15) this.camGiro -= this.joyOlhar.x * Math.abs(this.joyOlhar.x) * 2 * k;
    else if (!this.olhando && Math.abs(this.vel) > 0.3) this.camGiro -= this.camGiro * Math.min(1, 1.5 * k);
    if (Math.abs(this.vel) < 1e-3) return;
    const passo = this.vel * k;
    const dx = -Math.sin(this.giro) * passo;
    const dz = -Math.cos(this.giro) * passo;
    const antes = { x: this.x, z: this.z };
    if (!this.bloqueado(this.x + dx, this.z)) this.x += dx;
    if (!this.bloqueado(this.x, this.z + dz)) this.z += dz;
    // bateu: perde a velocidade (não fica "empurrando" a estrutura)
    if (Math.hypot(this.x - antes.x, this.z - antes.z) < Math.abs(passo) * 0.5) this.vel *= 0.3;
  }

  /** Ângulo da frente da empilhadeira no padrão dos modelos 3D (frente em +X, girando em torno de Y). */
  get rumoModelo(): number {
    return Math.atan2(-Math.cos(this.giro), -Math.sin(this.giro));
  }

  /** Um quadro de movimento; `dt` em segundos. */
  atualizar(dt: number): void {
    if (!this.ativa) return;
    if (this.veiculo) {
      this.dirigir(dt);
      this.aplicarCamera();
      return;
    }
    // olhar pelo analógico da direita: curva suave (precisão perto do centro, rápido na borda)
    const ox = this.joyOlhar.x;
    const oy = this.joyOlhar.y;
    if (ox || oy) {
      const k = Math.min(dt, 0.1);
      // giro positivo vira para a esquerda: pino para a esquerda (x < 0) tem que aumentar o giro
      this.giro -= ox * Math.abs(ox) * 2.4 * k;
      this.inclinacao = Math.max(-1.2, Math.min(1.2, this.inclinacao - oy * Math.abs(oy) * 1.5 * k));
    }
    const tem = (lista: string[]) => lista.some((k) => this.teclas.has(k));
    let frente = (tem(TECLAS_FRENTE) ? 1 : 0) - (tem(TECLAS_TRAS) ? 1 : 0) - this.joy.y;
    let lado = (tem(TECLAS_DIR) ? 1 : 0) - (tem(TECLAS_ESQ) ? 1 : 0) + this.joy.x;
    const n = Math.hypot(frente, lado);
    if (n > 1) {
      frente /= n;
      lado /= n;
    }
    if (n > 0.01) {
      const correr = this.teclas.has('ShiftLeft') || this.teclas.has('ShiftRight') || Math.hypot(this.joy.x, this.joy.y) > 0.95;
      const v = (correr ? this.velocidadeCorrida : this.velocidade) * Math.min(dt, 0.1);
      const s = Math.sin(this.giro);
      const c = Math.cos(this.giro);
      const dx = (-s * frente + c * lado) * v;
      const dz = (-c * frente - s * lado) * v;
      // tenta cada eixo separado: assim dá para deslizar encostado numa parede
      if (!this.bloqueado(this.x + dx, this.z)) this.x += dx;
      if (!this.bloqueado(this.x, this.z + dz)) this.z += dz;
    }
    this.aplicarCamera();
  }
}
