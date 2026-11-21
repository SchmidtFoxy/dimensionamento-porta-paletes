// Geração dos dois documentos a partir do projeto:
//  - Checklist (.docx): preenche o modelo Word original (src/modelos/checklist.docx),
//    mantendo cabeçalho, logo, rodapé e formatação.
//  - Dimensionamento (.xlsx): monta a ficha no mesmo formato da planilha "Exemplos.xlsx".
// Tudo roda no navegador, sem servidor.

import { bytesParaTexto, deszipar, textoParaBytes, zipar } from './compactacao.ts';
import { geometria, temTunel } from './calculo.ts';
import { codigoColuna, codigoLongarina } from './catalogo.ts';
import { MODELO_CHECKLIST_BASE64 } from './modelos/checklistModelo.ts';
import type { RackConfig } from './modelo.ts';

const xml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const metros = (mm: number): string => (mm / 1000).toFixed(2);
const simNao = (v: boolean): string => (v ? 'Sim' : 'Não');

function base64ParaBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export const nomeArquivo = (cfg: RackConfig, prefixo: string, ext: string): string => {
  const base = (cfg.projeto.cliente || cfg.projeto.nome).replace(/[^\w\-À-ÿ ]+/g, '').trim() || 'porta-paletes';
  return `${prefixo} - ${base}.${ext}`;
};

