// Manual técnico em Word (.docx): converte o mesmo documento do PDF (montarManualTecnico) em blocos
// do gerador de Word da proposta — títulos, subtítulos, parágrafos, pares, tabelas, listas, desenhos e
// assinaturas. Os desenhos (SVG) viram PNG pelo canvas do navegador. Assim o Word e o PDF têm o mesmo
// conteúdo, sem texto repetido no código.

import { bytesDeDataUrl, gerarPropostaDocx } from './docxProposta.ts';
import type { Empresa } from './empresa.ts';
import { montarManualTecnico } from './manualTecnico.ts';
import type { EtapaImagem } from './manualMontagem.ts';
import type { RackConfig } from './modelo.ts';
import type { BlocoProposta, DocumentoProposta } from './proposta.ts';
import { plantaPng } from './propostaTela.ts';

const texto = (e: Element | null | undefined): string => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();

function paresDe(dl: Element): [string, string][] {
  const itens: [string, string][] = [];
  let chave = '';
  for (const c of dl.children) {
    if (c.tagName === 'DT') chave = texto(c);
    else if (c.tagName === 'DD') itens.push([chave, texto(c)]);
  }
  return itens;
}

function tabelaDe(t: HTMLTableElement): BlocoProposta {
  const cab = [...t.querySelectorAll('thead th')].map(texto);
  const linhas = [...t.querySelectorAll('tbody tr')].map((tr) => [...tr.children].map(texto));
  const numericas = [...t.querySelectorAll('thead th')].map((th, i) => (th.classList.contains('num') ? i : -1)).filter((i) => i >= 0);
  // largura das colunas pelo tamanho do texto (limitado), para o Word não espremer as descrições
  const n = Math.max(cab.length, ...linhas.map((l) => l.length));
  const larguras = Array.from({ length: n }, (_, i) => Math.min(40, Math.max(4, ...[cab[i] ?? '', ...linhas.map((l) => l[i] ?? '')].map((x) => x.length))));
  return { tipo: 'tabela', cabecalho: cab.length ? cab : Array(n).fill(''), linhas, numericas, totais: [], larguras };
}

/** Gera o .docx do manual técnico (assíncrono por causa da conversão dos desenhos). */
export async function gerarManualTecnicoDocx(cfg: RackConfig, imagem3d: string | null, empresa: Empresa, etapas3d: EtapaImagem[] = []): Promise<Uint8Array> {
  return docxDeDocumento(montarManualTecnico(cfg, imagem3d, empresa, etapas3d), cfg, empresa);
}

/** Converte um documento montado para impressão (relatório, manual) num .docx com o mesmo conteúdo */
export async function docxDeDocumento(el: HTMLElement, cfg: RackConfig, empresa: Empresa): Promise<Uint8Array> {
  const blocos: BlocoProposta[] = [];
  const imagens: Record<string, Uint8Array> = {};
  const svgs: { chave: string; svg: string }[] = [];
  let nImg = 0;
  let titulo = 'Manual técnico';
  let capa: [string, string][] = [];

  const visitar = (no: Element): void => {
    const tag = no.tagName;
    if (no.classList.contains('mt-capa')) {
      titulo = texto(no.querySelector('h1')) || titulo;
      const dl = no.querySelector('dl');
      if (dl) capa = paresDe(dl);
      const sub = texto(no.querySelector('.mt-sub'));
      if (sub) blocos.push({ tipo: 'paragrafo', texto: sub });
      for (const c of no.children) if (c.tagName === 'H2' || c.tagName === 'OL' || c.tagName === 'TABLE') visitar(c);
      blocos.push({ tipo: 'quebra' });
      return;
    }
    if (tag === 'H1' || tag === 'H2') {
      if (no.classList.contains('rel-quebra') && blocos.length && blocos[blocos.length - 1].tipo !== 'quebra') blocos.push({ tipo: 'quebra' });
      blocos.push(no.classList.contains('mt-sub2') ? { tipo: 'subtitulo', texto: texto(no) } : { tipo: 'titulo', texto: texto(no) });
    } else if (tag === 'H3' || tag === 'H4' || tag === 'B') blocos.push({ tipo: 'subtitulo', texto: texto(no) });
    else if (tag === 'P') {
      const t = texto(no);
      if (t) blocos.push({ tipo: 'paragrafo', texto: t, fraco: no.classList.contains('rel-legal') || no.classList.contains('rel-fraco') });
    } else if (tag === 'DL') blocos.push({ tipo: 'pares', itens: paresDe(no) });
    else if (tag === 'TABLE') blocos.push(tabelaDe(no as HTMLTableElement));
    else if (tag === 'UL' || tag === 'OL') blocos.push({ tipo: 'lista', itens: [...no.querySelectorAll(':scope > li')].map(texto), marcar: no.classList.contains('man-checklist') });
    else if (tag === 'FIGURE') {
      const legenda = texto(no.querySelector('figcaption'));
      const svg = no.querySelector('svg');
      const foto = no.querySelector('img');
      if (foto) {
        const b = bytesDeDataUrl((foto as HTMLImageElement).src);
        if (b) {
          const chave = `foto${++nImg}`;
          imagens[chave] = b;
          blocos.push({ tipo: 'imagem', chave, legenda });
        }
      } else if (svg) {
        const chave = `desenho${++nImg}`;
        svgs.push({ chave, svg: svg.outerHTML });
        blocos.push({ tipo: 'imagem', chave, legenda });
      }
    } else if (tag === 'IMG' && !no.classList.contains('rel-3d') && (no as HTMLImageElement).src.startsWith('data:image/')) {
      const b = bytesDeDataUrl((no as HTMLImageElement).src);
      if (b) {
        const chave = `foto${++nImg}`;
        imagens[chave] = b;
        blocos.push({ tipo: 'imagem', chave, legenda: (no as HTMLImageElement).alt || '' });
      }
    } else if (tag === 'IMG' && no.classList.contains('rel-3d')) {
      const b = bytesDeDataUrl((no as HTMLImageElement).src);
      if (b) {
        imagens.vista3d = b;
        blocos.push({ tipo: 'imagem', chave: 'vista3d', legenda: 'Vista 3D da estrutura' });
      }
    } else if (no.classList.contains('man-assinaturas')) {
      blocos.push({ tipo: 'assinaturas', pessoas: [...no.children].map((d) => [texto(d.querySelector('span')), texto(d.querySelector('small'))] as [string, string]) });
    } else if (tag === 'FOOTER' || tag === 'HEADER') {
      /* rodapé e cabeçalhos ficam no rodapé do Word */
    } else for (const c of no.children) visitar(c); // divs (tipos de módulo, peças…) e seções
  };
  for (const c of el.children) visitar(c);

  // desenhos SVG → PNG (um por vez, para não pesar)
  for (const { chave, svg } of svgs) {
    const svgCompleto = svg.includes('xmlns=') ? svg : svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
    const png = await plantaPng(cfg, svgCompleto);
    const b = png ? bytesDeDataUrl(png) : null;
    if (b) imagens[chave] = b;
  }

  const rodape = [empresa.nome, empresa.cnpj && `CNPJ ${empresa.cnpj}`, empresa.telefone, empresa.email, empresa.site].filter(Boolean).join(' · ') || `${cfg.projeto.nome} — manual técnico`;
  const doc: DocumentoProposta = { titulo, capa, blocos, rodape, empresa };
  return gerarPropostaDocx(doc, imagens, empresa.logo ? bytesDeDataUrl(empresa.logo) : null);
}
