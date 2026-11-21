// Animação de abertura da página autônoma: o ícone do aplicativo se monta (colunas sobem,
// longarinas entram, caixas caem no lugar) e a tela se abre para o configurador.
// O desenho repete o do ícone (ferramentas/gerar-icones.mjs). Dura cerca de 2 segundos e é
// pulada para quem pediu menos movimento no sistema (prefers-reduced-motion).

const CAIXA = (x: number, y: number, atraso: number) => `
  <g class="ab-caixa" style="animation-delay:${atraso}s">
    <rect x="${x}" y="${y}" width="84" height="62" rx="9" fill="url(#ab-caixa)"/>
    <rect x="${x + 36}" y="${y}" width="12" height="62" fill="#a37741" opacity=".55"/>
    <rect x="${x}" y="${y}" width="84" height="16" rx="9" fill="#fff" opacity=".18"/>
  </g>`;

const SVG = `
<svg viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <linearGradient id="ab-fundo" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#24365f"/><stop offset="1" stop-color="#0b101c"/></linearGradient>
    <linearGradient id="ab-coluna" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6aa5ff"/><stop offset="1" stop-color="#2456c8"/></linearGradient>
    <linearGradient id="ab-long" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffa257"/><stop offset="1" stop-color="#ee5f12"/></linearGradient>
    <linearGradient id="ab-caixa" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3d9ad"/><stop offset="1" stop-color="#c9a36d"/></linearGradient>
    <radialGradient id="ab-brilho" cx="50%" cy="110%" r="65%"><stop offset="0" stop-color="#f26a1b" stop-opacity=".55"/><stop offset="1" stop-color="#f26a1b" stop-opacity="0"/></radialGradient>
  </defs>
  <rect class="ab-placa" width="512" height="512" rx="112" fill="url(#ab-fundo)"/>
  <rect class="ab-placa" width="512" height="512" rx="112" fill="url(#ab-brilho)"/>
  <rect class="ab-piso" x="86" y="398" width="340" height="12" rx="6" fill="#93a0b3"/>
  ${[108, 243, 378].map((x, i) => `<rect class="ab-coluna" style="animation-delay:${0.25 + i * 0.12}s" x="${x}" y="108" width="26" height="292" rx="8" fill="url(#ab-coluna)"/>`).join('')}
  ${[312, 222].map((y, i) => `<rect class="ab-long" style="animation-delay:${0.75 + i * 0.14}s" x="112" y="${y}" width="288" height="20" rx="7" fill="url(#ab-long)"/>`).join('')}
  ${[336, 246, 156].map((y, i) => CAIXA(152, y, 1.05 + i * 0.16) + CAIXA(276, y, 1.13 + i * 0.16)).join('')}
</svg>`;

const CSS = `
.rc-abertura { position: fixed; inset: 0; z-index: 2000; display: grid; place-items: center; align-content: center; gap: 22px;
  background: radial-gradient(80% 60% at 50% 45%, #1a2540, #0b0f18 70%); color: #e8ecf2; font: 600 17px/1.3 "Segoe UI", system-ui, sans-serif;
  animation: ab-sair .45s ease-in 2.1s forwards; }
.rc-abertura svg { width: min(46vmin, 260px); height: auto; filter: drop-shadow(0 18px 40px rgba(0,0,0,.55)); animation: ab-pulso .5s ease-out 1.65s; }
.rc-abertura span { letter-spacing: .02em; opacity: 0; animation: ab-aparecer .5s ease-out 1.35s forwards; }
.rc-abertura .ab-placa { transform-box: fill-box; transform-origin: center; animation: ab-placa .45s cubic-bezier(.2,1.3,.4,1) both; }
.rc-abertura .ab-piso { transform-box: fill-box; transform-origin: center; animation: ab-largura .4s ease-out .15s both; }
.rc-abertura .ab-coluna { transform-box: fill-box; transform-origin: bottom; animation: ab-subir .5s cubic-bezier(.2,1.2,.4,1) both; }
.rc-abertura .ab-long { transform-box: fill-box; transform-origin: left; animation: ab-largura .4s cubic-bezier(.2,1,.4,1) both; }
.rc-abertura .ab-caixa { transform-box: fill-box; transform-origin: center; animation: ab-cair .45s cubic-bezier(.3,1.5,.5,1) both; }
@keyframes ab-placa { from { transform: scale(.6); opacity: 0; } }
@keyframes ab-subir { from { transform: scaleY(0); } }
@keyframes ab-largura { from { transform: scaleX(0); } }
@keyframes ab-cair { from { transform: translateY(-46px) scale(.8); opacity: 0; } }
@keyframes ab-aparecer { to { opacity: 1; } }
@keyframes ab-pulso { 50% { transform: scale(1.06); } }
@keyframes ab-sair { to { opacity: 0; transform: scale(1.08); visibility: hidden; } }
`;

/** Mostra a abertura por cima da página e a remove sozinha ao terminar. */
export function mostrarAbertura(): void {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const estilo = document.createElement('style');
  estilo.textContent = CSS;
  const tela = document.createElement('div');
  tela.className = 'rc-abertura';
  tela.setAttribute('aria-hidden', 'true');
  tela.innerHTML = `${SVG}<span>Dimensionamento de Porta-Paletes</span>`;
  document.head.append(estilo);
  document.body.append(tela);
  const remover = () => {
    tela.remove();
    estilo.remove();
  };
  tela.addEventListener('animationend', (ev) => {
    if (ev.animationName === 'ab-sair') remover();
  });
  setTimeout(remover, 3500); // garantia, caso as animações não rodem
  tela.addEventListener('pointerdown', remover); // toque para pular
}
