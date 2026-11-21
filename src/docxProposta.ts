// Proposta comercial em Word (.docx), escrita do zero (WordprocessingML + o ZIP próprio do projeto).
// Sem DOM: as imagens chegam como bytes PNG/JPEG. Página A4, margens de 2 cm.

import { textoParaBytes, zipar } from './compactacao.ts';
import type { BlocoProposta, ChaveImagem, DocumentoProposta } from './proposta.ts';

const NS_W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const NS_WP = 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing';
const NS_A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const NS_PIC = 'http://schemas.openxmlformats.org/drawingml/2006/picture';
const CAB = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

/** Largura útil da página A4 com 2 cm de margem, em EMU (1 cm = 360000) */
const LARGURA_UTIL = 17 * 360000;
/** Mesma largura em vigésimos de ponto (twips), para tabelas */
const LARGURA_TWIPS = 9638;

const xml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const cor = (hex: string): string => hex.replace('#', '').toUpperCase();

/** Largura e altura em pixels de um PNG ou JPEG. */
export function tamanhoImagem(b: Uint8Array): { w: number; h: number; tipo: 'png' | 'jpeg' } | null {
  if (b.length > 24 && b[0] === 0x89 && b[1] === 0x50) {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    return { w: v.getUint32(16), h: v.getUint32(20), tipo: 'png' };
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null;
      const marcador = b[i + 1];
      const len = (b[i + 2] << 8) | b[i + 3];
      // SOF0..SOF15 (menos DHT, JPG e DAC) trazem as dimensões
      if (marcador >= 0xc0 && marcador <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marcador)) return { h: (b[i + 5] << 8) | b[i + 6], w: (b[i + 7] << 8) | b[i + 8], tipo: 'jpeg' };
      i += 2 + len;
    }
  }
  return null;
}

/** Converte "data:image/png;base64,..." em bytes. */
export function bytesDeDataUrl(url: string): Uint8Array | null {
  const m = /^data:image\/(png|jpeg);base64,(.+)$/.exec(url);
  if (!m) return null;
  const bin = atob(m[2]);
  const b = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
  return b;
}

interface Texto {
  t: string;
  negrito?: boolean;
  cor?: string;
  tam?: number;
}

function corrida(x: Texto): string {
  const props = [x.negrito ? '<w:b/>' : '', x.cor ? `<w:color w:val="${x.cor}"/>` : '', x.tam ? `<w:sz w:val="${x.tam * 2}"/>` : ''].join('');
  // quebras de linha viram <w:br/>
  const partes = x.t.split('\n').map((p) => `<w:t xml:space="preserve">${xml(p)}</w:t>`);
  return `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}${partes.join('<w:br/>')}</w:r>`;
}

function paragrafo(textos: Texto[], o: { estilo?: string; alinhar?: 'right' | 'center'; antes?: number; depois?: number; manterComProximo?: boolean } = {}): string {
  const pPr = [
    o.estilo ? `<w:pStyle w:val="${o.estilo}"/>` : '',
    o.manterComProximo ? '<w:keepNext/>' : '',
    o.antes !== undefined || o.depois !== undefined ? `<w:spacing w:before="${o.antes ?? 0}" w:after="${o.depois ?? 120}"/>` : '',
    o.alinhar ? `<w:jc w:val="${o.alinhar}"/>` : '',
  ].join('');
  return `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}${textos.map(corrida).join('')}</w:p>`;
}

/** Célula de tabela. `largura` em twips. */
function celula(conteudo: string, largura: number, o: { fundo?: string; semBordas?: boolean } = {}): string {
  const bordas = o.semBordas ? '<w:tcBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/></w:tcBorders>' : '';
  return `<w:tc><w:tcPr><w:tcW w:w="${largura}" w:type="dxa"/>${bordas}${o.fundo ? `<w:shd w:val="clear" w:color="auto" w:fill="${o.fundo}"/>` : ''}<w:vAlign w:val="center"/></w:tcPr>${conteudo}</w:tc>`;
}

