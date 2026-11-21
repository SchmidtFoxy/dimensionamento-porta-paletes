// Tour guiado: destaca um elemento por vez (recorte escuro em volta) e mostra um balão com a
// explicação, com Voltar / Próximo / Pular. Passos cujo elemento não está visível são pulados.
// Sem bibliotecas; o tour se reposiciona quando a tela muda de tamanho.

export interface PassoTour {
  /** Elemento a destacar (null = balão no centro da tela) */
  alvo: () => Element | null;
  titulo: string;
  texto: string;
  /** Preparação antes de mostrar o passo (ex.: abrir a gaveta no celular) */
  antes?: () => void;
  /** Escurece pouco o resto da tela (para ver o 3D mudando enquanto o painel está em destaque) */
  leve?: boolean;
  /** Botão extra no balão (ex.: ficar com o exemplo) */
  acao?: { rotulo: string; fn: () => void };
}

const visivel = (el: Element | null): el is Element => {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.width > 2 && r.height > 2 && getComputedStyle(el).visibility !== 'hidden';
};

/**
 * Mostra o tour dentro de `raiz` (para herdar as cores do tema); `aoFim` é chamado ao concluir ou pular.
 * Devolve uma função que encerra o tour.
 */
export function iniciarTour(passos: PassoTour[], aoFim: () => void, raiz: HTMLElement = document.body): () => void {
  const fundo = document.createElement('div');
  fundo.className = 'rc-tour';
  const recorte = document.createElement('div');
  recorte.className = 'rc-tour-recorte';
  const balao = document.createElement('div');
  balao.className = 'rc-tour-balao';
  balao.setAttribute('role', 'dialog');
  balao.setAttribute('aria-live', 'polite');
  fundo.append(recorte, balao);
  raiz.append(fundo);

  let i = -1;
  let encerrado = false;

  const encerrar = (): void => {
    if (encerrado) return;
    encerrado = true;
    window.removeEventListener('resize', posicionar);
    window.removeEventListener('keydown', aoTeclar, true);
    fundo.remove();
    aoFim();
  };

  function posicionar(): void {
    const passo = passos[i];
    if (!passo) return;
    fundo.classList.toggle('rc-tour-leve', !!passo.leve);
    const alvo = passo.alvo();
    const margem = 8;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let r = { left: vw / 2, top: vh / 2, width: 0, height: 0 };
    if (visivel(alvo)) {
      const b = alvo.getBoundingClientRect();
      r = { left: b.left - margem, top: b.top - margem, width: b.width + margem * 2, height: b.height + margem * 2 };
    }
    Object.assign(recorte.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, opacity: '1' }); // sem alvo, o recorte tem tamanho zero no centro e só escurece a tela
    // balão embaixo do alvo, ou em cima se não couber; sempre dentro da tela
    const bw = Math.min(340, vw - 24);
    balao.style.width = `${bw}px`;
    const bh = balao.offsetHeight || 160;
    let top = r.top + r.height + 12;
    if (top + bh > vh - 12) top = r.top - bh - 12;
    if (top < 12 || !r.width) top = Math.max(12, (vh - bh) / 2);
    let left = Math.min(vw - bw - 12, Math.max(12, r.left + r.width / 2 - bw / 2));
    // alvo grande (a vista 3D): o balão fica dentro dele, num canto, sem tapar o meio
    if (r.width && r.height > vh * 0.45 && r.width > bw + 40) {
      // em cima à esquerda, abaixo da barra de ferramentas da vista (embaixo ficam os indicadores da simulação)
      const barra = document.querySelector('.rc-ferr3d')?.getBoundingClientRect();
      top = Math.min(vh - bh - 12, Math.max(r.top + 16, (barra && barra.bottom > r.top && barra.bottom < r.top + r.height / 2 ? barra.bottom : r.top) + 12));
      left = Math.max(12, r.left + 16);
    }
    Object.assign(balao.style, { left: `${left}px`, top: `${top}px` });
  }

  const mostrar = (novo: number, sentido: 1 | -1): void => {
    // pula passos sem alvo visível (ex.: botão que só existe no celular)
    let k = novo;
    while (k >= 0 && k < passos.length) {
      passos[k].antes?.();
      const alvo = passos[k].alvo();
      if (alvo === null || visivel(alvo)) break;
      k += sentido;
    }
    if (k < 0) k = 0;
    if (k >= passos.length) return encerrar();
    i = k;
    const p = passos[i];
    const ultimo = i === passos.length - 1;
    balao.replaceChildren();
    const titulo = document.createElement('b');
    titulo.textContent = p.titulo;
    const texto = document.createElement('p');
    texto.textContent = p.texto;
    const rodape = document.createElement('div');
    rodape.className = 'rc-tour-rodape';
    const conta = document.createElement('span');
    conta.textContent = `${i + 1} de ${passos.length}`;
    const botao = (rotulo: string, classe: string, fn: () => void): HTMLButtonElement => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `rc-btn ${classe}`;
      b.textContent = rotulo;
      b.addEventListener('click', fn);
      return b;
    };
    rodape.append(
      conta,
      botao('Pular', 'rc-tour-pular', encerrar),
      ...(p.acao ? [botao(p.acao.rotulo, '', () => { p.acao!.fn(); mostrar(i + 1, 1); })] : []),
      ...(i > 0 ? [botao('Voltar', '', () => mostrar(i - 1, -1))] : []),
      botao(ultimo ? 'Concluir' : 'Próximo', 'primario', () => mostrar(i + 1, 1)),
    );
    balao.append(titulo, texto, rodape);
    // espera o layout (a gaveta pode estar abrindo) antes de posicionar
    requestAnimationFrame(() => {
      posicionar();
      setTimeout(posicionar, 300);
    });
    (rodape.lastElementChild as HTMLElement).focus();
  };

  const aoTeclar = (ev: KeyboardEvent): void => {
    if (ev.key === 'Escape') {
      ev.stopPropagation();
      encerrar();
    } else if (ev.key === 'ArrowRight') mostrar(i + 1, 1);
    else if (ev.key === 'ArrowLeft' && i > 0) mostrar(i - 1, -1);
  };
  window.addEventListener('resize', posicionar);
  window.addEventListener('keydown', aoTeclar, true);
  // clicar no escuro (fora do balão) não fecha: evita perder o tour sem querer
  fundo.addEventListener('click', (ev) => ev.stopPropagation());
  mostrar(0, 1);
  return encerrar;
}
