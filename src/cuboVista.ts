// Cubo de vistas (como nos programas de CAD): gira junto com a câmera; clicar numa face leva a câmera
// para aquela vista e arrastar o cubo gira a vista. Feito com CSS 3D, sem WebGL.

export type FaceCubo = 'frente' | 'tras' | 'direita' | 'esquerda' | 'topo' | 'iso';

const FACES: [FaceCubo, string, string][] = [
  ['frente', 'Frente', 'translateZ(var(--meio))'],
  ['tras', 'Trás', 'rotateY(180deg) translateZ(var(--meio))'],
  ['direita', 'Direita', 'rotateY(90deg) translateZ(var(--meio))'],
  ['esquerda', 'Esquerda', 'rotateY(-90deg) translateZ(var(--meio))'],
  ['topo', 'Topo', 'rotateX(90deg) translateZ(var(--meio))'],
];

/** Quanto o ponteiro precisa andar para virar arraste (e não clique) */
const LIMIAR_ARRASTE = 4;

export interface CuboVista {
  el: HTMLElement;
  /** Gira o cubo conforme a câmera: `teta` = giro em torno do eixo vertical, `fi` = ângulo a partir do topo */
  orientar(teta: number, fi: number): void;
  destruir(): void;
}

/**
 * `aoEscolher`: clique numa face (ou no botão de perspectiva).
 * `aoArrastar`: arraste sobre o cubo, em pixels de tela (a cena gira como se arrastasse o 3D).
 */
export function criarCuboVista(aoEscolher: (face: FaceCubo) => void, aoArrastar: (dx: number, dy: number) => void): CuboVista {
  const el = document.createElement('div');
  el.className = 'rc-cubo';
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', 'Vistas: clique numa face ou arraste para girar');
  const cubo = document.createElement('div');
  cubo.className = 'rc-cubo-corpo';
  const cena = document.createElement('div');
  cena.className = 'rc-cubo-cena';
  cena.title = 'Clique numa face para ver daquele lado, ou arraste para girar';

  // arrastar o cubo gira a vista; se arrastou, o clique que vem em seguida é ignorado
  let arraste: { id: number; x: number; y: number; andou: number } | null = null;
  let ignorarClique = false;
  cena.addEventListener('pointerdown', (ev) => {
    arraste = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, andou: 0 };
    ignorarClique = false;
  });
  cena.addEventListener('pointermove', (ev) => {
    if (!arraste || arraste.id !== ev.pointerId) return;
    const dx = ev.clientX - arraste.x;
    const dy = ev.clientY - arraste.y;
    arraste.andou += Math.hypot(dx, dy);
    arraste.x = ev.clientX;
    arraste.y = ev.clientY;
    if (arraste.andou > LIMIAR_ARRASTE) {
      // só captura o ponteiro quando virou arraste: capturar antes mandaria o clique para o cubo, não para a face
      if (!cena.hasPointerCapture(ev.pointerId)) cena.setPointerCapture(ev.pointerId);
      ignorarClique = true;
      cena.classList.add('arrastando');
      // o cubo é pequeno: cada pixel nele gira mais que um pixel na cena
      aoArrastar(dx * 2, dy * 2);
    }
  });
  const soltar = (ev: PointerEvent) => {
    if (!arraste || arraste.id !== ev.pointerId) return;
    arraste = null;
    cena.classList.remove('arrastando');
    if (cena.hasPointerCapture(ev.pointerId)) cena.releasePointerCapture(ev.pointerId);
  };
  cena.addEventListener('pointerup', soltar);
  cena.addEventListener('pointercancel', soltar);

  for (const [face, nome, transformacao] of FACES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `rc-cubo-face rc-cubo-${face}`;
    b.textContent = nome;
    b.title = `Vista ${nome.toLowerCase()} (ou arraste para girar)`;
    b.style.transform = transformacao;
    b.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (ignorarClique) {
        ignorarClique = false;
        return;
      }
      aoEscolher(face);
    });
    cubo.append(b);
  }
  cena.append(cubo);
  const iso = document.createElement('button');
  iso.type = 'button';
  iso.className = 'rc-cubo-iso';
  iso.title = 'Vista em perspectiva (3/4)';
  iso.setAttribute('aria-label', 'Vista em perspectiva');
  iso.textContent = '⌂';
  iso.addEventListener('click', () => aoEscolher('iso'));
  el.append(iso, cena);

  let ultimo = '';
  return {
    el,
    orientar(teta, fi) {
      // o cubo nunca fica totalmente de cima nem totalmente de lado: assim sempre dá para ver e
      // clicar no topo e em pelo menos uma lateral
      const elevacao = Math.min(1.15, Math.max(0.3, Math.PI / 2 - fi));
      const t = `rotateX(${(-elevacao).toFixed(4)}rad) rotateY(${(-teta).toFixed(4)}rad)`;
      if (t !== ultimo) {
        cubo.style.transform = t;
        ultimo = t;
      }
    },
    destruir() {
      el.remove();
    },
  };
}
