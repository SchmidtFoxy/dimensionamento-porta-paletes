// Gera src/modelos/checklist.docx a partir do checklist original em Word ("Check List - Ex 02.docx"),
// trocando os valores preenchidos por marcadores {{campo}} que o configurador substitui ao gerar o documento.
//
//   node --disable-warning=ExperimentalWarning ferramentas/gerar-modelo-checklist.mjs "C:\caminho\Check List - Ex 02.docx"
//
// Os índices abaixo são a ordem dos trechos de texto (<w:t>) desse arquivo específico.
// Se o modelo em Word mudar, ajuste a tabela TROCAS e rode de novo.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bytesParaTexto as strFromU8, deszipar as unzipSync, textoParaBytes as strToU8, zipar } from '../src/compactacao.ts';

const origem = process.argv[2];
if (!origem) {
  console.error('Informe o caminho do checklist original (.docx).');
  process.exit(1);
}
const destino = resolve(dirname(fileURLToPath(import.meta.url)), '../src/modelos/checklist.docx');

// índice do <w:t> -> [texto original esperado, novo texto]
const TROCAS = {
  9: ['R &amp; F ', '{{cliente}}'],
  11: ['26', '{{data}}'],
  12: ['  /', ''],
  13: ['  ', ''],
  14: ['10', ''],
  15: ['   /   ', ''],
  16: ['202', ''],
  17: ['6', ''],
  18: ['REVISÃO:  ', 'REVISÃO:  {{revisao}}'],
  23: ['1000mm', ' {{palLargura}}'],
  27: ['1700mm', '{{palAltura}}'],
  31: ['1200mm', ' {{palProfundidade}}'],
  35: ['1200kg', '{{palPeso}}'],
  46: ['  ', '  {{ultrapassaDescricao}}'],
  58: ['1+6', '{{niveis}}'],
  61: [' 1', ' {{peDireito}}'],
  62: ['4.000mm', ''],
  65: [' 3', ' {{corredor}}'],
  66: ['200', ''],
  74: [
    'Caso não tenha planta baixa, encaminhar esboço ou fazer uma breve descrição:',
    'Caso não tenha planta baixa, encaminhar esboço ou fazer uma breve descrição: {{plantaDescricao}}',
  ],
  121: [
    'Caso tenha tela de nylon ou metálica, indicar quantidade total de m²:',
    'Caso tenha tela de nylon ou metálica, indicar quantidade total de m²: {{telaM2}}',
  ],
};

// parágrafos vazios (logo abaixo de cada título) que recebem texto livre
const PARAGRAFOS = { '1F3AD638': '{{acessorios}}', '0AC8F19B': '{{outras}}' };

const arquivos = unzipSync(new Uint8Array(readFileSync(origem)));
let xml = strFromU8(arquivos['word/document.xml']);

let i = 0;
const feitas = new Set();
xml = xml.replace(/<w:t(?: [^>]*)?>([\s\S]*?)<\/w:t>/g, (tudo, texto) => {
  const k = i++;
  const troca = TROCAS[k];
  if (!troca) return tudo;
  if (texto !== troca[0]) throw new Error(`Trecho ${k}: esperado ${JSON.stringify(troca[0])}, encontrado ${JSON.stringify(texto)}`);
  feitas.add(k);
  return `<w:t xml:space="preserve">${troca[1]}</w:t>`;
});
if (feitas.size !== Object.keys(TROCAS).length) throw new Error('Nem todas as trocas foram aplicadas.');

for (const [id, marcador] of Object.entries(PARAGRAFOS)) {
  const ini = xml.indexOf(`w14:paraId="${id}"`);
  const fim = xml.indexOf('</w:p>', ini);
  if (ini < 0 || fim < 0) throw new Error(`Parágrafo ${id} não encontrado.`);
  const run = `<w:r><w:rPr><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr><w:t xml:space="preserve">${marcador}</w:t></w:r>`;
  xml = xml.slice(0, fim) + run + xml.slice(fim);
}

const caixas = (xml.match(/<w14:checkbox>/g) ?? []).length;
if (caixas !== 13) throw new Error(`Esperadas 13 caixas de seleção, encontradas ${caixas}.`);

