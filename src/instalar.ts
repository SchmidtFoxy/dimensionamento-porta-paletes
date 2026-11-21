// Instalação como aplicativo (PWA), usada só pela página autônoma.
// - Chrome/Edge/Android: o navegador avisa que o site é instalável (beforeinstallprompt) e
//   mostramos uma faixa com o botão "Instalar".
// - Safari no iPhone/iPad: não existe pedido automático; a faixa explica o "Adicionar à Tela de Início".
// A faixa não aparece se o aplicativo já está instalado, nem por 14 dias depois de "Agora não".

const CHAVE = 'rack-configurador:instalar-adiado';
const ADIAR_DIAS = 14;

interface EventoInstalacao extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const instalado = (): boolean => window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;

function adiado(): boolean {
  try {
    return Date.now() - Number(localStorage.getItem(CHAVE) ?? 0) < ADIAR_DIAS * 86400000;
  } catch {
    return false;
  }
}

function faixa(texto: string, rotuloAcao: string | null, acao: () => void): void {
  document.querySelector('.rc-instalar')?.remove();
  const el = document.createElement('div');
  el.className = 'rc-instalar';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Instalar o aplicativo');
  el.style.cssText =
    'position:fixed;left:12px;right:12px;bottom:12px;z-index:1000;max-width:520px;margin:0 auto;display:flex;align-items:center;gap:10px;flex-wrap:wrap;' +
    'padding:12px 14px;border-radius:14px;background:rgba(20,23,29,.96);color:#e8ecf2;border:1px solid #f26a1b;box-shadow:0 10px 30px rgba(0,0,0,.5);' +
    'font:14px/1.4 "Segoe UI",system-ui,sans-serif';
  const msg = document.createElement('span');
  msg.textContent = texto;
  msg.style.cssText = 'flex:1;min-width:200px';
  const botao = (rotulo: string, primario: boolean, aoClicar: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = rotulo;
    b.style.cssText = `font:inherit;padding:7px 14px;border-radius:8px;cursor:pointer;border:1px solid ${primario ? '#f26a1b' : '#4b5565'};background:${primario ? '#f26a1b' : 'transparent'};color:${primario ? '#1a0d04' : '#e8ecf2'};font-weight:${primario ? 600 : 400}`;
    b.addEventListener('click', aoClicar);
    return b;
  };
  el.append(msg);
  if (rotuloAcao)
    el.append(
      botao(rotuloAcao, true, () => {
        el.remove();
        acao();
      }),
    );
  el.append(
    botao(rotuloAcao ? 'Agora não' : 'Entendi', false, () => {
      el.remove();
      try {
        localStorage.setItem(CHAVE, String(Date.now()));
      } catch {
        /* sem armazenamento: a faixa volta na próxima visita */
      }
    }),
  );
  document.body.append(el);
}

export function prepararInstalacao(): void {
  if (!location.protocol.startsWith('http')) return; // aberto direto do disco: não há o que instalar
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
  if (instalado() || adiado()) return;

  window.addEventListener('beforeinstallprompt', (ev) => {
    ev.preventDefault();
    const pedido = ev as EventoInstalacao;
    faixa('Instale o configurador neste aparelho para abrir direto da tela inicial, em tela cheia.', 'Instalar', () => void pedido.prompt());
  });
  window.addEventListener('appinstalled', () => document.querySelector('.rc-instalar')?.remove());

  // iPhone/iPad (o iPad recente se identifica como Mac com tela de toque)
  const ua = navigator.userAgent;
  const ios = /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  if (ios) {
    const safari = !/crios|fxios|edgios/i.test(ua);
    setTimeout(
      () =>
        faixa(
          safari
            ? 'Para instalar no iPhone: toque em Compartilhar (o quadrado com a seta para cima) e depois em "Adicionar à Tela de Início".'
            : 'Para instalar no iPhone, abra esta página no Safari, toque em Compartilhar e em "Adicionar à Tela de Início".',
          null,
          () => {},
        ),
      2500,
    );
  }
}
