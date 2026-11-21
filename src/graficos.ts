// Minigráficos de linha em SVG (sem bibliotecas), para o painel da operação na simulação.

const n = (v: number) => (Math.round(v * 10) / 10).toString();

/**
 * Linha com área embaixo, de 0 até `max` (ou o maior valor), num quadro de `largura` × `altura`.
 * Devolve o texto do SVG; com menos de 2 pontos, um quadro vazio.
 */
export function minigrafico(valores: number[], o: { largura?: number; altura?: number; max?: number; classe?: string } = {}): string {
  const W = o.largura ?? 160;
  const H = o.altura ?? 40;
  const cls = o.classe ?? '';
  if (valores.length < 2) return `<svg class="rc-mini ${cls}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"></svg>`;
  const max = Math.max(o.max ?? 0, ...valores, 1e-9);
  const pad = 2;
  const pts = valores.map((v, i) => [pad + (i / (valores.length - 1)) * (W - pad * 2), H - pad - (Math.max(0, v) / max) * (H - pad * 2)]);
  const linha = pts.map(([x, y]) => `${n(x)},${n(y)}`).join(' ');
  const area = `${n(pts[0][0])},${H - pad} ${linha} ${n(pts[pts.length - 1][0])},${H - pad}`;
  const [ux, uy] = pts[pts.length - 1];
  return (
    `<svg class="rc-mini ${cls}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">` +
    `<polygon class="rc-mini-area" points="${area}"/><polyline class="rc-mini-linha" points="${linha}"/>` +
    `<circle class="rc-mini-ponto" cx="${n(ux)}" cy="${n(uy)}" r="2.2"/></svg>`
  );
}