arquivos['word/document.xml'] = strToU8(xml);

// Por padrão o modelo sai SEM a marca da empresa de origem: sem logo no cabeçalho, sem endereço no
// rodapé, sem a miniatura do documento original e sem os nomes de quem o criou.
// Para manter tudo como no Word original, rode com --com-identidade.
if (!process.argv.includes('--com-identidade')) {
  const texto = (nome) => strFromU8(arquivos[nome]);
  // logo: tira o desenho do cabeçalho, a imagem e a ligação entre os dois
  arquivos['word/header1.xml'] = strToU8(texto('word/header1.xml').replace(/<w:drawing>[\s\S]*?<\/w:drawing>/g, ''));
  if (/r:(embed|id)=/.test(texto('word/header1.xml'))) throw new Error('O cabeçalho ainda referencia arquivos; revisar a limpeza.');
  delete arquivos['word/_rels/header1.xml.rels'];
  delete arquivos['word/media/image1.png'];
  // rodapé: endereço, telefone e site
  arquivos['word/footer1.xml'] = strToU8(texto('word/footer1.xml').replace(/(<w:t(?: [^>]*)?>)[\s\S]*?(<\/w:t>)/g, '$1$2'));
  // miniatura do documento original (mostrava a logo) e autoria
  delete arquivos['docProps/thumbnail.emf'];
  arquivos['_rels/.rels'] = strToU8(texto('_rels/.rels').replace(/<Relationship [^>]*Target="docProps\/thumbnail\.emf"[^>]*\/>/, ''));
  arquivos['docProps/core.xml'] = strToU8(
    texto('docProps/core.xml')
      .replace(/<dc:title>[\s\S]*?<\/dc:title>/, '<dc:title>Check list - Porta-paletes</dc:title>')
      .replace(/<dc:creator>[\s\S]*?<\/dc:creator>/, '<dc:creator></dc:creator>')
      .replace(/<cp:lastModifiedBy>[\s\S]*?<\/cp:lastModifiedBy>/, '<cp:lastModifiedBy></cp:lastModifiedBy>'),
  );
}
mkdirSync(dirname(destino), { recursive: true });
const zip = zipar(arquivos, 9);
writeFileSync(destino, zip); // cópia para conferir no Word
// módulo importado pelo configurador (o modelo vai embutido no build, em base64)
writeFileSync(
  destino.replace(/\.docx$/, 'Modelo.ts'),
  `// GERADO por ferramentas/gerar-modelo-checklist.mjs — não editar à mão.\nexport const MODELO_CHECKLIST_BASE64 =\n  '${Buffer.from(zip).toString('base64')}';\n`,
);
// identidade visual para o relatório: logo do cabeçalho e texto do rodapé do próprio checklist
// Por padrão o relatório sai SEM marca. Para usar a logo e o rodapé do checklist, rode com --com-identidade.
const comIdentidade = process.argv.includes('--com-identidade');
const logo = comIdentidade ? arquivos['word/media/image1.png'] : null;
const rodapeXml = arquivos['word/footer1.xml'] ? strFromU8(arquivos['word/footer1.xml']) : '';
const linhasRodape = [...rodapeXml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)]
  .map((p) => [...p[0].matchAll(/<w:t(?: [^>]*)?>([\s\S]*?)<\/w:t>/g)].map((t) => t[1]).join('').replace(/&amp;/g, '&').trim())
  .filter(Boolean);
writeFileSync(
  destino.replace(/checklist\.docx$/, 'identidade.ts'),
  `// GERADO por ferramentas/gerar-modelo-checklist.mjs — não editar à mão.
// Logo e rodapé usados no relatório para impressão. Deixe a logo vazia para um relatório sem marca.
export const LOGO_PNG_BASE64 =
  '${logo ? Buffer.from(logo).toString('base64') : ''}';
export const RODAPE_EMPRESA: string[] = ${JSON.stringify(comIdentidade ? linhasRodape : [])};
`,
);
console.log(`Modelo gravado em ${destino} (${caixas} caixas de seleção, ${feitas.size} campos).`);