export function baixar(bytes: Uint8Array, nome: string, mime: string): void {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// ---------------------------------------------------------------- Checklist (Word)

export interface DadosChecklist {
  campos: Record<string, string>;
  /** Estado das 13 caixas de seleção, na ordem em que aparecem no documento */
  caixas: boolean[];
}

/** Corredor do checklist: um valor, ou "menor a maior" quando os corredores têm larguras diferentes. */
function corredorChecklist(cfg: RackConfig): string {
  const larguras = geometria(cfg).blocos.slice(0, -1).map((b) => b.corredorApos);
  if (!larguras.length) return metros(cfg.layout.corredor);
  const [min, max] = [Math.min(...larguras), Math.max(...larguras)];
  return min === max ? metros(min) : `${metros(min)} a ${metros(max)}`;
}

export function dadosChecklist(cfg: RackConfig): DadosChecklist {
  const { palete: pal, checklist: ck } = cfg;
  const [a, m, d] = cfg.projeto.data.split('-');
  const pesoPalete = Math.round(Math.max(0, ...cfg.planos.map((p) => p.carga)) / pal.porNivel);
  return {
    campos: {
      cliente: cfg.projeto.cliente,
      data: `${d}/${m}/${a}`,
      revisao: cfg.projeto.revisao,
      palLargura: metros(pal.largura),
      palAltura: metros(pal.alturaCarga),
      palProfundidade: metros(pal.profundidade),
      palPeso: pesoPalete.toLocaleString('pt-BR'),
      ultrapassaDescricao: pal.cargaUltrapassa ? pal.cargaUltrapassaDescricao : '',
      niveis: `${pal.usarPiso ? '1+' : ''}${cfg.planos.length}`,
      peDireito: metros(ck.peDireito),
      corredor: corredorChecklist(cfg),
      plantaDescricao: ck.plantaBaixa ? '' : ck.plantaDescricao,
      telaM2: ck.tela !== 'nao' && ck.telaM2 > 0 ? `${ck.telaM2.toLocaleString('pt-BR')} m²` : '',
      acessorios: ck.acessorios,
      outras: ck.outras,
    },
    caixas: [
      pal.cargaUltrapassa,
      !pal.cargaUltrapassa,
      ck.plantaBaixa,
      !ck.plantaBaixa,
      ck.protetorGuardRail,
      !ck.protetorGuardRail,
      ck.tunel || temTunel(cfg),
      !(ck.tunel || temTunel(cfg)),
      ck.acabamento === 'pintado',
      ck.acabamento === 'galvanizado',
      ck.tela === 'nylon',
      ck.tela === 'metalica',
      ck.tela === 'nao',
    ],
  };
}

export function gerarChecklist(cfg: RackConfig): Uint8Array {
  const dados = dadosChecklist(cfg);
  const arquivos = deszipar(base64ParaBytes(MODELO_CHECKLIST_BASE64));
  let doc = bytesParaTexto(arquivos['word/document.xml']);

  // marcadores {{campo}}; quebras de linha viram quebras do Word
  doc = doc.replace(/\{\{(\w+)\}\}/g, (_, chave: string) =>
    xml(dados.campos[chave] ?? '')
      .split(/\r?\n/)
      .join('</w:t><w:br/><w:t xml:space="preserve">'),
  );

  // caixas de seleção, na ordem do documento
  let i = 0;
  doc = doc.replace(/<w:sdt>[\s\S]*?<\/w:sdt>/g, (bloco) => {
    if (!bloco.includes('<w14:checkbox>')) return bloco;
    const marcada = dados.caixas[i++] ?? false;
    return bloco
      .replace(/(<w14:checked w14:val=")\d(")/, `$1${marcada ? 1 : 0}$2`)
      .replace(/[☐☒]/, marcada ? '☒' : '☐');
  });

  arquivos['word/document.xml'] = textoParaBytes(doc);
  return zipar(arquivos, 6);
}

// ---------------------------------------------------------------- Dimensionamento (Excel)

type Celula = string | number | null;

/** Linhas da ficha de dimensionamento, no mesmo layout da planilha de exemplos. */
export function linhasDimensionamento(cfg: RackConfig): Celula[][] {
  const e = cfg.estrutura;
  const linhas: Celula[][] = [
    ['Perfil da coluna', codigoColuna(cfg.coluna.perfilId, cfg.coluna.espessura)],
    ['Qtd. Travamento Altura', `${e.travamentoNdaMenor5} (nda < 5)`],
    [null, `${e.travamentoNdaMaior5} (nda >= 5)`],
    ['Qtd. Distanciadores Altura', e.distanciadoresAltura],
    ['Perfil da sapata', e.sapata],
    ['Perfil da travessa', e.travessa],
    ['Profundidade', cfg.dimensoes.profundidade],
    ['Comprimento do plano', cfg.dimensoes.vao],
    ['Altura do montante', cfg.dimensoes.altura],
    ['Trav Superior', simNao(e.travSuperior)],
    ['Quantidade níveis', cfg.planos.length],
    ['Limitador de Fundo', simNao(e.limitadorFundo)],
    [],
    ['Nível', 'Altura ', 'Carga plano', 'Perfil Longarina', 'Picking'],
  ];
  cfg.planos.forEach((p, i) => {
    // na ficha, "Altura" é a distância até o nível de baixo (ou até o piso, no nível 1)
    const passo = p.altura - (i === 0 ? 0 : cfg.planos[i - 1].altura);
    linhas.push([i + 1, passo, p.carga, codigoLongarina(p.longarinaId, p.espessura), simNao(p.picking)]);
  });
  // conjuntos alternativos de níveis em uso (também não existem na planilha original)
  for (const c of cfg.conjuntos) {
    const blocos = cfg.layout.blocos.map((b, i) => (b.conjuntoId === c.id ? i + 1 : 0)).filter(Boolean);
    if (!blocos.length) continue;
    linhas.push([], [`Níveis — ${c.nome} (bloco${blocos.length > 1 ? 's' : ''} ${blocos.join(', ')})`], ['Nível', 'Altura ', 'Carga plano', 'Perfil Longarina', 'Picking']);
    c.planos.forEach((p, i) => linhas.push([i + 1, p.altura - (i === 0 ? 0 : c.planos[i - 1].altura), p.carga, codigoLongarina(p.longarinaId, p.espessura), simNao(p.picking)]));
  }

  // módulos fora do padrão (não existem na planilha original; só aparecem se o projeto tiver algum)
  const especiais = cfg.layout.blocos.flatMap((b, bi) => b.especiais.filter((x) => x.indice < b.modulos).map((x) => ({ bi, x })));
  if (especiais.length) {
    linhas.push([], ['Módulos especiais'], ['Bloco', 'Módulo', 'Tipo', 'Vão', 'Observação']);
    for (const { bi, x } of especiais) {
      const tunel = x.tipo === 'tunel';
      const obs = [tunel ? `Altura livre ${cfg.layout.alturaTunel}` : x.semCarga ? 'Vão livre, sem longarinas' : '', x.obs].filter(Boolean).join(' - ');
      linhas.push([bi + 1, x.indice + 1, tunel ? 'Túnel' : 'Especial', tunel ? cfg.dimensoes.vao : x.vao, obs]);
    }
  }
  return linhas;
}

const CAB = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';

export function gerarDimensionamento(cfg: RackConfig): Uint8Array {
  const linhas = linhasDimensionamento(cfg);
  const corpo = linhas
    .map((linha, r) => {
      const celulas = linha
        .map((v, c) => {
          if (v === null || v === undefined) return '';
          const ref = `${String.fromCharCode(65 + c)}${r + 1}`;
          return typeof v === 'number'
            ? `<c r="${ref}"><v>${v}</v></c>`
            : `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
        })
        .join('');
      return celulas ? `<row r="${r + 1}">${celulas}</row>` : '';
    })
    .join('');

  const aba = xml((cfg.projeto.cliente || cfg.projeto.nome).replace(/[\[\]:*?/\\]/g, ' ').trim().slice(0, 31) || 'Dimensionamento');
  const arquivos: Record<string, Uint8Array> = {
    '[Content_Types].xml': textoParaBytes(
      `${CAB}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    ),
    '_rels/.rels': textoParaBytes(
      `${CAB}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ),
    'xl/workbook.xml': textoParaBytes(
      `${CAB}<workbook xmlns="${NS}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${aba}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    ),
    'xl/_rels/workbook.xml.rels': textoParaBytes(
      `${CAB}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    ),
    'xl/styles.xml': textoParaBytes(
      `${CAB}<styleSheet xmlns="${NS}"><fonts count="1"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    ),
    'xl/worksheets/sheet1.xml': textoParaBytes(
      `${CAB}<worksheet xmlns="${NS}"><cols><col min="1" max="1" width="30" customWidth="1"/><col min="2" max="2" width="22" customWidth="1"/><col min="3" max="3" width="12" customWidth="1"/><col min="4" max="4" width="22" customWidth="1"/><col min="5" max="5" width="10" customWidth="1"/></cols><sheetData>${corpo}</sheetData><pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/></worksheet>`,
    ),
  };
  return zipar(arquivos, 6);
}

export const MIME_DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const MIME_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
