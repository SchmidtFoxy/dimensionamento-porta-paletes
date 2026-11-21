// Gaveta do painel no celular: o 3D ocupa a tela e o painel das etapas fica numa gaveta presa embaixo,
// com três alturas — baixa (só as etapas e Voltar/Avançar), meia e alta. Arrastar a alça move a gaveta
// e, ao soltar, ela encaixa na altura mais próxima (ou na seguinte, se o gesto foi rápido). Tocar na
// alça alterna entre baixa e meia. Fora do celular não faz nada (o painel fica ao lado da vista).

export type AlturaGaveta = 'baixa' | 'meia' | 'alta';

export interface Gaveta {
  readonly estado: AlturaGaveta;
  definir(estado: AlturaGaveta): void;
  /** Recalcula a altura (mudou o tamanho da tela) */
  ajustar(): void;
  destruir(): void;
}

const BAIXA = 172;
const CELULAR = '(max-width: 860px)';

export function criarGaveta(raiz: HTMLElement, alca: HTMLElement, aoMudar?: (estado: AlturaGaveta) => void): Gaveta {
  let estado: AlturaGaveta = 'meia';
  const consulta = window.matchMedia(CELULAR);
  const alturaDe = (e: AlturaGaveta): number => {
    const total = raiz.clientHeight || window.innerHeight;
    return e === 'baixa' ? BAIXA : e === 'meia' ? Math.round(total * 0.5) : Math.max(BAIXA, total - 64);
  };
  const aplicar = (px: number | null, animar: boolean): void => {
    if (!consulta.matches) {
      raiz.style.removeProperty('--gaveta-h');
      raiz.classList.remove('gaveta-baixa', 'gaveta-arrastando');
      return;
    }
    raiz.classList.toggle('gaveta-arrastando', !animar);
    raiz.style.setProperty('--gaveta-h', `${px ?? alturaDe(estado)}px`);
    raiz.classList.toggle('gaveta-baixa', px === null && estado === 'baixa');
  };
  const definir = (e: AlturaGaveta): void => {
    estado = e;
    aplicar(null, true);
    alca.setAttribute('aria-expanded', String(e !== 'baixa'));
    aoMudar?.(e);
  };

  // arraste da alça
  let toque: { id: number; y0: number; h0: number; t0: number; ultimoY: number; ultimoT: number; vel: number; andou: boolean } | null = null;
  const aoApertar = (ev: PointerEvent): void => {
    if (!consulta.matches) return;
    toque = { id: ev.pointerId, y0: ev.clientY, h0: alturaDe(estado), t0: performance.now(), ultimoY: ev.clientY, ultimoT: performance.now(), vel: 0, andou: false };
    alca.setPointerCapture(ev.pointerId);
    raiz.classList.remove('gaveta-baixa'); // mostra o conteúdo enquanto arrasta
  };
  const aoMover = (ev: PointerEvent): void => {
    if (!toque || toque.id !== ev.pointerId) return;
    const agora = performance.now();
    const dy = ev.clientY - toque.y0;
    if (Math.abs(dy) > 6) toque.andou = true;
    toque.vel = (ev.clientY - toque.ultimoY) / Math.max(1, agora - toque.ultimoT); // px/ms, positivo = descendo
    toque.ultimoY = ev.clientY;
    toque.ultimoT = agora;
    const h = Math.min(alturaDe('alta'), Math.max(BAIXA - 40, toque.h0 - dy));
    aplicar(h, false);
  };
  const aoSoltar = (ev: PointerEvent): void => {
    if (!toque || toque.id !== ev.pointerId) return;
    const t = toque;
    toque = null;
    if (alca.hasPointerCapture(ev.pointerId)) alca.releasePointerCapture(ev.pointerId);
    if (!t.andou) {
      definir(estado === 'baixa' ? 'meia' : 'baixa');
      return;
    }
    const atual = t.h0 - (ev.clientY - t.y0);
    const ordem: AlturaGaveta[] = ['baixa', 'meia', 'alta'];
    let alvo = ordem.reduce((a, b) => (Math.abs(alturaDe(b) - atual) < Math.abs(alturaDe(a) - atual) ? b : a));
    // gesto rápido: vai para a próxima altura no sentido do movimento
    if (Math.abs(t.vel) > 0.6) {
      const i = ordem.indexOf(estado);
      alvo = ordem[Math.max(0, Math.min(2, i + (t.vel < 0 ? 1 : -1)))];
    }
    definir(alvo);
  };
  alca.addEventListener('pointerdown', aoApertar);
  alca.addEventListener('pointermove', aoMover);
  alca.addEventListener('pointerup', aoSoltar);
  alca.addEventListener('pointercancel', aoSoltar);
  const aoRedimensionar = () => aplicar(null, true);
  window.addEventListener('resize', aoRedimensionar);
  consulta.addEventListener('change', aoRedimensionar);
  definir(estado);

  return {
    get estado() {
      return estado;
    },
    definir,
    ajustar: aoRedimensionar,
    destruir() {
      window.removeEventListener('resize', aoRedimensionar);
      consulta.removeEventListener('change', aoRedimensionar);
    },
  };
}