function tabela(linhas: string[], larguras: number[], bordas: 'grade' | 'nenhuma'): string {
  const b =
    bordas === 'grade'
      ? '<w:tblBorders><w:top w:val="single" w:sz="4" w:color="BFC5CE"/><w:bottom w:val="single" w:sz="4" w:color="BFC5CE"/><w:insideH w:val="single" w:sz="4" w:color="DDE1E6"/><w:left w:val="nil"/><w:right w:val="nil"/><w:insideV w:val="nil"/></w:tblBorders>'
      : '<w:tblBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/><w:insideH w:val="nil"/><w:insideV w:val="nil"/></w:tblBorders>';
  return `<w:tbl><w:tblPr><w:tblW w:w="${LARGURA_TWIPS}" w:type="dxa"/>${b}<w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="50" w:type="dxa"/><w:left w:w="90" w:type="dxa"/><w:bottom w:w="50" w:type="dxa"/><w:right w:w="90" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${larguras.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${linhas.join('')}</w:tbl>`;
}

const linha = (celulas: string[], cabecalho = false): string => `<w:tr>${cabecalho ? '<w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>' : '<w:trPr><w:cantSplit/></w:trPr>'}${celulas.join('')}</w:tr>`;

interface Imagem {
  rId: string;
  arquivo: string;
  bytes: Uint8Array;
  w: number;
  h: number;
}

/** Imagem na página: largura pedida, sem passar de `alturaMax` (EMU), mantendo a proporção. */
function desenho(img: Imagem, larguraEmu: number, id: number, alturaMax = 11 * 360000): string {
  const escala = Math.min(1, alturaMax / ((larguraEmu * img.h) / img.w));
  const cx = Math.round(larguraEmu * escala);
  const cy = Math.round(((larguraEmu * img.h) / img.w) * escala);
  return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Imagem ${id}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="${NS_A}" noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic xmlns:a="${NS_A}"><a:graphicData uri="${NS_PIC}"><pic:pic xmlns:pic="${NS_PIC}"><pic:nvPicPr><pic:cNvPr id="${id}" name="${img.arquivo}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${img.rId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
}

