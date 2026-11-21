// Ícones de traço (24×24, cor do texto), desenhados aqui, sem biblioteca: substituem os emojis nas telas de
// início e de aprendizado, para um visual mais sóbrio.

const CAMINHOS = {
  /** Projeto rápido */
  raio: '<path d="M13 2.5 4.5 13.5h6.5l-1 8 8.5-11h-6.5z"/>',
  /** Levantamento e checklist */
  prancheta: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2.8h6V4M8.5 10.5l1.6 1.6 3-3M8.5 16h7"/>',
  /** Dimensionar */
  esquadro: '<path d="M4 20V4l16 16z"/><path d="M4 9h2.5M4 13h2.5M4 17h2.5M9 20v-2.5M13 20v-2.5M8 16v-3.5l3.5 3.5z"/>',
  /** Completo (todas as etapas) */
  camadas: '<path d="m12 3 9 4.8-9 4.8-9-4.8z"/><path d="m3 12.2 9 4.8 9-4.8M3 16.4l9 4.8 9-4.8"/>',
  /** Aprender */
  capelo: '<path d="m2.5 9 9.5-4.8L21.5 9 12 13.8z"/><path d="M6.5 11.2v4.6c3 2.3 8 2.3 11 0v-4.6M21.5 9v5.5"/>',
  /** Banco de produtos (livro) */
  livro: '<path d="M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5zM12 6.5v13"/>',
  /** Catálogo de peças (porca) */
  porca: '<path d="m12 2.8 8 4.6v9.2l-8 4.6-8-4.6V7.4z"/><circle cx="12" cy="12" r="3.4"/>',
  /** Manual */
  documento: '<path d="M6 3h8.5L19 7.5V21H6z"/><path d="M14 3v5h5M9 12h7M9 15.5h7M9 19h4"/>',
  /** Reabrir projeto */
  historico: '<path d="M3.5 12a8.5 8.5 0 1 0 2.5-6"/><path d="M3.5 4.5V9H8M12 7.5V12l3 2"/>',
  /** Pasta (projetos salvos) */
  pasta: '<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2.2h8.5A1.5 1.5 0 0 1 21 8.7v9.8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z"/>',
  /** Abrir arquivo */
  abrir: '<path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M4 15v4.5h16V15"/>',
  /** Comparar */
  comparar: '<path d="M12 3v18M5 7h14M8.5 7 5 14h7zM19 7l-3.5 7H22z" transform="translate(-1 0)"/>',
  /** Montagem */
  guindaste: '<path d="M5 21V4h2v17M3 21h8M7 5h13l-3 3M16 5v5M14.5 10h3v2.5h-3z"/>',
  /** Segurança */
  escudo: '<path d="M12 3 4.5 6v5.5c0 4.5 3.2 8 7.5 9.5 4.3-1.5 7.5-5 7.5-9.5V6z"/><path d="m8.8 12 2.2 2.2 4.2-4.4"/>',
  /** Glossário */
  balao: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12.5h5"/>',
  /** Planilha */
  tabela: '<rect x="3.5" y="4.5" width="17" height="15" rx="1.5"/><path d="M3.5 9.5h17M3.5 14.5h17M9.5 9.5v10"/>',
  /** Tour / ajuda */
  bussola: '<circle cx="12" cy="12" r="8.5"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
  /** Ver a operação */
  play: '<circle cx="12" cy="12" r="8.5"/><path d="m10 8.5 5.5 3.5-5.5 3.5z"/>',
  /** Andar pelo galpão */
  pessoa: '<circle cx="12" cy="4.8" r="1.8"/><path d="m9.5 21 2-6.5 2.5 2.5V21M8 12.5l2-4h4l2.5 3.5M11.5 14.5 10.5 8.5"/>',
  /** Empilhadeira */
  empilhadeira: '<path d="M3.5 17V9h5l3 5v3"/><path d="M8.5 9V5.5H5.5V9M14.5 4v13M14.5 17h6"/><circle cx="6" cy="18" r="1.8"/><circle cx="11" cy="18" r="1.8"/>',
  /** Ajustes técnicos */
  engrenagem: '<circle cx="12" cy="12" r="3"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8"/>',
  /** Seta para a direita */
  seta: '<path d="M5 12h14M13 6l6 6-6 6"/>',
} as const;

export type NomeIcone = keyof typeof CAMINHOS;

/** SVG do ícone (texto) */
export const svgIcone = (nome: NomeIcone): string =>
  `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${CAMINHOS[nome]}</svg>`;

/** Elemento com o ícone (para usar dentro de botões e cartões) */
export function icone(nome: NomeIcone, classe = ''): HTMLElement {
  const el = document.createElement('span');
  el.className = `ic-caixa${classe ? ` ${classe}` : ''}`;
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = svgIcone(nome);
  return el;
}