/** Gera o .docx da proposta. `imagens`: bytes PNG/JPEG de cada vista (as que faltarem são puladas). */
export function gerarPropostaDocx(doc: DocumentoProposta, imagens: Partial<Record<ChaveImagem | string, Uint8Array>>, logo: Uint8Array | null): Uint8Array {
  const destaque = cor(doc.empresa.cor);
  const midias: Imagem[] = [];
  const registrar = (bytes: Uint8Array, nome: string): Imagem | null => {
    const t = tamanhoImagem(bytes);
    if (!t || !t.w || !t.h) return null;
    const img = { rId: `rIdImg${midias.length + 1}`, arquivo: `${nome}.${t.tipo === 'png' ? 'png' : 'jpeg'}`, bytes, w: t.w, h: t.h };
    midias.push(img);
    return img;
  };
  let idDesenho = 1;
  const corpo: string[] = [];

  // cabeçalho: logo à esquerda, empresa à direita
  const imgLogo = logo ? registrar(logo, 'logo') : null;
  const e = doc.empresa;
  const contatos = [e.cnpj && `CNPJ ${e.cnpj}`, e.endereco, [e.telefone, e.email].filter(Boolean).join(' · '), e.site].filter(Boolean).join('\n');
  const ladoLogo = imgLogo ? `<w:p>${desenho(imgLogo, Math.min(1.6 * 360000 * (imgLogo.w / imgLogo.h), 6 * 360000), idDesenho++)}</w:p>` : paragrafo([{ t: '' }]);
  corpo.push(
    tabela(
      [linha([celula(ladoLogo, 3600, { semBordas: true }), celula(paragrafo([{ t: e.nome || ' ', negrito: true, tam: 12, cor: destaque }], { alinhar: 'right', depois: 40 }) + paragrafo([{ t: contatos, cor: '5B6575', tam: 8 }], { alinhar: 'right', depois: 0 }), LARGURA_TWIPS - 3600, { semBordas: true })])],
      [3600, LARGURA_TWIPS - 3600],
      'nenhuma',
    ),
  );
  corpo.push(paragrafo([{ t: doc.titulo, negrito: true, tam: 20, cor: destaque }], { estilo: 'Title', antes: 360, depois: 120 }));
  corpo.push(
    tabela(
      doc.capa.map(([k, v]) => linha([celula(paragrafo([{ t: k, cor: '5B6575' }], { depois: 0 }), 2200, { semBordas: true }), celula(paragrafo([{ t: v, negrito: true }], { depois: 0 }), LARGURA_TWIPS - 2200, { semBordas: true })])),
      [2200, LARGURA_TWIPS - 2200],
      'nenhuma',
    ),
  );
  corpo.push(paragrafo([{ t: '' }], { depois: 60 }));

  const blocoXml = (b: BlocoProposta): string => {
    switch (b.tipo) {
      case 'titulo':
        return paragrafo([{ t: b.texto }], { estilo: 'Heading1', manterComProximo: true });
      case 'subtitulo':
        return paragrafo([{ t: b.texto }], { estilo: 'Heading2', manterComProximo: true });
      case 'lista':
        return b.itens.map((x) => paragrafo([{ t: `${b.marcar ? '☐' : '•'}  ${x}` }], { depois: 60 })).join('');
      case 'paragrafo':
        return paragrafo([{ t: b.texto, cor: b.fraco ? '6B7480' : undefined, tam: b.fraco ? 8 : undefined }]);
      case 'quebra':
        return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
      case 'pares': {
        const l1 = 2900;
        return tabela(
          b.itens.map(([k, v]) => linha([celula(paragrafo([{ t: k, cor: '5B6575' }], { depois: 0 }), l1), celula(paragrafo([{ t: v, negrito: true }], { depois: 0 }), LARGURA_TWIPS - l1)])),
          [l1, LARGURA_TWIPS - l1],
          'grade',
        );
      }
      case 'tabela': {
        const nCol = b.cabecalho.length;
        // larguras: as pedidas (proporcionais), as da proposta (3 ou 5 colunas) ou a 1ª maior e o resto igual
        let larguras: number[];
        if (b.larguras && b.larguras.length === nCol) {
          const soma = b.larguras.reduce((s, x) => s + x, 0);
          larguras = b.larguras.map((x) => Math.floor((x / soma) * LARGURA_TWIPS));
        } else if (nCol === 5 || nCol === 3) {
          const outras = nCol === 5 ? [1300, 800, 1500, 1600] : [1500, 900];
          larguras = [LARGURA_TWIPS - outras.reduce((s, x) => s + x, 0), ...outras];
        } else {
          const resto = Math.floor((LARGURA_TWIPS * 0.65) / Math.max(1, nCol - 1));
          larguras = [LARGURA_TWIPS - resto * (nCol - 1), ...Array(nCol - 1).fill(resto)];
        }
        const alinh = (i: number) => (b.numericas.includes(i) ? 'right' : undefined);
        const linhas = [
          linha(
            b.cabecalho.map((c, i) => celula(paragrafo([{ t: c, negrito: true, cor: 'FFFFFF' }], { alinhar: alinh(i), depois: 0 }), larguras[i], { fundo: destaque })),
            true,
          ),
          ...b.linhas.map((l) => linha(l.map((c, i) => celula(paragrafo([{ t: c }], { alinhar: alinh(i), depois: 0 }), larguras[i])))),
          ...b.totais.map(([k, v], i) => {
            const ultimo = i === b.totais.length - 1;
            const esq = larguras.slice(0, -1).reduce((s, x) => s + x, 0);
            return `<w:tr><w:trPr><w:cantSplit/></w:trPr>${celula(paragrafo([{ t: k, negrito: ultimo }], { alinhar: 'right', depois: 0 }), esq, { fundo: ultimo ? 'EEF1F5' : undefined }).replace('<w:tcPr>', `<w:tcPr><w:gridSpan w:val="${nCol - 1}"/>`)}${celula(paragrafo([{ t: v, negrito: ultimo, tam: ultimo ? 12 : undefined }], { alinhar: 'right', depois: 0 }), larguras[nCol - 1], { fundo: ultimo ? 'EEF1F5' : undefined })}</w:tr>`;
          }),
        ];
        return tabela(linhas, larguras, 'grade');
      }
      case 'imagem': {
        const bytes = imagens[b.chave];
        const img = bytes ? registrar(bytes, b.chave) : null;
        if (!img) return '';
        return `<w:p><w:pPr><w:keepNext/><w:spacing w:before="160" w:after="60"/><w:jc w:val="center"/></w:pPr>${desenho(img, LARGURA_UTIL, idDesenho++)}</w:p>${paragrafo([{ t: b.legenda, cor: '6B7480', tam: 8 }], { alinhar: 'center', depois: 160 })}`;
      }
      case 'assinaturas': {
        const meia = Math.floor(LARGURA_TWIPS / 2);
        // espaço para assinar, linha logo acima do nome, e o papel de cada um embaixo
        const pessoa = ([nome, papel]: [string, string]) =>
          paragrafo([{ t: '' }], { antes: 700, depois: 0 }) +
          `<w:p><w:pPr><w:pBdr><w:top w:val="single" w:sz="6" w:space="4" w:color="333333"/></w:pBdr><w:spacing w:after="0"/><w:ind w:left="400" w:right="400"/><w:jc w:val="center"/></w:pPr>${corrida({ t: nome, negrito: true })}</w:p>` +
          paragrafo([{ t: papel, cor: '5B6575', tam: 8 }], { alinhar: 'center', depois: 0 });
        return tabela([linha(b.pessoas.slice(0, 2).map((p) => celula(pessoa(p), meia, { semBordas: true })))], [meia, LARGURA_TWIPS - meia], 'nenhuma');
      }
    }
  };
  for (const b of doc.blocos) corpo.push(blocoXml(b));

  const sectPr = `<w:sectPr><w:footerReference w:type="default" r:id="rIdRodape"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr>`;
  const documento = `${CAB}<w:document xmlns:w="${NS_W}" xmlns:r="${NS_R}" xmlns:wp="${NS_WP}"><w:body>${corpo.join('')}${sectPr}</w:body></w:document>`;

  const campo = (instr: string) => `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${instr} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>`;
  const rodape = `${CAB}<w:ftr xmlns:w="${NS_W}" xmlns:r="${NS_R}"><w:p><w:pPr><w:pBdr><w:top w:val="single" w:sz="6" w:space="4" w:color="${destaque}"/></w:pBdr><w:jc w:val="center"/><w:spacing w:after="0"/></w:pPr>${corrida({ t: doc.rodape || ' ', cor: '5B6575', tam: 8 })}</w:p><w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="0"/></w:pPr><w:r><w:rPr><w:color w:val="5B6575"/><w:sz w:val="16"/></w:rPr><w:t xml:space="preserve">Página </w:t></w:r>${campo('PAGE')}<w:r><w:rPr><w:color w:val="5B6575"/><w:sz w:val="16"/></w:rPr><w:t xml:space="preserve"> de </w:t></w:r>${campo('NUMPAGES')}</w:p></w:ftr>`;

  const estilos = `${CAB}<w:styles xmlns:w="${NS_W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="20"/><w:szCs w:val="20"/><w:lang w:val="pt-BR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:rPr><w:b/><w:sz w:val="40"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="320" w:after="120"/><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="2" w:color="${destaque}"/></w:pBdr><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:color w:val="${destaque}"/><w:sz w:val="26"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="220" w:after="80"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:color w:val="333B48"/><w:sz w:val="22"/></w:rPr></w:style></w:styles>`;

  const rels = [
    `<Relationship Id="rIdEstilos" Type="${NS_R}/styles" Target="styles.xml"/>`,
    `<Relationship Id="rIdRodape" Type="${NS_R}/footer" Target="footer1.xml"/>`,
    ...midias.map((m) => `<Relationship Id="${m.rId}" Type="${NS_R}/image" Target="media/${m.arquivo}"/>`),
  ];
  const agora = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const arquivos: Record<string, Uint8Array> = {
    '[Content_Types].xml': textoParaBytes(
      `${CAB}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
    ),
    '_rels/.rels': textoParaBytes(
      `${CAB}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${NS_R}/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
    ),
    'docProps/core.xml': textoParaBytes(
      `${CAB}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xml(doc.titulo)}</dc:title><dc:creator>${xml(doc.empresa.nome)}</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${agora}</dcterms:created></cp:coreProperties>`,
    ),
    'word/document.xml': textoParaBytes(documento),
    'word/styles.xml': textoParaBytes(estilos),
    'word/footer1.xml': textoParaBytes(rodape),
    'word/_rels/document.xml.rels': textoParaBytes(`${CAB}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join('')}</Relationships>`),
  };
  for (const m of midias) arquivos[`word/media/${m.arquivo}`] = m.bytes;
  return zipar(arquivos, 6);
}
