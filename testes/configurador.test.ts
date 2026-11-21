// Testes da lógica sem tela: geometria, pré-dimensionamento, quantitativos, documentos,
// calculador de módulos, link compartilhável e catálogo. Rodam com `npm test` (node:test, nativo do Node) e no `npm run build`.

import { bytesParaTexto, deszipar } from '../src/compactacao.ts';
import { beforeAll, describe, expect, it } from './teste.ts';
import { calcularLayout } from '../src/calculador.ts';
import { lerDxf } from '../src/dxf.ts';
import { orcamentoDe, coberturaGeo, niveisDoModulo, acessorios, capacidadeColuna, capacidadeLongarina, dimensionarAutomatico, geometria, orcamento, pesoColunaM, pesoLongarinaM, quantitativos, sugerirLongarina, verificar, verificarLongarina, verificarPlano } from '../src/calculo.ts';
import { catalogoAtual, definirCatalogo, perfilLongarina } from '../src/catalogo.ts';
import { dadosChecklist, gerarChecklist, gerarDimensionamento, linhasDimensionamento } from '../src/documentos.ts';
import { codificarProjeto, decodificarProjeto, projetoDoEndereco } from '../src/link.ts';
import { ajustarModulo, pisoDaPosicao, trocarPiso, cargaDaPosicao, configPadrao, definirTipoModulo, normalizar, trocarCarga, type RackConfig } from '../src/modelo.ts';
import { alvosEspalhar, copiarTipoPara } from '../src/menuModulo.ts';
import { gerarPergunta, semONome } from '../src/quiz.ts';
import { converterParaTipo, modulosDoTipo } from '../src/trocaTipo.ts';
import { amostraDaClasse, capituloDaFicha, idPaginaDaFicha, paginasBanco, usoDoPerfil, passosCapacidadeColuna, passosCapacidadeLongarina, passosPesoColuna, passosPesoLongarina } from '../src/bancoProdutos.ts';
import { compararProjetos, excluirProjeto, guardarProjeto, listarProjetos } from '../src/projetos.ts';
import { aplicarModeloGalpao, cenario } from '../src/cenario.ts';
import { pecasCarga, pecasPalete, sorteio, tipoDaPosicao } from '../src/cargas.ts';
import { Simulacao } from '../src/simulacao.ts';
import { conteudoProposta, numeroProposta, totaisProposta, type BlocoProposta } from '../src/proposta.ts';
import { gerarPropostaDocx, tamanhoImagem } from '../src/docxProposta.ts';
import { EMPRESA_VAZIA, normalizarEmpresa } from '../src/empresa.ts';
import { definirAreaEstrutura, encaixarNoGalpao, montarArmazem, niveisPeloPeDireito } from '../src/montagem.ts';
import { enderecamento, enderecosCsv } from '../src/enderecos.ts';
import { fileirasNaLargura, svgPlantaGalpao } from '../src/plantaGalpao.ts';
import { minigrafico } from '../src/graficos.ts';
import { gerarDxf } from '../src/dxfExporta.ts';
import { pecasDoTipo, pecasPorTipoCsv, tiposDeModulo } from '../src/tiposModulo.ts';
import { projetoDemo } from '../src/demo.ts';
import { etapaDoAviso } from '../src/painel.ts';
import { listaPecasCsv, resumoProduto } from '../src/produtos.ts';
import { dxfDeDesenhos, svgParaDxf } from '../src/dxfDeSvg.ts';
import { desenhoMezanino, geometriaMezanino, quantitativosMezanino, verificarMezanino } from '../src/mezanino.ts';
import { encaixarFluxo, desenhoFluxo, geometriaFluxo, quantitativosFluxo, verificarFluxo } from '../src/fluxo.ts';
import { encaixarDriveIn, ajustarDriveInAoPalete, desenhoDriveIn, geometriaDriveIn, quantitativosDriveIn, verificarDriveIn } from '../src/driveIn.ts';
import { diferencas, salvarRevisao } from '../src/revisoes.ts';
import { codigosDaVista, desenhoVista } from '../src/vistas2d.ts';
import { PADROES_CODE128, enderecosParaEtiquetas, largurasCode128, simbolosCode128, svgCode128 } from '../src/etiquetas.ts';
import { compararSolucoes } from '../src/solucoes.ts';
import { ETAPAS_MONTAGEM, pecasPortaPaletes } from '../src/bim.ts';
import { BANCO_PECAS, fichaDaClasse, fichasDoProduto } from '../src/bancoPecas.ts';
import { bancoPecasCsv, comProduto, fichaBate, paraImagens, semAcento } from '../src/catalogoPecasTela.ts';
import { cronogramaMontagem, etapasMontagem, pecasDoProjeto, pecasPorEtapa, pecasPorEtapaCsv, prazoMontagem } from '../src/bimProdutos.ts';
const ELEMENTOS_IFC = /^#\d+=IFC(?:COLUMN|BEAM|MEMBER|PLATE|RAILING|BUILDINGELEMENTPROXY|SLAB|COVERING)\(/gm;
import { gerarIfc, realIfc, textoIfc } from '../src/ifc.ts';
import { girar, quatEixo } from '../src/motor/matematica.ts';

const embutido = catalogoAtual();

// Os documentos de exemplo usam os perfis reais C100 e H5 42x112, que não estão no catálogo embutido
// (de exemplo). Os testes acrescentam esses dois, como faria um catalogo.json no servidor.
beforeAll(() => {
  definirCatalogo(
    {
      colunas: [...embutido.colunas, { id: 'C100', nome: 'C100', b: 100, d: 70, espessuras: [1.8, 2.25] }],
      longarinas: [...embutido.longarinas, { id: 'H5-42x112', nome: 'H5 42x112', h: 112, b: 42, espessuras: [1.5] }],
    },
    'testes',
  );
});

/** Projeto igual ao "Exemplo 01" dos documentos originais. */
function exemplo01(): RackConfig {
  const c = configPadrao();
  c.coluna.perfilId = 'C100';
  c.planos.forEach((p) => (p.longarinaId = 'H5-42x112'));
  c.projeto.cliente = 'VITRINE EMPREENDIMENTOS';
  c.projeto.data = '2026-11-05';
  c.checklist.peDireito = 12000;
  c.checklist.tunel = true;
  return normalizar(c);
}

describe('geometria', () => {
  it('monta blocos simples e duplos com corredores', () => {
    const g = geometria(configPadrao());
    expect(g.blocos.map((b) => b.dupla)).toEqual([false, true, true]);
    expect(g.fileiras).toHaveLength(5);
    expect(g.blocos.map((b) => b.comprimento)).toEqual([14500, 14500, 9700]);
    expect(g.comprimento).toBe(14500);
    // 1000 + 3150 + (2×1000+300) + 3150 + (2×1000+300)
    expect(g.larguraTotal).toBe(11900);
  });

  it('módulo especial muda a largura do vão e desloca os seguintes', () => {
    const c = configPadrao();
    definirTipoModulo(c, c.layout.blocos[0], 1, 'especial');
    const f = geometria(c).fileiras[0];
    expect(f.vaos[1]).toMatchObject({ tipo: 'especial', largura: 1150, paletes: 1 });
    expect(f.vaos[2].x).toBe(100 + 2300 + 100 + 1150 + 100);
    expect(f.comprimento).toBe(14500 - 1150);
  });
});

describe('pré-dimensionamento', () => {
  const h5 = () => perfilLongarina('H5-42x112'); // lido na hora do teste, depois que o catálogo de teste entra

  it('aprova a longarina do exemplo 01 e reprova com carga maior', () => {
    const ok = verificarLongarina(h5(), 1.5, 345, 2300, 2000);
    expect(ok.ok).toBe(true);
    expect(ok.aproveitamento).toBeGreaterThan(0.9);
    expect(verificarLongarina(h5(), 1.5, 345, 2300, 3200).ok).toBe(false);
  });

  it('a capacidade informada é coerente com o aproveitamento', () => {
    const r = verificarLongarina(h5(), 1.5, 345, 2300, 2000);
    expect(verificarLongarina(h5(), 1.5, 345, 2300, r.capacidade).ok).toBe(true);
    expect(verificarLongarina(h5(), 1.5, 345, 2300, r.capacidade + 20).ok).toBe(false);
  });

  it('sugere uma longarina que passa', () => {
    const c = configPadrao();
    c.planos[0].carga = 3200;
    Object.assign(c.planos[0], sugerirLongarina(c, 3200));
    expect(verificarPlano(c, c.planos[0]).ok).toBe(true);
  });

  it('exemplo 01 passa, com alerta só do topo da carga no pé-direito', () => {
    const v = verificar(exemplo01());
    expect(v.ok).toBe(true);
    expect(v.avisos).toHaveLength(1);
    expect(v.avisos[0].texto).toContain('pé-direito');
  });

  it('montante mais alto que o pé-direito reprova', () => {
    const c = configPadrao();
    c.checklist.peDireito = 9000;
    expect(verificar(c).ok).toBe(false);
  });

  it('túnel gera alerta de coluna e vão especial maior entra na verificação', () => {
    const c = configPadrao();
    definirTipoModulo(c, c.layout.blocos[0], 2, 'tunel');
    expect(verificar(c).avisos.some((a) => a.texto.includes('túnel'))).toBe(true);

    definirTipoModulo(c, c.layout.blocos[0], 3, 'especial');
    c.layout.blocos[0].especiais.find((e) => e.indice === 3)!.vao = 3200;
    expect(verificarPlano(c, c.planos[0]).ok).toBe(false);
  });
});

describe('comparativo de perfis', () => {
  it('capacidade cresce com a chapa e com o perfil', () => {
    const c = configPadrao();
    const [l100, l140] = [perfilLongarina('LC100'), perfilLongarina('LC140')];
    expect(capacidadeLongarina(c, l100, 2.0)).toBeGreaterThan(capacidadeLongarina(c, l100, 1.5));
    expect(capacidadeLongarina(c, l140, 1.5)).toBeGreaterThan(capacidadeLongarina(c, l100, 1.5));
    expect(capacidadeColuna(c, 'D', 3.0)).toBeGreaterThan(capacidadeColuna(c, 'A', 1.8));
    expect(pesoLongarinaM(l100, 1.5)).toBeCloseTo(3.46, 1);
    expect(pesoColunaM({ b: 100, d: 70 }, 2.0)).toBeCloseTo(3.77, 1);
  });

  it('a capacidade do comparativo é a mesma da verificação', () => {
    const c = configPadrao();
    expect(capacidadeColuna(c, c.coluna.perfilId, c.coluna.espessura)).toBe(verificar(c).coluna.capacidadeKg);
    expect(capacidadeLongarina(c, perfilLongarina(c.planos[0].longarinaId), c.planos[0].espessura)).toBe(verificar(c).planos[0].capacidade);
  });
});

describe('dimensionamento automático', () => {
  it('troca por opções que atendem e não mais pesadas que o necessário', () => {
    const c = configPadrao();
    c.planos.forEach((p) => (p.carga = 3000));
    c.planos[0].longarinaId = 'LC80';
    c.coluna.perfilId = 'A';
    c.coluna.espessura = 1.8;
    expect(verificar(c).ok).toBe(false);
    expect(dimensionarAutomatico(c)).toBe(true);
    expect(verificar(c).avisos.filter((a) => a.nivel === 'erro')).toEqual([]);
    // a opção escolhida para a longarina é a mais leve que passa
    const escolhida = pesoLongarinaM(perfilLongarina(c.planos[0].longarinaId), c.planos[0].espessura);
    for (const pl of catalogoAtual().longarinas)
      for (const esp of pl.espessuras) if (capacidadeLongarina(c, pl, esp) >= 3000) expect(pesoLongarinaM(pl, esp)).toBeGreaterThanOrEqual(escolhida - 1e-9);
  });

  it('avisa quando nada no catálogo atende', () => {
    const c = configPadrao();
    c.dimensoes.vao = 4000;
    c.planos.forEach((p) => (p.carga = 6000));
    expect(dimensionarAutomatico(c)).toBe(false);
  });
});

describe('corredores por bloco', () => {
  it('cada corredor pode ter sua largura; os demais usam o padrão', () => {
    const c = configPadrao();
    c.layout.blocos[0].corredorApos = 4000;
    const g = geometria(c);
    expect(g.blocos.map((b) => b.corredorApos)).toEqual([4000, 3150, 0]);
    expect(g.larguraTotal).toBe(11900 + 850);
    expect(dadosChecklist(c).campos.corredor).toBe('3.15 a 4.00');
  });
});

describe('propriedades de seção do catálogo', () => {
  it('valores informados substituem a estimativa pela geometria', () => {
    const original = catalogoAtual();
    try {
      const base = capacidadeLongarina(configPadrao(), perfilLongarina('LC120'), 1.5);
      definirCatalogo({ longarinas: [{ id: 'LC120', nome: 'Caixão 120x50', h: 120, b: 50, espessuras: [1.5], props: { '1.5': { ix: 1854000, wx: 30900, area: 600, lixo: -1 } } }] }, 'testes');
      const real = perfilLongarina('LC120');
      expect(real.props).toEqual({ '1.5': { ix: 1854000, wx: 30900, area: 600 } });
      // inércia e módulo dobrados em relação ao caixão estimado (927 mil mm⁴): capacidade dobra
      expect(capacidadeLongarina(configPadrao(), real, 1.5) / base).toBeCloseTo(2, 1);
      expect(pesoLongarinaM(real, 1.5)).toBeCloseTo(4.71, 2);
    } finally {
      definirCatalogo(original, 'testes');
    }
  });
});

describe('acessórios e orçamento', () => {
  it('conta protetores, guard rails e travamentos superiores do projeto padrão', () => {
    const c = configPadrao();
    const a = acessorios(c);
    // protetores: 7 (bloco simples, um lado) + 7+7 (duplo de 6) + 5+5 (duplo de 4)
    expect(a.protetores).toHaveLength(31);
    expect(a.guardRails).toHaveLength(6);
    // travamento superior nos quadros alinhados, um a cada 3 (pontas sempre): 3 entre os blocos 1-2 (de 7), 3 entre 2-3 (de 5)
    expect(a.travSuperiores).toHaveLength(6);
    expect(a.limitadores).toHaveLength(0);
    expect(a.telas).toHaveLength(0);
    const nomes = quantitativos(c).itens.map((i) => i.item);
    for (const n of ['Protetor de coluna', 'Guard rail', 'Travamento superior']) expect(nomes).toContain(n);
  });

  it('limitador de fundo e tela entram quando ligados', () => {
    const c = configPadrao();
    c.estrutura.limitadorFundo = true;
    c.checklist.tela = 'metalica';
    const a = acessorios(c);
    expect(a.limitadores).toHaveLength(26 * 6);
    // fundo dos blocos das pontas: (14,5 m + 9,7 m) × 10,8 m
    expect(a.telaM2).toBe(261);
    expect(quantitativos(c).itens.find((i) => i.item === 'Tela de fechamento')).toMatchObject({ quantidade: 261, unidade: 'm²' });
    c.checklist.telaM2 = 300;
    expect(quantitativos(c).itens.find((i) => i.item === 'Tela de fechamento')?.quantidade).toBe(300);
  });

  it('orçamento multiplica kg ou unidades pelo preço e ignora itens sem preço', () => {
    const c = configPadrao();
    expect(orcamento(c).total).toBe(0);
    c.precos.sapata = 10;
    c.precos.colunaKg = 2;
    const o = orcamento(c);
    const q = quantitativos(c);
    const coluna = q.itens.find((i) => i.item === 'Coluna')!;
    expect(o.linhas.find((l) => l.item === 'Sapata')).toMatchObject({ base: 62, unitario: 10, total: 620 });
    expect(o.linhas.find((l) => l.item === 'Coluna')!.unidade).toBe('kg');
    expect(o.total).toBeCloseTo(620 + coluna.pesoKg! * 2, 1);
  });
});

describe('níveis por bloco', () => {
  const comPicking = () => {
    const c = configPadrao();
    c.conjuntos = [{ id: 'pk', nome: 'Picking', planos: [1200, 2400, 3600].map((altura, i) => ({ id: `k${i}`, altura, carga: 800, longarinaId: 'LC80', espessura: 1.5, picking: true })) }];
    c.layout.blocos[2].conjuntoId = 'pk';
    return normalizar(c);
  };

  it('cada bloco usa o seu conjunto; os demais usam o padrão', () => {
    const c = comPicking();
    const q = quantitativos(c);
    // blocos 1 e 2: 18 módulos × 7 níveis de carga × 2; bloco 3 (picking): 8 módulos × 4 × 2
    expect(q.posicoesPalete).toBe(18 * 7 * 2 + 8 * 4 * 2);
    const longarinas = q.itens.filter((i) => i.item === 'Longarina');
    expect(longarinas.map((l) => l.quantidade)).toEqual([18 * 6 * 2, 8 * 3 * 2]);
    expect(longarinas[1].descricao).toContain('Caixão 80x50');
  });

  it('verifica cada conjunto em uso e identifica de qual vem o aviso', () => {
    const c = comPicking();
    expect(verificar(c).conjuntos.map((k) => k.nome)).toEqual(['Picking']);
    c.conjuntos[0].planos[0].carga = 3000;
    const v = verificar(c);
    expect(v.ok).toBe(false);
    expect(v.avisos.find((a) => a.nivel === 'erro')!.texto).toContain('[Picking]');
    expect(dimensionarAutomatico(c)).toBe(true);
    expect(verificar(c).ok).toBe(true);
  });

  it('a ficha ganha a tabela do conjunto e o projeto perde vínculos inválidos', () => {
    const c = comPicking();
    const linhas = linhasDimensionamento(c);
    expect(linhas.some((l) => l[0] === 'Níveis — Picking (bloco 3)')).toBe(true);
    expect(linhas.slice(-1)[0]).toEqual([3, 1200, 800, 'Caixão 80x50 #1,5mm', 'Sim']);
    c.conjuntos = [];
    expect(normalizar(c).layout.blocos.every((b) => !b.conjuntoId)).toBe(true);
  });
});

describe('quantitativos', () => {
  it('conta o projeto padrão', () => {
    const q = quantitativos(configPadrao());
    expect(q).toMatchObject({ fileiras: 5, modulosTotal: 26, posicoesPalete: 364, cargaTotal: 312000, tuneis: 0, especiais: 0 });
    expect(q.itens.find((i) => i.item === 'Longarina')?.quantidade).toBe(312);
    // quadros: (6+1) + 2×(6+1) + 2×(4+1) = 31
    expect(q.itens.find((i) => i.item === 'Quadro (lateral)')?.quantidade).toBe(31);
  });

  it('desconta túnel, especial e vão livre', () => {
    const c = configPadrao();
    c.layout.blocos[0].especiais = [{ indice: 0, tipo: 'especial', vao: 800, semCarga: true, obs: 'hidrante' }];
    c.layout.blocos[1].especiais = [
      { indice: 2, tipo: 'tunel', vao: 1150, semCarga: false, obs: '' },
      { indice: 4, tipo: 'especial', vao: 1150, semCarga: false, obs: 'pilar' },
    ];
    const q = quantitativos(c);
    expect(q).toMatchObject({ modulosTotal: 26, posicoesPalete: 324, cargaTotal: 280000, tuneis: 2, especiais: 3 });
    const longarinas = q.itens.filter((i) => i.item === 'Longarina');
    expect(longarinas.map((l) => l.quantidade)).toEqual([268, 24]);
    expect(longarinas[1].descricao).toContain('L 1150 mm');
  });
});

describe('documentos', () => {
  it('a ficha de dimensionamento reproduz a planilha do exemplo 01', () => {
    expect(linhasDimensionamento(exemplo01())).toEqual([
      ['Perfil da coluna', 'C100#1,80'],
      ['Qtd. Travamento Altura', '2 (nda < 5)'],
      [null, '0 (nda >= 5)'],
      ['Qtd. Distanciadores Altura', 3],
      ['Perfil da sapata', 'Sapata RD'],
      ['Perfil da travessa', 'CE#1,2'],
      ['Profundidade', 1000],
      ['Comprimento do plano', 2300],
      ['Altura do montante', 10800],
      ['Trav Superior', 'Sim'],
      ['Quantidade níveis', 6],
      ['Limitador de Fundo', 'Não'],
      [],
      ['Nível', 'Altura ', 'Carga plano', 'Perfil Longarina', 'Picking'],
      [1, 1755, 2000, 'H5 42x112 #1,5mm', 'Não'],
      [2, 1750, 2000, 'H5 42x112 #1,5mm', 'Não'],
      [3, 1750, 2000, 'H5 42x112 #1,5mm', 'Não'],
      [4, 1750, 2000, 'H5 42x112 #1,5mm', 'Não'],
      [5, 1750, 2000, 'H5 42x112 #1,5mm', 'Não'],
      [6, 1750, 2000, 'H5 42x112 #1,5mm', 'Não'],
    ]);
  });

  it('o xlsx gerado é um zip com a planilha preenchida', () => {
    const zip = deszipar(gerarDimensionamento(exemplo01()));
    const aba = bytesParaTexto(zip['xl/worksheets/sheet1.xml']);
    expect(aba).toContain('C100#1,80');
    expect(aba).toContain('<c r="B9"><v>10800</v></c>');
    expect(bytesParaTexto(zip['xl/workbook.xml'])).toContain('name="VITRINE EMPREENDIMENTOS"');
  });

  it('os dados do checklist reproduzem o exemplo 01', () => {
    const d = dadosChecklist(exemplo01());
    expect(d.campos).toMatchObject({
      cliente: 'VITRINE EMPREENDIMENTOS',
      data: '05/11/2026',
      palLargura: '1.00',
      palAltura: '1.50',
      palProfundidade: '1.20',
      niveis: '1+6',
      peDireito: '12.00',
      corredor: '3.15',
    });
    expect(d.campos.palPeso.replace(/\D/g, '')).toBe('1000');
    //            ultrapassa   planta      guard rail  túnel       pintado galv.  nylon  metál. não
    expect(d.caixas).toEqual([false, true, true, false, true, false, true, false, true, false, false, false, true]);
  });

  it('o docx gerado preenche todos os campos e escapa caracteres especiais', () => {
    const c = exemplo01();
    c.projeto.cliente = 'R & F <teste>';
    c.checklist.acessorios = 'linha 1\nlinha 2';
    const doc = bytesParaTexto(deszipar(gerarChecklist(c))['word/document.xml']);
    expect(doc).not.toContain('{{');
    expect(doc).toContain('R &amp; F &lt;teste&gt;');
    expect(doc).toContain('linha 1</w:t><w:br/><w:t xml:space="preserve">linha 2');
    expect(doc.match(/<w14:checked w14:val="1"\/>/g)).toHaveLength(6);
  });

  it('o checklist sai sem a marca da empresa de origem do modelo', () => {
    const zip = deszipar(gerarChecklist(exemplo01()));
    const nomes = Object.keys(zip);
    expect(nomes.some((n) => n.startsWith('word/media/'))).toBe(false);
    expect(nomes).not.toContain('docProps/thumbnail.emf');
    const tudo = nomes.filter((n) => /\.(xml|rels)$/.test(n)).map((n) => bytesParaTexto(zip[n])).join('\n');
    expect(tudo).not.toMatch(/aguia|águia|3220-2666|Flavio Carvalho/i);
    expect(bytesParaTexto(zip['word/header1.xml'])).not.toContain('<w:drawing>');
    // o título do cabeçalho continua
    expect(bytesParaTexto(zip['word/header1.xml'])).toContain('CHECK LIST');
    // nenhuma ligação aponta para arquivo que não existe mais
    for (const rels of nomes.filter((n) => n.endsWith('.rels'))) {
      const base = rels.replace(/_rels\/[^/]+$/, '');
      for (const m of bytesParaTexto(zip[rels]).matchAll(/Target="([^"]+)"(?![^>]*TargetMode="External")/g)) {
        if (/^https?:/.test(m[1])) continue;
        const alvo = (m[1].startsWith('/') ? m[1].slice(1) : base + m[1]).replace(/[^/]+\/\.\.\//g, '');
        expect(nomes, `${rels} -> ${m[1]}`).toContain(alvo);
      }
    }
  });

  it('túnel no projeto marca o checklist mesmo sem a opção manual', () => {
    const c = configPadrao();
    c.checklist.tunel = false;
    expect(dadosChecklist(c).caixas.slice(6, 8)).toEqual([false, true]);
    definirTipoModulo(c, c.layout.blocos[0], 0, 'tunel');
    expect(dadosChecklist(c).caixas.slice(6, 8)).toEqual([true, false]);
    expect(linhasDimensionamento(c).slice(-1)[0]).toEqual([1, 1, 'Túnel', 2300, 'Altura livre 4500']);
  });
});

describe('projetos salvos', () => {
  const armazemFalso = () => {
    const dados = new Map<string, string>();
    return { getItem: (k: string) => dados.get(k) ?? null, setItem: (k: string, v: string) => void dados.set(k, v) };
  };

  it('cria, atualiza no mesmo id e exclui', () => {
    const a = armazemFalso();
    const c = configPadrao();
    c.projeto.nome = 'Primeiro';
    const id = guardarProjeto(c, null, a)!;
    c.projeto.nome = 'Primeiro revisado';
    expect(guardarProjeto(c, id, a)).toBe(id);
    const outro = guardarProjeto(configPadrao(), null, a)!;
    expect(listarProjetos(a).map((p) => p.nome)).toEqual(['Novo projeto', 'Primeiro revisado']);
    excluirProjeto(outro, a);
    expect(listarProjetos(a)).toHaveLength(1);
    expect(listarProjetos(a)[0].cfg.projeto.nome).toBe('Primeiro revisado');
  });

  it('lista corrompida vira lista vazia', () => {
    const a = armazemFalso();
    a.setItem('rack-configurador:projetos', '{isso não é json');
    expect(listarProjetos(a)).toEqual([]);
  });
});

describe('modelo', () => {
  it('saneia entrada inválida', () => {
    const c = normalizar({ dimensoes: { altura: 'abc', vao: 99999 }, planos: [{ altura: -5, carga: 1e9 }], cores: { coluna: 'vermelho' } });
    expect(c.dimensoes.altura).toBe(10800);
    expect(c.dimensoes.vao).toBe(4000);
    expect(c.planos).toHaveLength(1);
    expect(c.planos[0]).toMatchObject({ altura: 200, carga: 6000 });
    expect(c.cores.coluna).toBe('#1f4fa3');
    expect(normalizar(null).layout.blocos.length).toBeGreaterThan(0);
  });

  it('converte o formato antigo de layout (versão 1)', () => {
    const c = normalizar({ layout: { modulos: 4, blocos: 2, tipo: 'dupla', corredor: 3000, espacador: 300 } });
    expect(c.layout.blocos.map((b) => [b.tipo, b.modulos, b.especiais.length])).toEqual([
      ['dupla', 4, 0],
      ['dupla', 4, 0],
    ]);
  });

  it('descarta módulos especiais fora do bloco ou repetidos', () => {
    const c = normalizar({ layout: { blocos: [{ tipo: 'simples', modulos: 3, especiais: [{ indice: 1, tipo: 'tunel' }, { indice: 1, tipo: 'especial' }, { indice: 9, tipo: 'tunel' }] }] } });
    expect(c.layout.blocos[0].especiais.map((e) => [e.indice, e.tipo])).toEqual([[1, 'tunel']]);
  });
});

describe('calculador de módulos', () => {
  it('área padrão de 40 × 25 m', () => {
    const r = calcularLayout(configPadrao())!;
    expect(r).toMatchObject({ orientacao: 'largura', fileiras: 14, modulosPorFileira: 10, modulosTotal: 140, sobraFileira: 300, sobraTransversal: 1550 });
    expect(r.blocos.map((b) => b.tipo[0]).join('')).toBe('sdddddds');
  });

  it('respeita a orientação pedida e devolve null quando não cabe', () => {
    const c = configPadrao();
    c.galpao.orientacao = 'comprimento';
    expect(calcularLayout(c)!.orientacao).toBe('comprimento');
    c.galpao.comprimento = 3000;
    c.galpao.largura = 3000;
    c.galpao.recuo = 1400;
    expect(calcularLayout(c)).toBeNull();
  });

  it('o arranjo calculado cabe na área', () => {
    const c = configPadrao();
    const r = calcularLayout(c)!;
    const g = geometria({ ...c, layout: { ...c.layout, blocos: r.blocos.map((b, i) => ({ id: `t${i}`, ...b, especiais: [], corredorApos: null })) } });
    const util = (v: number) => v - 2 * c.galpao.recuo;
    expect(g.comprimento).toBeLessThanOrEqual(util(c.galpao.largura));
    expect(g.larguraTotal).toBeLessThanOrEqual(util(c.galpao.comprimento));
  });
});

describe('obstáculos e DXF no calculador', () => {
  it('módulos que encostam em um obstáculo viram vão livre', () => {
    const c = configPadrao();
    c.galpao.orientacao = 'comprimento';
    const sem = calcularLayout(c)!;
    expect(sem.modulosLivres).toBe(0);
    // pilar de 400 × 400 mm no meio do primeiro módulo da primeira fileira (simples, encostada na parede)
    c.galpao.obstaculos = [{ x: c.galpao.recuo + 1000, y: c.galpao.recuo + 300, w: 400, h: 400 }];
    const com = calcularLayout(c)!;
    expect(com.modulosTotal).toBe(sem.modulosTotal);
    expect(com.modulosLivres).toBe(1);
    expect(com.blocos[0].especiais).toEqual([{ indice: 0, tipo: 'especial', vao: 2300, semCarga: true, obs: 'Obstáculo na planta' }]);
    expect(com.blocos.slice(1).every((b) => b.especiais.length === 0)).toBe(true);
  });

  it('lê linhas e polilinhas de um DXF e informa a escala do desenho', () => {
    const dxf = ['0', 'SECTION', '2', 'ENTITIES', '0', 'LINE', '8', '0', '10', '0', '20', '0', '11', '40000', '21', '0', '0', 'LWPOLYLINE', '90', '3', '70', '1', '10', '0', '20', '0', '10', '40000', '20', '25000', '10', '0', '20', '25000', '0', 'ENDSEC', '0', 'EOF'].join('\n');
    const r = lerDxf(dxf)!;
    expect(r.entidades).toBe(2);
    expect(r.w / r.h).toBeCloseTo(40000 / 25000, 1);
    // 40 000 unidades de desenho ocupam a largura útil da imagem
    expect(r.pxPorUnidade * 40000).toBeCloseTo(r.w - 2 * r.margem, 0);
    expect(lerDxf('isto não é um dxf')).toBeNull();
  });
});

describe('link compartilhável', () => {
  it('codifica e decodifica o projeto sem perdas', () => {
    const c = exemplo01();
    c.projeto.nome = 'Ação — nº 1 / ç';
    const codigo = codificarProjeto(c);
    expect(codigo).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodificarProjeto(codigo)).toEqual(c);
    expect(projetoDoEndereco(`#p=${codigo}`)).toEqual(c);
  });

  it('ignora endereços sem projeto ou corrompidos', () => {
    expect(projetoDoEndereco('')).toBeNull();
    expect(projetoDoEndereco('#outra-coisa')).toBeNull();
    expect(decodificarProjeto('isto-nao-e-um-projeto')).toBeNull();
  });
});

describe('catálogo externo', () => {
  it('troca listas válidas, ignora itens malformados e mantém o projeto consistente', () => {
    const original = catalogoAtual();
    try {
      const trocadas = definirCatalogo({
        longarinas: [{ id: 'X1', nome: 'Perfil X1', h: 130, b: 50, espessuras: [2.0, 1.5] }, { id: 'ruim', h: -1 }],
        sapatas: ['Sapata Y', '', 42],
        colunas: 'não é lista',
      });
      expect(trocadas).toEqual(['longarinas', 'sapatas']);
      expect(catalogoAtual().longarinas).toEqual([{ id: 'X1', nome: 'Perfil X1', h: 130, b: 50, espessuras: [1.5, 2.0] }]);
      expect(catalogoAtual().sapatas).toEqual(['Sapata Y']);
      expect(catalogoAtual().colunas).toEqual(original.colunas);

      // um projeto salvo com perfis que saíram do catálogo cai em itens válidos
      const c = normalizar(configPadrao());
      expect(c.planos.every((p) => p.longarinaId === 'X1' && p.espessura === 1.5)).toBe(true);
      expect(verificar(c).planos).toHaveLength(c.planos.length);
    } finally {
      definirCatalogo(original, 'embutido (ilustrativo)');
    }
    expect(normalizar(configPadrao()).planos[0].longarinaId).toBe('LC120');
  });

  it('o catálogo embutido tem as colunas A a D e nenhuma longarina H5', () => {
    expect(embutido.colunas.map((p) => p.id)).toEqual(['A', 'B', 'C', 'D']);
    expect(embutido.longarinas.some((p) => p.id.startsWith('H5'))).toBe(false);
    expect(configPadrao().coluna.perfilId).toBe('B');
  });

  it('projeto salvo com perfil antigo passa para o equivalente atual', () => {
    const original = catalogoAtual();
    try {
      definirCatalogo(embutido, 'embutido');
      const c = normalizar({ coluna: { perfilId: 'C120', espessura: 2.65 }, planos: [{ altura: 1500, carga: 1000, longarinaId: 'H5-50x122', espessura: 1.5 }] });
      expect(c.coluna).toMatchObject({ perfilId: 'C', espessura: 2.65 });
      expect(c.planos[0]).toMatchObject({ longarinaId: 'LC120', espessura: 1.5 });
    } finally {
      definirCatalogo(original, 'testes');
    }
  });
});

describe('cenário do galpão', () => {
  it('cabe a estrutura, o picking e as docas, ampliando o galpão se preciso', () => {
    const c = configPadrao();
    c.galpao.comprimento = 10000;
    c.galpao.largura = 10000;
    const cen = cenario(c);
    expect(cen.ampliado).toBe(true);
    for (const b of cen.blocos) {
      expect(b.x0).toBeGreaterThanOrEqual(cen.interno.x0);
      expect(b.x1).toBeLessThanOrEqual(cen.interno.x1);
      expect(b.z0).toBeGreaterThanOrEqual(cen.interno.z0);
      expect(b.z1).toBeLessThanOrEqual(cen.interno.z1);
    }
    expect(cen.docas).toHaveLength(c.cenario.docas);
    expect(cen.zonas.map((z) => z.tipo)).toEqual(['picking', 'recebimento', 'expedicao']);
  });

  it('pilares de dentro não caem em cima da estrutura nem das estantes', () => {
    const c = configPadrao();
    aplicarModeloGalpao(c, 'cd');
    const cen = cenario(c);
    expect(cen.ampliado).toBe(false);
    const dentro = (p: { x: number; z: number }, r: { x0: number; z0: number; x1: number; z1: number }) => p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1;
    for (const p of cen.pilares) {
      for (const b of cen.blocos) expect(dentro(p, b)).toBe(false);
      for (const e of cen.estantes) expect(dentro(p, e)).toBe(false);
    }
    expect(cen.estantes.length).toBeGreaterThan(0);
  });

  it('docas no fundo ficam do outro lado da estrutura', () => {
    const c = configPadrao();
    c.cenario.ladoDocas = 'fundo';
    const cen = cenario(c);
    const zMinEstrutura = Math.min(...cen.blocos.map((b) => b.z0));
    for (const d of cen.docas) expect(d.z).toBeLessThan(zMinEstrutura);
    expect(cen.docas[0].lado).toBe(-1);
  });

  it('o modelo pronto ajusta o pé-direito à altura da estrutura', () => {
    const c = configPadrao();
    c.dimensoes.altura = 13000;
    aplicarModeloGalpao(c, 'pequeno');
    expect(c.checklist.peDireito).toBe(14000);
    expect(c.cenario.modelo).toBe('pequeno');
  });

  it('projetos antigos ganham cenário e tipo de carga padrão', () => {
    const antigo = JSON.parse(JSON.stringify(configPadrao()));
    delete antigo.cenario;
    delete antigo.palete.tipoCarga;
    delete antigo.palete.ocupacao;
    const n = normalizar(antigo);
    expect(n.cenario.galpao).toBe(true);
    expect(n.palete.tipoCarga).toBe('caixas');
    expect(normalizar({ ...antigo, palete: { ...antigo.palete, tipoCarga: 'foguete', ocupacao: 300 } }).palete).toMatchObject({ tipoCarga: 'caixas', ocupacao: 100 });
  });
});

describe('cargas no 3D', () => {
  it('cada tipo de carga gera peças dentro do palete e abaixo da altura da carga', () => {
    for (const tipo of ['caixa', 'caixas', 'sacaria', 'tambores', 'ibc', 'bobinas'] as const) {
      const pecas = pecasCarga(tipo, 1000, 1200, 144, 1500, 0xc9a877, true, 42);
      expect(pecas.length, tipo).toBeGreaterThan(0);
      for (const p of pecas) {
        expect(p.y + p.sy / 2, tipo).toBeLessThanOrEqual(1500 + 60);
        expect(p.y - p.sy / 2, tipo).toBeGreaterThanOrEqual(144 - 1);
        const meiaX = (p.deitadoX ? p.sy : p.sx) / 2;
        expect(Math.abs(p.x) + meiaX, tipo).toBeLessThanOrEqual(500 + 20);
      }
    }
  });

  it('o sorteio é estável e o misto varia entre posições', () => {
    expect(sorteio(1, 2, 3)).toBe(sorteio(1, 2, 3));
    const tipos = new Set(Array.from({ length: 200 }, (_, i) => tipoDaPosicao('misto', i)));
    expect(tipos.size).toBeGreaterThan(3);
    expect(pecasPalete(1000, 1200, 144, true, 1)).toHaveLength(20);
    expect(pecasPalete(1000, 1200, 144, false, 1)).toHaveLength(4);
  });
});

describe('troca de carga por módulo e nível', () => {
  it('a troca mais específica vale e o alcance limpa o que cobre', () => {
    const c = configPadrao();
    const [b0, b1] = c.layout.blocos;
    const n1 = c.planos[0].id;
    const n2 = c.planos[1].id;
    trocarCarga(c, 'bloco', b0.id, 0, n1, 'tambores');
    trocarCarga(c, 'nivelBloco', b0.id, 0, n2, 'sacaria');
    trocarCarga(c, 'modulo', b0.id, 3, n1, 'ibc');
    trocarCarga(c, 'posicao', b0.id, 3, n2, 'vazio');
    expect(cargaDaPosicao(c, b0.id, 0, n1)).toBe('tambores'); // bloco
    expect(cargaDaPosicao(c, b0.id, 0, n2)).toBe('sacaria'); // nível no bloco vence bloco
    expect(cargaDaPosicao(c, b0.id, 3, n2)).toBe('vazio'); // posição vence tudo
    expect(cargaDaPosicao(c, b0.id, 3, 'piso')).toBe('ibc'); // módulo vence nível e bloco
    expect(cargaDaPosicao(c, b1.id, 0, n1)).toBe(c.palete.tipoCarga); // outro bloco: padrão
    // aplicar no bloco inteiro desfaz as trocas mais específicas dele
    trocarCarga(c, 'bloco', b0.id, 0, n1, 'bobinas');
    expect(c.palete.trocas).toHaveLength(1);
    expect(cargaDaPosicao(c, b0.id, 3, n2)).toBe('bobinas');
    // projeto todo: muda o padrão e zera as trocas
    trocarCarga(c, 'projeto', b0.id, 0, n1, 'misto');
    expect(c.palete.trocas).toHaveLength(0);
    expect(c.palete.tipoCarga).toBe('misto');
  });

  it('trocas de bloco, módulo ou nível que não existem mais caem ao abrir o projeto', () => {
    const c = configPadrao();
    const b = c.layout.blocos[2];
    c.palete.trocas = [
      { blocoId: b.id, mod: 1, nivel: 'piso', tipo: 'ibc' },
      { blocoId: b.id, mod: 99, nivel: null, tipo: 'ibc' },
      { blocoId: 'sumiu', mod: null, nivel: null, tipo: 'ibc' },
      { blocoId: b.id, mod: null, nivel: 'nivel-apagado', tipo: 'ibc' },
    ];
    expect(normalizar(c).palete.trocas).toEqual([{ blocoId: b.id, mod: 1, nivel: 'piso', tipo: 'ibc' }]);
  });

  it('lista os níveis do módulo com o nome da tela; o túnel perde os de baixo', () => {
    const c = configPadrao();
    expect(niveisDoModulo(c, 0, 0).map((n) => n.nome)).toEqual(['Piso', 'Nível 1', 'Nível 2', 'Nível 3', 'Nível 4', 'Nível 5', 'Nível 6']);
    definirTipoModulo(c, c.layout.blocos[0], 0, 'tunel');
    const tunel = niveisDoModulo(c, 0, 0);
    expect(tunel[0].nome).not.toBe('Piso');
    expect(tunel.every((n) => n.altura >= c.layout.alturaTunel)).toBe(true);
  });
});

describe('simulação da operação', () => {
  const rodar = (c: RackConfig, segundos: number, semente = 3) => {
    const sim = new Simulacao(c, semente);
    while (sim.tempo < segundos) sim.passo(0.5);
    return sim;
  };

  it('com galpão: caminhões são atendidos e as empilhadeiras movimentam paletes', () => {
    const sim = rodar(configPadrao(), 2 * 3600);
    const ind = sim.indicadores();
    expect(ind.caminhoesAtendidos).toBeGreaterThan(5);
    expect(ind.movimentos).toBeGreaterThan(50);
    expect(ind.recebidos).toBeGreaterThan(0);
    expect(ind.expedidos).toBeGreaterThan(0);
    expect(ind.docasEmUso).toBeLessThanOrEqual(ind.docas);
    expect(ind.ocupacao).toBeGreaterThan(0.3);
    expect(ind.ocupacao).toBeLessThanOrEqual(1);
    for (const a of sim.agentes) expect(Number.isFinite(a.x + a.z + a.giro + a.garfo), a.tipo).toBe(true);
  });

  it('as pessoas e empilhadeiras não saem do galpão', () => {
    const c = configPadrao();
    const cen = cenario(c);
    const sim = new Simulacao(c, 5);
    const r = cen.interno;
    for (let i = 0; i < 4000; i++) {
      sim.passo(0.5);
      for (const a of sim.agentes) {
        if (a.tipo === 'caminhao') continue;
        // a contrabalançada entra na carreta pela doca: até 10 m além da parede das docas
        const folga = a.tipo === 'contrabalancada' ? 10 : 0.5;
        expect(a.x * 1000, a.tipo).toBeGreaterThanOrEqual(r.x0 - 500);
        expect(a.x * 1000, a.tipo).toBeLessThanOrEqual(r.x1 + 500);
        expect(a.z * 1000, a.tipo).toBeGreaterThanOrEqual(r.z0 - 500);
        expect(a.z * 1000, a.tipo).toBeLessThanOrEqual(r.z1 + folga * 1000);
      }
    }
  });

  it('sem galpão só reorganiza o estoque: nenhum palete some nem aparece', () => {
    const c = configPadrao();
    c.cenario.galpao = false;
    const sim = new Simulacao(c, 9);
    const total = () => [...sim.estadoDasVagas().values()].filter((t) => t !== 'vazio').length + sim.agentes.filter((a) => a.carga).length;
    const inicio = total();
    for (let i = 0; i < 3000; i++) {
      sim.passo(0.5);
      expect(total()).toBe(inicio);
    }
    expect(sim.indicadores().movimentos).toBeGreaterThan(10);
    expect(sim.agentes.some((a) => a.tipo === 'caminhao')).toBe(false);
  });

  it('trânsito: empilhadeiras e pessoas quase nunca ficam uma dentro da outra', () => {
    const c = configPadrao();
    aplicarModeloGalpao(c, 'cd');
    const sim = new Simulacao(c, 3);
    let amostras = 0;
    let perto = 0;
    while (sim.tempo < 3600) {
      sim.passo(0.5);
      const ag = sim.agentes.filter((a) => a.tipo !== 'caminhao');
      for (let i = 0; i < ag.length; i++)
        for (let j = i + 1; j < ag.length; j++) {
          amostras++;
          const lim = ag[i].tipo === 'pessoa' && ag[j].tipo === 'pessoa' ? 0.4 : 0.9;
          if (Math.hypot(ag[i].x - ag[j].x, ag[i].z - ag[j].z) < lim) perto++;
        }
    }
    // sem a regra de trânsito passava de 0,35% das amostras; com ela fica perto de 0,07%
    expect(perto / amostras).toBeLessThan(0.0015);
    expect(sim.indicadores().movimentos).toBeGreaterThan(100);
    // mapa de calor: células com circulação acumulada
    const calor = sim.mapaDeCalor();
    expect(calor.celulas.length).toBeGreaterThan(50);
    expect(calor.max).toBeGreaterThan(0);
  });

  it('é determinística: mesma semente, mesmo resultado; uma doca só também funciona', () => {
    expect(rodar(configPadrao(), 1800, 11).indicadores()).toEqual(rodar(configPadrao(), 1800, 11).indicadores());
    const c = configPadrao();
    c.cenario.docas = 1;
    const ind = rodar(c, 2 * 3600).indicadores();
    expect(ind.caminhoesAtendidos).toBeGreaterThan(3);
    expect(ind.expedidos).toBeGreaterThan(0);
  });
});

describe('proposta comercial', () => {
  const empresa = { ...EMPRESA_VAZIA, nome: 'Empresa Teste', responsavel: 'Fulano', cargo: 'Comercial' };

  it('soma itens, extras e desconto; itens sem preço saem com traço', () => {
    const c = configPadrao();
    c.precos.colunaKg = 10;
    c.proposta.extras = [{ descricao: 'Frete', valor: 1000 }];
    c.proposta.desconto = 10;
    const t = totaisProposta(c);
    const coluna = t.itens.find((i) => i.item === 'Coluna')!;
    expect(t.subtotal).toBeCloseTo(coluna.total + 1000 + t.itens.filter((i) => i.item !== 'Coluna').reduce((s, i) => s + i.total, 0), 2);
    expect(t.total).toBeCloseTo(t.subtotal * 0.9, 2);
    const doc = conteudoProposta(c, empresa);
    const tabelaInv = doc.blocos.find((b) => b.tipo === 'tabela' && b.cabecalho[0] === 'Item');
    expect(tabelaInv && tabelaInv.tipo === 'tabela' && tabelaInv.linhas.some((l) => l[3] === '—')).toBe(true);
    expect(tabelaInv && tabelaInv.tipo === 'tabela' && tabelaInv.totais.map(([k]) => k)).toEqual(['Subtotal', 'Desconto (10%)', 'Total']);
  });

  it('sem nenhum preço o total fica "a definir"; validade conta da data do projeto', () => {
    const c = configPadrao();
    for (const k of Object.keys(c.precos) as (keyof typeof c.precos)[]) c.precos[k] = 0;
    c.projeto.data = '2026-11-25';
    c.proposta.validadeDias = 10;
    const doc = conteudoProposta(c, empresa);
    const tab = doc.blocos.find((b) => b.tipo === 'tabela' && b.cabecalho[0] === 'Item');
    expect(tab && tab.tipo === 'tabela' && tab.totais).toEqual([['Total', 'a definir']]);
    expect(doc.capa.some(([k, v]) => k === 'Validade' && v === '05/12/2026')).toBe(true);
    expect(numeroProposta(c)).toBe('PC-20261125');
  });

  it('o .docx é um ZIP com documento, estilos, rodapé e as imagens', () => {
    const c = configPadrao();
    c.projeto.cliente = 'Cliente & Filhos <Ltda>';
    // PNG mínimo de 2×1 px
    const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 2, 0, 0, 0, 1, 8, 2, 0, 0, 0]);
    const zip = deszipar(gerarPropostaDocx(conteudoProposta(c, empresa), { galpao: png, planta: png, implantacao: png }, png));
    const nomes = Object.keys(zip);
    for (const n of ['[Content_Types].xml', 'word/document.xml', 'word/styles.xml', 'word/footer1.xml', 'word/_rels/document.xml.rels']) expect(nomes).toContain(n);
    // 3D, vista de cima, implantação no galpão e a logo
    expect(nomes.filter((n) => n.startsWith('word/media/'))).toHaveLength(4);
    const doc = bytesParaTexto(zip['word/document.xml']);
    expect(doc).toContain('Cliente &amp; Filhos &lt;Ltda&gt;');
    expect(doc).toContain('Proposta comercial nº');
    // toda imagem citada no documento tem relação declarada
    const rels = bytesParaTexto(zip['word/_rels/document.xml.rels']);
    for (const m of doc.matchAll(/r:embed="([^"]+)"/g)) expect(rels).toContain(`Id="${m[1]}"`);
    expect(tamanhoImagem(png)).toEqual({ w: 2, h: 1, tipo: 'png' });
  });

  it('dados da empresa: só aceita logo PNG/JPEG e cor válida', () => {
    const e = normalizarEmpresa({ nome: 'X', logo: 'data:image/gif;base64,AAAA', cor: 'vermelho' });
    expect(e.logo).toBe('');
    expect(e.cor).toBe(EMPRESA_VAZIA.cor);
    expect(normalizarEmpresa({ logo: 'data:image/png;base64,iVBORw0KGgo=' }).logo).toBe('data:image/png;base64,iVBORw0KGgo=');
    const n = normalizar({ ...configPadrao(), proposta: { desconto: 500, montagem: 'talvez', extras: [{ descricao: 'Frete', valor: -3 }] } });
    expect(n.proposta).toMatchObject({ desconto: 100, montagem: 'inclusa', extras: [{ descricao: 'Frete', valor: 0 }] });
  });
});

describe('modo rápido: montagem automática', () => {
  it('cabe nos modelos de galpão sem ampliar o prédio e a estrutura passa', () => {
    for (const id of ['pequeno', 'medio', 'cd'] as const) {
      const c = configPadrao();
      aplicarModeloGalpao(c, id, false);
      const r = montarArmazem(c);
      expect(cenario(c).ampliado, id).toBe(false);
      expect(r.ok, id).toBe(true);
      expect(r.posicoes, id).toBeGreaterThan(0);
      // o topo da carga do último nível fica abaixo do pé-direito
      expect(c.planos[c.planos.length - 1].altura + c.palete.alturaCarga, id).toBeLessThanOrEqual(c.checklist.peDireito - 400);
      expect(c.dimensoes.altura, id).toBeLessThanOrEqual(c.checklist.peDireito);
    }
  });

  it('com um número de posições, chega perto sem ficar abaixo; galpão pequeno demais avisa', () => {
    const c = configPadrao();
    aplicarModeloGalpao(c, 'medio', false);
    c.rapido.objetivo = 'posicoes';
    c.rapido.posicoes = 300;
    const r = montarArmazem(c);
    expect(r.posicoes).toBeGreaterThanOrEqual(300);
    expect(r.posicoes).toBeLessThan(450);
    const p = configPadrao();
    aplicarModeloGalpao(p, 'pequeno', false);
    p.rapido.objetivo = 'posicoes';
    p.rapido.posicoes = 50000;
    expect(montarArmazem(p).avisos.join(' ')).toContain('menos que as');
  });

  it('palete, altura e peso definem vão, profundidade, níveis e carga', () => {
    const c = configPadrao();
    c.palete.largura = 800;
    c.palete.profundidade = 1200;
    c.palete.alturaCarga = 1000;
    c.checklist.peDireito = 8000;
    c.rapido.pesoPalete = 800;
    montarArmazem(c);
    expect(c.dimensoes.vao).toBe(1900); // 2 × 800 + 3 × 100
    expect(c.dimensoes.profundidade).toBe(1000);
    // topo da carga do 5º nível: 6500 + 1000 = 7500, abaixo de 8000 − 400
    expect(niveisPeloPeDireito(c)).toEqual([1300, 2600, 3900, 5200, 6500]);
    expect(c.planos.every((pl) => pl.carga === 1600)).toBe(true);
  });
});

describe('endereçamento (rua-prédio-nível-apartamento)', () => {
  it('um endereço único para cada posição de palete, ímpares de um lado da rua e pares do outro', () => {
    const c = configPadrao();
    const { ruas, enderecos } = enderecamento(c);
    expect(enderecos.length).toBe(quantitativos(c).posicoesPalete);
    expect(new Set(enderecos.map((e) => e.codigo)).size).toBe(enderecos.length);
    expect(ruas.length).toBeGreaterThan(0);
    for (const r of ruas) {
      const daRua = enderecos.filter((e) => e.rua === r.numero);
      expect(daRua.length).toBeGreaterThan(0);
      // cada lado da rua é uma fileira só
      const fileirasImpares = new Set(daRua.filter((e) => e.predio % 2 === 1).map((e) => e.fileira));
      const fileirasPares = new Set(daRua.filter((e) => e.predio % 2 === 0).map((e) => e.fileira));
      expect(fileirasImpares.size).toBeLessThanOrEqual(1);
      expect(fileirasPares.size).toBeLessThanOrEqual(1);
    }
    expect(enderecos[0].codigo).toMatch(/^01-00[12]-1-1$/);
  });

  it('CSV com cabeçalho e uma linha por endereço', () => {
    const c = configPadrao();
    const linhas = enderecosCsv(c).trim().split('\r\n');
    expect(linhas[0]).toContain('Endereço;Rua;Prédio');
    expect(linhas.length - 1).toBe(quantitativos(c).posicoesPalete);
  });
});

describe('modo rápido: picking ligado remonta a estrutura, não aumenta o galpão', () => {
  it('com "o máximo que couber", ligar o picking tira posições e o prédio fica do mesmo tamanho', () => {
    const c = configPadrao();
    aplicarModeloGalpao(c, 'medio', false);
    c.rapido.objetivo = 'encher';
    c.cenario.picking = false;
    const sem = montarArmazem(c).posicoes;
    const medidas = { ...c.galpao };
    c.cenario.picking = true;
    const com = montarArmazem(c).posicoes;
    expect(com).toBeLessThan(sem);
    expect(com).toBeGreaterThan(0);
    expect(c.galpao.comprimento).toBe(medidas.comprimento);
    expect(c.galpao.largura).toBe(medidas.largura);
    expect(cenario(c).ampliado).toBe(false);
  });
});

describe('modo completo: encaixar a estrutura no galpão', () => {
  it('estrutura grande demais: refaz blocos e módulos sem mexer em vão, níveis e perfis', () => {
    const c = configPadrao();
    c.cenario.galpao = true;
    c.cenario.picking = true;
    c.galpao.comprimento = 22000;
    c.galpao.largura = 20000;
    expect(cenario(c).ampliado).toBe(true);
    const vao = c.dimensoes.vao;
    const planos = JSON.stringify(c.planos);
    expect(encaixarNoGalpao(c)).toBe(true);
    expect(cenario(c).ampliado).toBe(false);
    expect(c.dimensoes.vao).toBe(vao);
    expect(JSON.stringify(c.planos)).toBe(planos);
    expect(c.galpao.comprimento).toBe(22000);
    expect(quantitativos(c).posicoesPalete).toBeGreaterThan(0);
  });
});

describe('planta do galpão (modo rápido)', () => {
  it('desenha uma fileira por fileira da estrutura e gira o prédio quando as fileiras vão na largura', () => {
    const c = configPadrao();
    aplicarModeloGalpao(c, 'medio', false);
    c.rapido.arranjo = 'comprimento';
    montarArmazem(c);
    const svg = svgPlantaGalpao(c);
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg.split('class="p-fileira"').length - 1).toBe(quantitativos(c).fileiras);
    expect(svg).toContain('p-doca');
    expect(fileirasNaLargura(c)).toBe(false);
    const l = configPadrao();
    aplicarModeloGalpao(l, 'medio', false);
    l.rapido.arranjo = 'largura';
    expect(montarArmazem(l).posicoes).toBeGreaterThan(0);
    expect(fileirasNaLargura(l)).toBe(true);
    expect(cenario(l).ampliado).toBe(false);
  });

  it('"o que couber mais" fica com o arranjo de mais posições', () => {
    const pos = (a: 'auto' | 'comprimento' | 'largura') => {
      const c = configPadrao();
      aplicarModeloGalpao(c, 'cd', false);
      c.rapido.arranjo = a;
      return montarArmazem(c).posicoes;
    };
    expect(pos('auto')).toBe(Math.max(pos('comprimento'), pos('largura')));
  });
});

describe('comparar projetos salvos', () => {
  it('mostra os indicadores de cada projeto e destaca o melhor de cada linha', () => {
    const a = configPadrao();
    const b = configPadrao();
    b.layout.blocos.forEach((x) => (x.modulos += 4));
    const linhas = compararProjetos([a, b]);
    const pos = linhas.find((l) => l.rotulo === 'Posições-palete')!;
    expect(pos.valores).toHaveLength(2);
    expect(pos.melhor).toBe(1);
    const aco = linhas.find((l) => l.rotulo === 'Aço estimado (kg)')!;
    expect(aco.melhor).toBe(0);
    // empate: sem destaque
    expect(compararProjetos([a, structuredClone(a)]).find((l) => l.rotulo === 'Posições-palete')!.melhor).toBe(null);
  });
});

describe('áreas do galpão: divisão das docas e área marcada na planta', () => {
  it('a divisão muda o tamanho do recebimento e da expedição', () => {
    const c = configPadrao();
    aplicarModeloGalpao(c, 'medio', false);
    c.cenario.divisaoDocas = 30;
    const z = cenario(c).zonas;
    const rec = z.find((x) => x.tipo === 'recebimento')!;
    const exp = z.find((x) => x.tipo === 'expedicao')!;
    expect(rec.x1 - rec.x0).toBeLessThan(exp.x1 - exp.x0);
  });

  it('marcar um retângulo menor deixa a estrutura dentro dele e o galpão do mesmo tamanho', () => {
    const c = configPadrao();
    aplicarModeloGalpao(c, 'medio', false);
    c.rapido.arranjo = 'comprimento';
    montarArmazem(c);
    const antes = quantitativos(c).posicoesPalete;
    const I = cenario(c).interno;
    // metade do comprimento, do fundo até 16 m antes da parede das docas
    const r = { x0: I.x0 + 12000, x1: I.x0 + 40000, z0: I.z0 + 1000, z1: I.z1 - 16000 };
    definirAreaEstrutura(c, r);
    montarArmazem(c);
    const cen = cenario(c);
    expect(cen.ampliado).toBe(false);
    expect(quantitativos(c).posicoesPalete).toBeLessThan(antes);
    expect(c.cenario.areaDocas).toBeGreaterThanOrEqual(12000);
    // as fileiras ficam dentro do retângulo marcado (com folga do corredor)
    for (const b of cen.blocos) {
      expect(b.x0 - cen.interno.x0).toBeGreaterThanOrEqual(12000 - 1);
      expect(cen.interno.x1 - b.x1).toBeGreaterThanOrEqual(I.x1 - r.x1 - 1);
    }
  });
});

describe('gráficos da operação', () => {
  it('a simulação guarda uma amostra a cada 2 min e mede o uso da frota', () => {
    const sim = new Simulacao(configPadrao(), 3);
    while (sim.tempo < 1800) sim.passo(0.5);
    expect(sim.historico.length).toBeGreaterThanOrEqual(14);
    const u = sim.indicadores().usoFrota;
    expect(u).toBeGreaterThan(0);
    expect(u).toBeLessThanOrEqual(1);
    for (const a of sim.historico) expect(a.ocupacao).toBeLessThanOrEqual(1);
  });

  it('minigráfico: uma linha com um ponto por valor; com poucos dados, quadro vazio', () => {
    const svg = minigrafico([1, 3, 2, 5]);
    expect(svg).toContain('<polyline');
    expect(svg.match(/points="([^"]+)"/g)!.length).toBe(2);
    expect(minigrafico([1])).not.toContain('polyline');
  });
});

describe('etiquetas: código de barras Code 128-B', () => {
  it('tabela íntegra: 107 símbolos, 11 módulos cada (o fim tem 13), todos diferentes', () => {
    expect(PADROES_CODE128).toHaveLength(107);
    PADROES_CODE128.forEach((p, i) => {
      const soma = [...p].reduce((s, d) => s + Number(d), 0);
      expect(soma, `símbolo ${i}`).toBe(i === 106 ? 13 : 11);
    });
    expect(new Set(PADROES_CODE128).size).toBe(107);
  });

  it('início B, verificador módulo 103 e fim; o endereço vira barras', () => {
    // exemplo clássico: "PJJ123C" → verificador 55
    const s = simbolosCode128('PJJ123C');
    expect(s[0]).toBe(104);
    expect(s[s.length - 2]).toBe(55);
    expect(s[s.length - 1]).toBe(106);
    // cada símbolo tem 6 larguras, o fim tem 7
    const l = largurasCode128('02-015-3-1');
    expect(l.length).toBe((10 + 3) * 6 + 1);
    expect(svgCode128('02-015-3-1')).toContain('<rect');
    expect(enderecosParaEtiquetas(configPadrao(), 1).every((e) => e.rua === 1)).toBe(true);
  });
});

describe('planta em DXF para CAD', () => {
  it('DXF R12 com as camadas e um contorno por fileira; o próprio leitor de DXF abre de volta', () => {
    const c = configPadrao();
    const dxf = gerarDxf(c);
    expect(dxf).toContain('AC1009');
    expect(dxf.trim().endsWith('EOF')).toBe(true);
    for (const camada of ['PAREDES', 'ESTRUTURA', 'COLUNAS', 'ZONAS', 'DOCAS', 'TEXTOS']) expect(dxf).toContain(`\r\n${camada}\r\n`);
    const linhas = dxf.split('\r\n');
    let estrutura = 0;
    for (let i = 0; i < linhas.length - 3; i++) if (linhas[i] === 'POLYLINE' && linhas[i + 2] === 'ESTRUTURA') estrutura++;
    expect(estrutura).toBe(quantitativos(c).fileiras);
    // acentos viram \U+XXXX (DXF R12 é ANSI)
    expect(dxf).toContain(String.raw`EXPEDI\U+00C7\U+00C3O`);
    const lido = lerDxf(dxf)!;
    expect(lido).not.toBe(null);
    expect(lido.entidades).toBeGreaterThan(50);
  });
});

describe('galpão pequeno com área de docas grande', () => {
  it('não quebra: monta o que couber ou avisa que não cabe', () => {
    const c = configPadrao();
    c.galpao.comprimento = 30000;
    c.galpao.largura = 20000;
    c.cenario.areaDocas = 19000;
    c.galpao.simplesNasParedes = false;
    for (const arranjo of ['auto', 'comprimento', 'largura'] as const) {
      c.rapido.arranjo = arranjo;
      const r = montarArmazem(structuredClone(c));
      expect(r.posicoes).toBeGreaterThanOrEqual(0);
    }
    expect(encaixarNoGalpao(structuredClone(c), 'comprimento')).toBe(false);
  });
});

describe('tipos de módulo (A01, B02…)', () => {
  it('projeto padrão: um tipo só, contando as costas dos blocos duplos e os módulos iniciais', () => {
    const c = configPadrao();
    const { tipos, codigoDe } = tiposDeModulo(c);
    expect(tipos.length).toBe(1);
    expect(tipos[0].codigo).toBe('A01');
    expect(tipos[0].quantidade).toBe(6 + 12 + 8);
    expect(tipos[0].iniciais).toBe(5);
    expect(codigoDe(1, 3)).toBe('A01');
  });
  it('vão diferente vira outra letra; níveis diferentes viram outro número', () => {
    const c = configPadrao();
    c.conjuntos.push({ id: 'k1', nome: 'Baixo', planos: c.planos.slice(0, 2).map((p) => ({ ...p, id: p.id + 'x' })) });
    c.layout.blocos[2].conjuntoId = 'k1';
    definirTipoModulo(c, c.layout.blocos[0], 2, 'especial');
    c.layout.blocos[0].especiais[0].vao = 1800;
    const { tipos, codigoDe } = tiposDeModulo(c);
    expect(tipos.map((t) => t.codigo)).toEqual(['A01', 'A02', 'B01']);
    expect(codigoDe(2, 0)).toBe('A02');
    expect(codigoDe(0, 2)).toBe('B01');
    expect(desenhoVista('modulos', c, { bloco: 0, sel: null })).toContain('B01');
    expect(desenhoVista('planta', c, { bloco: 0, sel: null })).toContain('A02');
  });
  it('módulo com níveis próprios: vira um tipo, entra na verificação e sobrevive ao normalizar', () => {
    const c = configPadrao();
    definirTipoModulo(c, c.layout.blocos[1], 0, 'especial');
    const e = c.layout.blocos[1].especiais[0];
    e.vao = c.dimensoes.vao;
    c.conjuntos.push({ id: 'km', nome: 'Módulo B2·M1', planos: c.planos.map((p) => ({ ...p, id: p.id + 'm', carga: 9000 })) });
    e.conjuntoId = 'km';
    expect(tiposDeModulo(c).tipos.length).toBe(2);
    expect(niveisDoModulo(c, 1, 0).length).toBe(c.planos.length + (c.palete.usarPiso ? 1 : 0));
    const v = verificar(c);
    expect(v.conjuntos.some((k) => k.id === 'km')).toBe(true);
    expect(v.ok).toBe(false);
    const n = normalizar(JSON.parse(JSON.stringify(c)));
    expect(n.layout.blocos[1].especiais[0].conjuntoId).toBe('km');
    n.conjuntos = [];
    expect(normalizar(n).layout.blocos[1].especiais[0].conjuntoId).toBe(null);
  });
});

describe('vários módulos com o mesmo conjunto de níveis', () => {
  it('viram um tipo só e o conjunto é verificado uma vez', () => {
    const c = configPadrao();
    c.conjuntos.push({ id: 'kv', nome: 'Módulos (3) 1', planos: c.planos.map((p) => ({ ...p, id: p.id + 'v' })) });
    for (const [b, m] of [[0, 1], [0, 2], [1, 1]] as const) {
      definirTipoModulo(c, c.layout.blocos[b], m, 'especial');
      const e = c.layout.blocos[b].especiais.find((x) => x.indice === m)!;
      e.vao = c.dimensoes.vao;
      e.conjuntoId = 'kv';
    }
    const t = tiposDeModulo(c);
    expect(t.tipos.length).toBe(2);
    expect(t.codigoDe(0, 1)).toBe(t.codigoDe(1, 1));
    const v = verificar(c);
    expect(v.conjuntos.filter((k) => k.id === 'kv').length).toBe(1);
    expect(v.ok).toBe(true);
  });
});

describe('vista frontal / lateral de um tipo só', () => {
  it('desenha só o tipo pedido e volta ao bloco se o código não existir', () => {
    const c = configPadrao();
    const fr = desenhoVista('frontal', c, { bloco: 0, sel: null, tipo: 'A01' });
    expect(fr).toContain('FRONTAL');
    expect(fr).not.toContain('LATERAL');
    const la = desenhoVista('lateral', c, { bloco: 0, sel: null, tipo: 'A01' });
    expect(la).toContain('LATERAL');
    expect(la).not.toContain('FRONTAL');
    expect(desenhoVista('frontal', c, { bloco: 0, sel: null, tipo: 'Z99' })).toContain('data-mod');
  });
});

describe('demonstração do tour', () => {
  it('o exemplo cresce: um módulo, bloco, duplo, vários blocos e o galpão', () => {
    const mod = projetoDemo('modulo');
    expect(mod.layout.blocos.length).toBe(1);
    expect(mod.layout.blocos[0].modulos).toBe(1);
    expect(mod.cenario.galpao).toBe(false);
    expect(projetoDemo('duplo').layout.blocos[0].tipo).toBe('dupla');
    expect(projetoDemo('cargas').palete.trocas.length).toBe(3);
    expect(projetoDemo('blocos').layout.blocos.length).toBe(4);
    const g = projetoDemo('galpao');
    expect(g.cenario.galpao).toBe(true);
    expect(quantitativos(g).posicoesPalete).toBeGreaterThan(quantitativos(projetoDemo('blocos')).posicoesPalete);
    for (const e of ['modulo', 'niveis', 'bloco', 'duplo', 'cargas', 'blocos', 'galpao'] as const) expect(normalizar(JSON.parse(JSON.stringify(projetoDemo(e)))).layout.blocos.length).toBeGreaterThan(0);
  });
});

describe('peças por tipo de módulo', () => {
  it('somando os tipos dá os quadros e as longarinas dos quantitativos', () => {
    const c = configPadrao();
    definirTipoModulo(c, c.layout.blocos[1], 2, 'especial');
    const tipos = tiposDeModulo(c).tipos;
    const soma = (item: string) => tipos.reduce((s, t) => s + pecasDoTipo(c, t).pecas.filter((p) => p.item === item).reduce((a, p) => a + p.total, 0), 0);
    const q = quantitativos(c);
    const doQ = (item: string) => q.itens.filter((i) => i.item === item).reduce((a, i) => a + i.quantidade, 0);
    expect(soma('Quadro')).toBe(doQ('Quadro (lateral)'));
    expect(soma('Coluna')).toBe(doQ('Coluna'));
    expect(soma('Longarina')).toBe(doQ('Longarina'));
    expect(pecasDoTipo(c, tipos[0]).pesoContinuacaoKg).toBeGreaterThan(0);
  });
});

describe('frontal 2D com o tipo de carga', () => {
  it('desenha tambores, bobinas e posições vazias conforme as trocas', () => {
    const c = configPadrao();
    const id = c.layout.blocos[0].id;
    expect(desenhoVista('frontal', c, { bloco: 0, sel: null })).not.toContain('d-carga-tambor');
    c.palete.trocas = [
      { blocoId: id, mod: null, nivel: 'piso', tipo: 'tambores' },
      { blocoId: id, mod: 1, nivel: c.planos[2].id, tipo: 'bobinas' },
    ];
    const s = desenhoVista('frontal', c, { bloco: 0, sel: null });
    expect(s).toContain('d-carga-tambor');
    expect(s).toContain('d-carga-bobina');
    const paletes = (x: string) => (x.match(/class="d-palete"/g) ?? []).length;
    c.palete.trocas = [{ blocoId: id, mod: 0, nivel: 'piso', tipo: 'vazio' }];
    expect(paletes(desenhoVista('frontal', c, { bloco: 0, sel: null }))).toBe(paletes(s) - c.palete.porNivel);
  });
});

describe('ajustes de um módulo só (altura, travamentos, acessórios)', () => {
  it('altura própria vira outro tipo, muda os quadros e entra na verificação', () => {
    const c = configPadrao();
    const b = c.layout.blocos[0];
    ajustarModulo(c, b.id, 2, (a) => (a.altura = 12000));
    const g = geometria(c);
    const f = g.fileiras[0];
    expect(f.vaos[2].altura).toBe(12000);
    expect(f.alturasQuadros[2]).toBe(12000);
    expect(f.alturasQuadros[3]).toBe(12000);
    expect(f.alturasQuadros[1]).toBe(c.dimensoes.altura);
    const t = tiposDeModulo(c);
    expect(t.tipos.map((x) => x.codigo)).toEqual(['A01', 'A02']);
    expect(t.codigoDe(0, 2)).toBe('A02');
    const quadros = quantitativos(c).itens.filter((i) => i.item === 'Quadro (lateral)');
    expect(quadros.length).toBe(2);
    expect(quadros.find((q) => q.descricao.startsWith('12000'))!.quantidade).toBe(2);
    // voltar à altura do projeto apaga o ajuste
    ajustarModulo(c, b.id, 2, (a) => (a.altura = c.dimensoes.altura));
    expect(c.ajustes.length).toBe(0);
  });
  it('módulo mais baixo perde os níveis acima do topo', () => {
    const c = configPadrao();
    ajustarModulo(c, c.layout.blocos[0].id, 0, (a) => (a.altura = 6000));
    expect(niveisDoModulo(c, 0, 0).length).toBe(c.planos.filter((p) => p.altura <= 6000).length + 1);
  });
  it('travamento em X, piso, tela e protetor entram nos acessórios e quantitativos', () => {
    const c = configPadrao();
    c.checklist.protetorGuardRail = false;
    const id = c.layout.blocos[1].id; // duplo: vale para as duas fileiras
    ajustarModulo(c, id, 1, (a) => {
      a.travX = true;
      a.tela = 'nylon';
      a.protetor = true;
    });
    trocarPiso(c, 'modulo', id, 1, '', 'aramado');
    const ac = acessorios(c);
    expect(ac.travX.length).toBe(2);
    expect(ac.pisos.length).toBe(2 * c.planos.length);
    expect(ac.telasModulo.nylon).toBeGreaterThan(0);
    expect(ac.protetores.length).toBe(4); // 2 quadros × 2 fileiras, uma face cada
    const q = quantitativos(c);
    expect(q.itens.find((i) => i.item === 'Travamento em X')!.quantidade).toBe(2);
    expect(q.itens.find((i) => i.item === 'Bandeja aramada')!.quantidade).toBe(2 * c.planos.length);
    const n = normalizar(JSON.parse(JSON.stringify(c)));
    expect(n.ajustes[0]).toMatchObject({ travX: true, tela: 'nylon', protetor: true });
    expect(n.pisosNivel).toEqual([{ blocoId: id, mod: 1, nivel: null, tipo: 'aramado' }]);
  });
  it('travamento superior pode ser tirado de um módulo', () => {
    const c = configPadrao();
    const antes = acessorios(c).travSuperiores.length;
    ajustarModulo(c, c.layout.blocos[0].id, 0, (a) => (a.travSuperior = false));
    expect(acessorios(c).travSuperiores.length).toBeLessThan(antes);
  });
  it('coluna mais alta que o pé-direito acusa erro', () => {
    const c = configPadrao();
    ajustarModulo(c, c.layout.blocos[0].id, 0, (a) => (a.altura = 14000));
    expect(verificar(c).avisos.some((a) => a.texto.includes('14000'))).toBe(true);
  });
});

describe('regra do travamento superior', () => {
  it('só a partir da altura mínima e um a cada N quadros (pontas sempre)', () => {
    const c = configPadrao();
    c.estrutura.travSuperiorACada = 1;
    const todos = acessorios(c).travSuperiores.length;
    c.estrutura.travSuperiorACada = 3;
    const cada3 = acessorios(c).travSuperiores.length;
    expect(cada3).toBeLessThan(todos);
    expect(cada3).toBeGreaterThan(0);
    c.estrutura.travSuperiorAlturaMin = c.dimensoes.altura + 1;
    expect(acessorios(c).travSuperiores.length).toBe(0);
    // um módulo pode forçar mesmo abaixo da altura mínima
    ajustarModulo(c, c.layout.blocos[0].id, 1, (a) => (a.travSuperior = true));
    expect(acessorios(c).travSuperiores.length).toBe(2);
  });
});

describe('acessórios viram tipos e o piso troca por nível', () => {
  it('um acessório num módulo gera outro tipo; piso por nível, por bloco e "sem piso" mais específico', () => {
    const c = configPadrao();
    const b0 = c.layout.blocos[0].id;
    expect(tiposDeModulo(c).tipos.length).toBe(1);
    ajustarModulo(c, b0, 0, (a) => (a.protetor = true));
    expect(tiposDeModulo(c).codigoDe(0, 0)).toBe('A02');
    ajustarModulo(c, b0, 1, (a) => (a.tela = 'metalica'));
    expect(tiposDeModulo(c).codigoDe(0, 1)).toBe('A03');
    // piso: bloco inteiro com OSB, um nível de um módulo sem piso
    trocarPiso(c, 'bloco', b0, 0, '', 'osb');
    expect(pisoDaPosicao(c, b0, 4, c.planos[2].id)).toBe('osb');
    trocarPiso(c, 'posicao', b0, 4, c.planos[2].id, 'nenhum');
    expect(pisoDaPosicao(c, b0, 4, c.planos[2].id)).toBe(null);
    expect(pisoDaPosicao(c, b0, 4, c.planos[3].id)).toBe('osb');
    const t = tiposDeModulo(c);
    expect(t.codigoDe(0, 4)).not.toBe(t.codigoDe(0, 3));
    expect(desenhoVista('frontal', c, { bloco: 0, sel: null })).toContain('d-piso-osb');
    // do projeto todo, e tirar de novo
    trocarPiso(c, 'projeto', b0, 0, '', 'aramado');
    expect(acessorios(c).pisos.length).toBeGreaterThan(0);
    trocarPiso(c, 'projeto', b0, 0, '', 'nenhum');
    expect(c.pisosNivel.length).toBe(0);
  });
  it('projeto antigo com piso no ajuste do módulo é convertido', () => {
    const c = configPadrao();
    const velho = JSON.parse(JSON.stringify(c));
    velho.ajustes = [{ blocoId: c.layout.blocos[0].id, mod: 2, altura: null, travX: false, travSuperior: null, protetor: null, tela: null, piso: 'metalico' }];
    const n = normalizar(velho);
    expect(n.ajustes.length).toBe(0);
    expect(pisoDaPosicao(n, c.layout.blocos[0].id, 2, c.planos[0].id)).toBe('metalico');
  });
});

describe('peças por tipo em CSV', () => {
  it('uma linha por peça de cada tipo, com cabeçalho', () => {
    const c = configPadrao();
    ajustarModulo(c, c.layout.blocos[0].id, 0, (a) => (a.travX = true));
    const csv = pecasPorTipoCsv(c);
    const linhas = csv.trimEnd().split('\r\n');
    expect(linhas[0].startsWith('﻿Tipo;')).toBe(true);
    expect(linhas.some((l) => l.startsWith('A02;') && l.includes('Travamento em X'))).toBe(true);
    expect(linhas.some((l) => l.startsWith('A01;') && l.includes(';Quadro;'))).toBe(true);
  });
});

describe('proposta com a composição dos módulos', () => {
  it('lista os tipos com quantidade e os acessórios novos no escopo; o Word abre', () => {
    const c = configPadrao();
    ajustarModulo(c, c.layout.blocos[0].id, 0, (a) => (a.travX = true));
    trocarPiso(c, 'bloco', c.layout.blocos[1].id, 0, '', 'aramado');
    const doc = conteudoProposta(c, EMPRESA_VAZIA);
    const comp = doc.blocos.find((b) => b.tipo === 'tabela' && b.cabecalho[0] === 'Tipo');
    expect(!!comp).toBe(true);
    if (comp?.tipo === 'tabela') {
      expect(comp.linhas.length).toBe(tiposDeModulo(c).tipos.length);
      expect(comp.totais[0][1]).toBe('26');
    }
    const escopo = doc.blocos.find((b) => b.tipo === 'pares');
    expect(JSON.stringify(escopo)).toContain('Bandeja aramada');
    expect(JSON.stringify(escopo)).toContain('Travamento em X');
    expect(gerarPropostaDocx(doc, {}, null).length).toBeGreaterThan(1000);
  });
});

describe('Word com os blocos do manual técnico', () => {
  it('subtítulo, lista, tabela de 7 colunas e imagem com nome livre', () => {
    const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 2, 0, 0, 0, 1, 8, 2, 0, 0, 0]);
    const doc = {
      titulo: 'Manual técnico',
      capa: [['Projeto', 'Teste']] as [string, string][],
      blocos: [
        { tipo: 'titulo', texto: '2. Especificação das peças' },
        { tipo: 'subtitulo', texto: '2.1 Coluna' },
        { tipo: 'lista', itens: ['Sapatas chumbadas', 'Travas instaladas'], marcar: true },
        { tipo: 'tabela', cabecalho: ['A', 'B', 'C', 'D', 'E', 'F', 'G'], linhas: [['1', '2', '3', '4', '5', '6', '7']], numericas: [3], totais: [], larguras: [10, 20, 10, 5, 10, 10, 10] },
        { tipo: 'imagem', chave: 'desenho1', legenda: 'Planta' },
      ] as BlocoProposta[],
      rodape: 'Empresa',
      empresa: EMPRESA_VAZIA,
    };
    const zip = deszipar(gerarPropostaDocx(doc, { desenho1: png }, null));
    const xml = bytesParaTexto(zip['word/document.xml']);
    expect(xml).toContain('w:val="Heading2"');
    expect(xml).toContain('☐  Sapatas chumbadas');
    // 7 da tabela + 2 do cabeçalho (logo/empresa) + 2 da capa
    expect((xml.match(/<w:gridCol /g) ?? []).length).toBe(11);
    expect(Object.keys(zip).some((n) => n.startsWith('word/media/desenho1'))).toBe(true);
    expect(bytesParaTexto(zip['word/styles.xml'])).toContain('w:styleId="Heading2"');
    // XML bem formado: toda tag aberta fecha (contagem simples de w:p e w:tbl)
    expect((xml.match(/<w:tbl>/g) ?? []).length).toBe((xml.match(/<\/w:tbl>/g) ?? []).length);
    expect((xml.match(/<w:p>|<w:p /g) ?? []).length).toBe((xml.match(/<\/w:p>/g) ?? []).length);
  });
});

describe('DXF com os tipos de módulo', () => {
  it('código de cada módulo na planta e as vistas de cada tipo à direita; o leitor abre de volta', () => {
    const c = configPadrao();
    ajustarModulo(c, c.layout.blocos[0].id, 0, (a) => (a.travX = true));
    const dxf = gerarDxf(c);
    for (const camada of ['TIPOS', 'ELEVACAO', 'LONGARINAS', 'ACESSORIOS', 'COTAS']) expect(dxf).toContain(`\r\n${camada}\r\n`);
    expect(dxf).toContain('\r\nA02\r\n');
    expect(dxf).toContain('\r\nFRONTAL\r\n');
    const lido = lerDxf(dxf)!;
    expect(lido).not.toBe(null);
    expect(lido.entidades).toBeGreaterThan(100);
  });
});

describe('revisões do projeto', () => {
  it('numera, guarda a cópia, compara e sobrevive ao normalizar; o link não leva as revisões', () => {
    const c = configPadrao();
    const r0 = salvarRevisao(c, '', new Date('2026-11-20T10:00:00Z'));
    expect(r0.numero).toBe(0);
    expect(r0.descricao).toBe('Emissão inicial');
    expect(c.projeto.revisao).toBe('0');
    // mudanças: um bloco a mais e um módulo com travamento em X
    c.layout.blocos.push({ ...c.layout.blocos[0], id: 'novo', especiais: [] });
    ajustarModulo(c, c.layout.blocos[0].id, 0, (a) => (a.travX = true));
    const d = diferencas(normalizar(r0.projeto), c);
    expect(d.some((x) => x.startsWith('Blocos: 3 → 4'))).toBe(true);
    expect(d.some((x) => x.startsWith('Tipo novo A02'))).toBe(true);
    expect(d.some((x) => x.startsWith('+ Travamento em X'))).toBe(true);
    const r1 = salvarRevisao(c, 'Mais um bloco');
    expect(r1.numero).toBe(1);
    const n = normalizar(JSON.parse(JSON.stringify(c)));
    expect(n.revisoes.length).toBe(2);
    expect(diferencas(normalizar(n.revisoes[1].projeto), n)).toEqual([]);
    expect(JSON.stringify(decodificarProjeto(codificarProjeto(c)))).not.toContain('Mais um bloco');
  });
});

describe('drive-in', () => {
  it('geometria, posições, verificação e quantitativos', () => {
    const c = configPadrao();
    c.produto = 'driveIn';
    const d = c.driveIn;
    const g = geometriaDriveIn(c);
    expect(g.colunasX.length).toBe(d.ruas + 1);
    expect(g.posicoes).toBe(d.ruas * d.profundidadePaletes * (d.niveis.length + 1));
    expect(g.profundidade).toBe(d.profundidadePaletes * (c.palete.profundidade + 75) + 75);
    const v = verificarDriveIn(c);
    expect(v.trilho.capacidade).toBeGreaterThan(0);
    expect(v.coluna.cargaKg).toBeGreaterThan(0);
    // palete largo demais para a rua: erro
    c.palete.largura = 1380;
    expect(verificarDriveIn(c).avisos.some((a) => a.nivel === 'erro' && a.texto.includes('não cabe'))).toBe(true);
    c.palete.largura = 1000;
    // carga pesada demais para o trilho
    d.cargaPalete = 2500;
    d.trilho = 'C80';
    expect(verificarDriveIn(c).avisos.some((a) => a.texto.startsWith('Trilho'))).toBe(true);
    const q = quantitativosDriveIn(c);
    expect(q.itens.find((i) => i.item === 'Coluna')!.quantidade).toBe(g.colunasX.length * g.quadrosZ.length);
    expect(q.itens.find((i) => i.item === 'Trilho')!.quantidade).toBe(2 * d.ruas * d.niveis.length);
    for (const vista of ['frontal', 'lateral', 'planta'] as const) expect(desenhoDriveIn(vista, c)).toContain('<svg');
  });
  it('sobrevive ao normalizar e projetos antigos viram porta-paletes', () => {
    const c = configPadrao();
    c.produto = 'driveIn';
    c.driveIn.ruas = 9;
    const n = normalizar(JSON.parse(JSON.stringify(c)));
    expect(n.produto).toBe('driveIn');
    expect(n.driveIn.ruas).toBe(9);
    const velho = JSON.parse(JSON.stringify(configPadrao()));
    delete velho.produto;
    delete velho.driveIn;
    expect(normalizar(velho).produto).toBe('portaPaletes');
  });
});

describe('drive-in ajustado ao palete', () => {
  it('o padrão passa com o palete padrão e se ajusta a um palete mais alto', () => {
    const c = configPadrao();
    c.produto = 'driveIn';
    expect(verificarDriveIn(c).ok).toBe(true);
    c.palete.alturaCarga = 1800;
    c.palete.largura = 1200;
    expect(verificarDriveIn(c).ok).toBe(false);
    const mudou = ajustarDriveInAoPalete(c, () => Math.random().toString(36));
    expect(mudou.length).toBe(2);
    expect(verificarDriveIn(c).ok).toBe(true);
  });
});

describe('dinâmico e push back', () => {
  it('padrões passam, quantitativos e vistas', () => {
    for (const p of ['dinamico', 'pushBack'] as const) {
      const c = configPadrao();
      c.produto = p;
      const f = c[p];
      const g = geometriaFluxo(c);
      expect(g.posicoes).toBe(f.modulos * f.canais * f.profundidadePaletes * f.niveis.length);
      expect(g.queda).toBeCloseTo((g.profundidade * f.inclinacao) / 100, 5);
      const v = verificarFluxo(c);
      expect(v.avisos.filter((a) => a.nivel === 'erro').map((a) => a.texto)).toEqual([]);
      const q = quantitativosFluxo(c);
      expect(q.itens.find((i) => i.item === 'Longarina')!.quantidade).toBe(f.modulos * f.niveis.length * g.quadrosZ.length);
      if (p === 'pushBack') expect(q.itens.find((i) => i.item === 'Carrinho')!.quantidade).toBe((f.profundidadePaletes - 1) * f.modulos * f.canais * f.niveis.length);
      else expect(q.itens.some((i) => i.item === 'Pista de roletes')).toBe(true);
      for (const vista of ['frontal', 'lateral', 'planta'] as const) expect(desenhoFluxo(vista, c)).toContain('<svg');
    }
  });
  it('inclinação demais faz o primeiro nível bater no piso; normalizar guarda o produto', () => {
    const c = configPadrao();
    c.produto = 'dinamico';
    c.dinamico.inclinacao = 8;
    c.dinamico.profundidadePaletes = 15;
    expect(verificarFluxo(c).avisos.some((a) => a.nivel === 'erro' && a.texto.includes('do piso na saída'))).toBe(true);
    const n = normalizar(JSON.parse(JSON.stringify(c)));
    expect(n.produto).toBe('dinamico');
    expect(n.dinamico.inclinacao).toBe(8);
  });
});

describe('autoportante', () => {
  it('cobertura, carga do telhado na coluna, quantitativos e o galpão fica de fora', () => {
    const c = configPadrao();
    c.produto = 'autoportante';
    const cg = coberturaGeo(c);
    expect(cg.alturaCumeeira).toBeGreaterThan(cg.alturaBeiral);
    expect(cg.areaCobertura).toBeGreaterThan(0);
    expect(cg.cargaPorColuna).toBeGreaterThan(0);
    const v = verificar(c);
    expect(v.avisos.some((a) => a.texto.startsWith('Autoportante: vento'))).toBe(true);
    const q = quantitativos(c);
    for (const item of ['Telha da cobertura', 'Terça', 'Fechamento lateral', 'Fechamento frontal']) expect(q.itens.some((i) => i.item === item)).toBe(true);
    expect(cenario(c).ativo).toBe(false);
    // cobertura muito pesada reprova a coluna
    c.autoportante.pesoCobertura = 60;
    c.autoportante.sobrecarga = 100;
    c.dimensoes.altura = 16000;
    const n = normalizar(JSON.parse(JSON.stringify(c)));
    expect(n.produto).toBe('autoportante');
    expect(n.autoportante.pesoCobertura).toBe(60);
  });
});

describe('mezanino', () => {
  it('padrão passa; vão grande reprova; quantitativos e vistas', () => {
    const c = configPadrao();
    c.produto = 'mezanino';
    const v = verificarMezanino(c);
    expect(v.avisos.filter((a) => a.nivel === 'erro').map((a) => a.texto)).toEqual([]);
    const g = geometriaMezanino(c);
    expect(g.pilaresX.length).toBe(4);
    expect(g.pilaresZ.length).toBe(3);
    const q = quantitativosMezanino(c);
    expect(q.itens.find((i) => i.item === 'Pilar')!.quantidade).toBe(12);
    expect(q.itens.find((i) => i.item === 'Guarda-corpo com rodapé')!.unidade).toBe('m');
    for (const vista of ['frontal', 'lateral', 'planta'] as const) expect(desenhoMezanino(vista, c)).toContain('<svg');
    // vão de 8 m com a mesma viga: reprova; piso de OSB com secundárias a 1 m também
    c.mezanino.vaoX = 8000;
    c.mezanino.piso = 'osb';
    const texto = verificarMezanino(c).avisos.map((a) => a.texto).join(' ');
    expect(texto).toContain('Viga secundária');
    expect(texto).toContain('OSB');
    const n = normalizar(JSON.parse(JSON.stringify(c)));
    expect(n.produto).toBe('mezanino');
    expect(n.mezanino.vaoX).toBe(8000);
  });
});

describe('documentos dos produtos novos', () => {
  it('proposta com escopo e todos os itens; DXF das vistas que o leitor abre', () => {
    for (const p of ['driveIn', 'dinamico', 'pushBack', 'mezanino'] as const) {
      const c = configPadrao();
      c.produto = p;
      const r = resumoProduto(c)!;
      expect(r.itens.length).toBeGreaterThan(3);
      const doc = conteudoProposta(c, EMPRESA_VAZIA);
      const escopo = doc.blocos.find((b) => b.tipo === 'pares');
      expect(JSON.stringify(escopo)).toContain(r.escopo[0][1]);
      const inv = doc.blocos.find((b) => b.tipo === 'tabela' && b.cabecalho[0] === 'Item');
      if (inv?.tipo === 'tabela') expect(inv.linhas.length).toBe(r.itens.length);
      expect(doc.blocos.some((b) => b.tipo === 'tabela' && b.cabecalho[0] === 'Tipo')).toBe(false);
      const dxf = dxfDeDesenhos([{ titulo: 'PLANTA', svg: r.desenho('planta') }, { titulo: 'FRONTAL', svg: r.desenho('frontal') }, { titulo: 'LATERAL', svg: r.desenho('lateral') }], 'Teste');
      expect(dxf).toContain('AC1009');
      expect(dxf).toContain('\r\nCOLUNAS\r\n');
      const lido = lerDxf(dxf)!;
      expect(lido).not.toBe(null);
      expect(lido.entidades).toBeGreaterThan(20);
    }
    expect(resumoProduto(configPadrao())).toBe(null);
  });
  it('o conversor aplica os grupos girados', () => {
    const sai: string[] = [];
    svgParaDxf('<svg viewBox="0 0 10 10"><g transform="rotate(90 0 0)"><line x1="0" y1="0" x2="10" y2="0" class="d-col"/></g></svg>', 0, 0, sai);
    // (10, 0) girado 90° vira (0, 10) no SVG; no DXF, Y para cima: (0, -10)
    const i = sai.indexOf('11');
    expect(Math.round(Number(sai[i + 1]))).toBe(0);
    expect(Math.round(Number(sai[sai.indexOf('21') + 1]))).toBe(-10);
  });
});

describe('revisões e comparação com os produtos novos', () => {
  it('a revisão de um drive-in mostra o que mudou; a comparação usa os números do produto', () => {
    const c = configPadrao();
    c.produto = 'driveIn';
    const r0 = salvarRevisao(c, 'inicial');
    c.driveIn.ruas = 8;
    const d = diferencas(normalizar(r0.projeto), c);
    expect(d.some((x) => x.startsWith('Ruas:'))).toBe(true);
    expect(d.some((x) => x.startsWith('Coluna'))).toBe(true);
    const pp = configPadrao();
    const linhas = compararProjetos([pp, c]);
    expect(linhas[0].valores).toEqual(['Porta-paletes', 'Drive-in']);
    expect(linhas.find((l) => l.rotulo === 'Posições-palete')!.valores[1]).toBe((8 * 5 * 4).toLocaleString('pt-BR'));
    // trocar de produto aparece na revisão
    const r1 = salvarRevisao(c, '');
    c.produto = 'mezanino';
    expect(diferencas(normalizar(r1.projeto), c)[0]).toBe('Produto: Drive-in → Mezanino');
  });
});

describe('lista de peças e orçamento dos produtos', () => {
  it('CSV de qualquer produto; preços dos componentes entram no orçamento', () => {
    for (const p of ['portaPaletes', 'driveIn', 'dinamico', 'pushBack', 'mezanino'] as const) {
      const c = configPadrao();
      c.produto = p;
      const csv = listaPecasCsv(c);
      expect(csv.startsWith('﻿Item;')).toBe(true);
      expect(csv.trimEnd().split('\r\n').length).toBeGreaterThan(4);
    }
    const c = configPadrao();
    c.produto = 'pushBack';
    c.precos.carrinho = 300;
    const r = resumoProduto(c)!;
    const o = orcamentoDe(c, r.itens);
    const carrinhos = r.itens.find((i) => i.item === 'Carrinho')!.quantidade;
    expect(o.linhas.find((l) => l.item === 'Carrinho')!.total).toBe(carrinhos * 300);
  });
});

describe('miniatura dos projetos salvos', () => {
  it('guarda a miniatura e mantém nas gravações automáticas', () => {
    const mem = new Map<string, string>();
    const armazem = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    const c = configPadrao();
    const id = guardarProjeto(c, null, armazem, 'data:image/jpeg;base64,AAAA')!;
    expect(listarProjetos(armazem)[0].miniatura).toBe('data:image/jpeg;base64,AAAA');
    c.projeto.nome = 'Outro nome';
    guardarProjeto(c, id, armazem);
    expect(listarProjetos(armazem)[0].miniatura).toBe('data:image/jpeg;base64,AAAA');
    expect(listarProjetos(armazem)[0].nome).toBe('Outro nome');
  });
});

describe('encaixar no espaço', () => {
  it('drive-in e dinâmico calculam ruas/módulos e paletes pelo espaço', () => {
    const c = configPadrao();
    c.produto = 'driveIn';
    const r = encaixarDriveIn(c, 20000, 10000)!;
    expect(r.ruas).toBe(Math.floor((20000 - 100) / (c.driveIn.vaoRua + 100)));
    expect(geometriaDriveIn(c).largura).toBeLessThanOrEqual(20000);
    expect(geometriaDriveIn(c).profundidade).toBeLessThanOrEqual(10000);
    expect(encaixarDriveIn(c, 800, 10000)).toBe(null);
    c.produto = 'dinamico';
    const f = encaixarFluxo(c, 20000, 10000)!;
    expect(f.modulos).toBeGreaterThan(0);
    expect(geometriaFluxo(c).largura).toBeLessThanOrEqual(20000);
    expect(geometriaFluxo(c).profundidade).toBeLessThanOrEqual(10000);
  });
});

describe('avisos levam à etapa', () => {
  it('mapeia o assunto do aviso para a etapa', () => {
    expect(etapaDoAviso('Coluna com 120% de aproveitamento', 'portaPaletes')).toBe('colunas');
    expect(etapaDoAviso('Nível 3: longarina com 110%', 'portaPaletes')).toBe('planos');
    expect(etapaDoAviso('Trilho C 80: 2500 kg por palete', 'driveIn')).toBe('colunas');
    expect(etapaDoAviso('Sem guarda-corpo: é obrigatório', 'mezanino')).toBe('paletes');
    expect(etapaDoAviso('Drive-in: pré-dimensionamento simplificado.', 'driveIn')).toBe(null);
  });
});

describe('comparar soluções para um espaço', () => {
  it('monta os quatro produtos, todos aprovados, sem mexer no projeto', () => {
    const base = configPadrao();
    const antes = JSON.stringify(base);
    const sol = compararSolucoes(base, 30000, 20000, 10000);
    expect(sol.map((s) => s.produto).join()).toBe('portaPaletes,driveIn,dinamico,pushBack');
    for (const s of sol) {
      expect(s.ok).toBe(true);
      expect(s.posicoes > 0).toBe(true);
      expect(s.acessiveis <= s.posicoes).toBe(true);
      expect(s.cfg.produto).toBe(s.produto);
    }
    expect(sol[0].acessiveis).toBe(sol[0].posicoes);
    expect(sol[1].posicoes > sol[0].posicoes).toBe(true); // drive-in adensa
    expect(JSON.stringify(base)).toBe(antes);
  });
  it('espaço mais baixo dá menos posições', () => {
    const alto = compararSolucoes(configPadrao(), 30000, 20000, 10000);
    const baixo = compararSolucoes(configPadrao(), 30000, 20000, 5000);
    for (const s of baixo) expect(s.posicoes < alto.find((a) => a.produto === s.produto)!.posicoes).toBe(true);
  });
});

describe('BIM (IFC 4)', () => {
  const cfgBim = (): RackConfig => {
    const c = configPadrao();
    // um módulo com travamento em X, para ter peças giradas nos dois eixos
    ajustarModulo(c, c.layout.blocos[0].id, 1, (a) => (a.travX = true));
    return c;
  };
  it('as peças batem com os quantitativos (quantidades e peso de aço)', () => {
    const c = cfgBim();
    const p = pecasPortaPaletes(c);
    const q = quantitativos(c);
    const qtd = (item: string) => q.itens.filter((i) => i.item === item).reduce((s, i) => s + i.quantidade, 0);
    const n = (classe: string) => p.filter((x) => x.classe === classe).length;
    expect(n('coluna')).toBe(qtd('Coluna'));
    expect(n('longarina')).toBe(qtd('Longarina'));
    expect(n('diagonal')).toBe(qtd('Diagonal'));
    expect(n('sapata')).toBe(qtd('Sapata'));
    expect(n('travX')).toBe(acessorios(c).travX.length * 2);
    expect(Math.round(p.reduce((s, x) => s + (x.pesoKg ?? 0), 0))).toBe(Math.round(q.pesoAco));
    expect(p.every((x) => x.etapa >= 0 && x.etapa < ETAPAS_MONTAGEM.length)).toBe(true);
  });
  it('texto e números no formato do STEP', () => {
    expect(textoIfc("Galpão d'água")).toBe(String.raw`'Galp\X2\00E3\X0\o d''\X2\00E1\X0\gua'`);
    expect(realIfc(1500)).toBe('1500.');
    expect(realIfc(-0)).toBe('0.');
    expect(realIfc(0.1234567)).toBe('0.123457');
  });
  const produtos = (): [string, RackConfig][] =>
    (['portaPaletes', 'autoportante', 'driveIn', 'dinamico', 'pushBack', 'mezanino'] as const).map((p) => {
      const c = cfgBim();
      c.produto = p;
      if (p === 'driveIn') c.driveIn.tipo = 'driveThrough';
      return [p, c];
    });
  it('outros produtos: peças batem com os quantitativos de cada um', () => {
    for (const [p, c] of produtos()) {
      const pecas = pecasDoProjeto(c);
      const etapas = etapasMontagem(c);
      expect(`${p} ${pecas.every((x) => x.etapa >= 0 && x.etapa < etapas.length)}`).toBe(`${p} true`);
      // toda etapa tem peça (os padrões dos outros produtos têm tudo; o porta-paletes padrão não tem pisos/telas)
      if (p !== 'portaPaletes' && p !== 'autoportante') expect(`${p} ${etapas.map((_, i) => pecas.some((x) => x.etapa === i)).join()}`).toBe(`${p} ${etapas.map(() => true).join()}`);
      const peso = Math.round(pecas.reduce((s, x) => s + (x.pesoKg ?? 0), 0));
      const n = (cl: string) => pecas.filter((x) => x.classe === cl).length;
      const item = (itens: { item: string; quantidade: number }[], nome: string) => itens.filter((i) => i.item === nome).reduce((s, i) => s + i.quantidade, 0);
      if (p === 'driveIn') {
        const q = quantitativosDriveIn(c);
        expect(peso).toBe(q.pesoAco);
        expect(n('coluna')).toBe(item(q.itens, 'Coluna'));
        expect(n('braco')).toBe(item(q.itens, 'Braço (console) do trilho'));
        expect(n('trilho')).toBe(item(q.itens, 'Trilho'));
        expect(n('guiaPiso')).toBe(item(q.itens, 'Guia de piso'));
        expect(n('vigaTopo')).toBe(item(q.itens, 'Viga de topo'));
        expect(n('protetor')).toBe(item(q.itens, 'Protetor de coluna'));
      }
      if (p === 'dinamico' || p === 'pushBack') {
        const q = quantitativosFluxo(c);
        expect(peso).toBe(q.pesoAco);
        expect(n('coluna')).toBe(item(q.itens, 'Coluna'));
        expect(n('longarina')).toBe(item(q.itens, 'Longarina'));
        expect(n('pista')).toBe(item(q.itens, p === 'dinamico' ? 'Pista de roletes' : 'Trilho do push back'));
      }
      if (p === 'mezanino') {
        const q = quantitativosMezanino(c);
        expect(peso).toBe(q.pesoAco);
        expect(n('pilar')).toBe(item(q.itens, 'Pilar'));
        expect(n('vigaPrincipal')).toBe(item(q.itens, 'Viga principal'));
        expect(n('vigaSecundaria')).toBe(item(q.itens, 'Viga secundária'));
      }
      if (p === 'autoportante') expect(n('terca')).toBe(coberturaGeo(c).tercas);
    }
  });
  it('arquivo válido em todos os produtos: referências definidas, só ASCII, um elemento por peça', () => {
    for (const [p, c] of produtos()) {
      const pecas = pecasDoProjeto(c);
      const s = gerarIfc(c, pecas);
      expect(s.startsWith('ISO-10303-21;')).toBe(true);
      expect(s.trimEnd().endsWith('END-ISO-10303-21;')).toBe(true);
      expect(/[^\x00-\x7f]/.test(s)).toBe(false);
      const def = new Set([...s.matchAll(/^#(\d+)=/gm)].map((m) => m[1]));
      expect(`${p} ${[...s.replace(/'[^']*'/g, '').matchAll(/#(\d+)(?!\d|=)/g)].filter((m) => !def.has(m[1])).length}`).toBe(`${p} 0`);
      expect(`${p} ${s.match(ELEMENTOS_IFC)!.length}`).toBe(`${p} ${pecas.length}`);
    }
  });
  it('a geometria do IFC é a mesma caixa do 3D (com os giros), em todos os produtos', () => {
    for (const [, c] of produtos()) {
      const pecas = pecasDoProjeto(c);
      const s = gerarIfc(c, pecas);
      const ent = new Map<string, string>();
      for (const m of s.matchAll(/^#(\d+)=(.*);$/gm)) ent.set(`#${m[1]}`, m[2]);
      const args = (r: string) => ent.get(r)!.replace(/^[A-Z0-9]+\(/, '').replace(/\)$/, '');
      const nums = (r: string) => ent.get(r)!.match(/-?[\d.]+(?:E-?\d+)?/g)!.map(Number);
      const ref = (txt: string) => txt.replace(/'[^']*'/g, '').match(/#\d+/g)!;
      const soma = (...v: number[][]) => v.reduce((a, b) => a.map((x, i) => x + b[i]));
      const esc = (v: number[], k: number) => v.map((x) => x * k);
      const cruz = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const linhas = [...s.matchAll(new RegExp(ELEMENTOS_IFC.source.replace('\\(', '\\((.*)\\);$'), 'gm'))];
      const chave = (pts: number[][]) => pts.map((p) => p.map((x) => Math.round(x)).join(',')).sort().join(' ');
      const classes = [...new Set(pecas.map((p) => p.classe))];
      const amostra = [...new Set(classes.flatMap((cl) => [pecas.findIndex((p) => p.classe === cl), pecas.map((p) => p.classe).lastIndexOf(cl)]))];
      for (const k of amostra) {
        const p = pecas[k];
        const a = ref(linhas[k][1]);
        const [lp, pds] = [a[0], a[1]];
        const P = nums(ref(args(ref(args(lp))[1]))[0]);
        const rep = ref(args(pds))[0];
        const solido = ref(args(rep)).at(-1)!;
        const [perfil, pos] = ref(args(solido));
        const D = Number(args(solido).split(',').at(-1));
        const [loc, ax, rf] = ref(args(pos));
        const L = nums(loc);
        const A = nums(ax);
        const R = nums(rf);
        const Y = cruz(A, R);
        const pf = args(perfil).replace(/'[^']*'/g, "''").split(',');
        const cshape = ent.get(perfil)!.startsWith('IFCCSHAPE');
        const X = Number(pf[cshape ? 4 : 3]);
        const Yd = Number(pf[cshape ? 3 : 4]);
        const ifc: number[][] = [];
        for (const t of [0, 1]) for (const sx of [-0.5, 0.5]) for (const sy of [-0.5, 0.5]) ifc.push(soma(P, L, esc(A, t * D), esc(R, sx * X), esc(Y, sy * Yd)));
        // o que o 3D desenha: caixa no centro, girada pelo quatérnio do motor
        const q = p.rotX ? quatEixo([1, 0, 0], p.rotX) : p.rotZ ? quatEixo([0, 0, 1], p.rotZ) : null;
        const tres: number[][] = [];
        for (const a1 of [-0.5, 0.5]) for (const b1 of [-0.5, 0.5]) for (const c1 of [-0.5, 0.5]) {
          const v: [number, number, number] = [a1 * p.s[0], b1 * p.s[1], c1 * p.s[2]];
          const g = q ? girar(q, v) : v;
          const w = soma(p.c, g);
          tres.push([w[0], -w[2], w[1]]);
        }
        expect(`${c.produto} ${p.classe} ${chave(ifc)}`).toBe(`${c.produto} ${p.classe} ${chave(tres)}`);
      }
    }
  });
});

describe('peças por etapa da montagem', () => {
  it('soma das quantidades e dos pesos = todas as peças, em todos os produtos', () => {
    for (const produto of ['portaPaletes', 'driveIn', 'dinamico', 'mezanino', 'autoportante'] as const) {
      const c = configPadrao();
      c.produto = produto;
      const pecas = pecasDoProjeto(c);
      const etapas = pecasPorEtapa(c);
      const n = etapas.reduce((s, e) => s + e.itens.reduce((t, i) => t + i.quantidade, 0), 0);
      const kg = etapas.reduce((s, e) => s + e.itens.reduce((t, i) => t + i.pesoKg, 0), 0);
      expect(`${produto} ${n}`).toBe(`${produto} ${pecas.length}`);
      expect(Math.round(kg)).toBe(Math.round(pecas.reduce((s, p) => s + (p.pesoKg ?? 0), 0)));
      // etapas em ordem e sem repetir
      expect(etapas.every((e, i) => i === 0 || e.etapa > etapas[i - 1].etapa)).toBe(true);
    }
  });
  it('porta-paletes: colunas agrupadas por altura, longarinas por comprimento', () => {
    const c = configPadrao();
    const quadros = pecasPorEtapa(c).find((e) => e.titulo === 'Quadros')!;
    const col = quadros.itens.filter((i) => i.nome === 'Coluna');
    expect(col.length).toBe(1);
    expect(col[0].comprimento).toBe(c.dimensoes.altura);
    const n1 = pecasPorEtapa(c).find((e) => e.titulo === 'Longarinas do primeiro nível')!;
    expect(n1.itens.every((i) => i.nome === 'Longarina')).toBe(true);
  });
});

describe('BIM: conjuntos montados', () => {
  it('cada quadro vira um IfcElementAssembly; toda peça está num conjunto ou direto no pavimento, uma vez só', () => {
    for (const produto of ['portaPaletes', 'driveIn', 'mezanino'] as const) {
      const c = configPadrao();
      c.produto = produto;
      const pecas = pecasDoProjeto(c);
      const s = gerarIfc(c, pecas);
      const conjuntos = [...s.matchAll(/^(#\d+)=IFCELEMENTASSEMBLY\(/gm)].map((m) => m[1]);
      expect(`${produto} ${conjuntos.length}`).toBe(`${produto} ${new Set(pecas.map((p) => p.conjunto).filter(Boolean)).size}`);
      if (produto === 'portaPaletes') expect(conjuntos.length).toBe(geometria(c).fileiras.reduce((n, f) => n + f.quadrosX.length, 0));
      const lista = (txt: string) => txt.replace(/'[^']*'/g, '').match(/#\d+/g) ?? [];
      const elementos = [...s.matchAll(ELEMENTOS_IFC)].length;
      const naObra = [...s.matchAll(/IFCRELCONTAINEDINSPATIALSTRUCTURE\((.*)\);$/gm)].flatMap((m) => lista(m[1]).slice(0, -1));
      const agregadas = [...s.matchAll(/IFCRELAGGREGATES\((.*)\);$/gm)].map((m) => lista(m[1])).filter((l) => conjuntos.includes(l[0] ?? "")).flatMap((l) => l.slice(1));
      const todas = [...naObra, ...agregadas];
      expect(new Set(todas).size).toBe(todas.length);
      expect(`${produto} ${todas.length}`).toBe(`${produto} ${elementos + conjuntos.length}`);
    }
  });
});

describe('peças por etapa (.csv)', () => {
  it('uma linha por item, com BOM e cabeçalho', () => {
    const c = configPadrao();
    const csv = pecasPorEtapaCsv(c);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    const linhas = csv.trimEnd().split('\r\n');
    expect(linhas[0].startsWith('\uFEFFEtapa;Peça;')).toBe(true);
    expect(linhas.length - 3).toBe(pecasPorEtapa(c).reduce((n, e) => n + e.itens.length, 0)); // cabeçalho, total e prazo
    expect(linhas.at(-1)!.startsWith("Prazo de referência")).toBe(true);
    expect(linhas.some((l) => l.startsWith('2. Quadros;Coluna;'))).toBe(true);
  });
});

describe('prazo de montagem de referência', () => {
  it('soma das etapas = total; mais estrutura, mais tempo; equipe maior, menos dias', () => {
    const c = configPadrao();
    const p = prazoMontagem(c);
    expect(Math.round(pecasPorEtapa(c).reduce((s, e) => s + e.horas, 0))).toBe(Math.round(p.horas));
    expect(p.dias).toBe(Math.ceil(p.horas / (4 * 8)));
    expect(prazoMontagem(c, 8).dias <= p.dias).toBe(true);
    const maior = configPadrao();
    maior.layout.blocos.forEach((b) => (b.modulos *= 2));
    expect(prazoMontagem(maior).horas > p.horas).toBe(true);
    for (const produto of ['driveIn', 'dinamico', 'mezanino', 'autoportante'] as const) {
      const x = configPadrao();
      x.produto = produto;
      expect(`${produto} ${prazoMontagem(x).horas > 0}`).toBe(`${produto} true`);
    }
  });
});

describe('proposta: prazo de montagem', () => {
  it('aparece quando a montagem é nossa e some quando é do cliente', () => {
    const empresa = { nome: 'X' } as Parameters<typeof conteudoProposta>[1];
    const c = configPadrao();
    const achar = (cfg: RackConfig) => conteudoProposta(cfg, empresa).blocos.flatMap((b) => (b.tipo === 'pares' ? b.itens : [])).find(([k]) => k === 'Prazo de montagem');
    expect(achar(c)?.[1]).toBe(`cerca de ${prazoMontagem(c).dias} dia(s) útil(eis) no local, com equipe de 4 montadores (estimativa)`);
    c.proposta.montagem = 'naoInclusa';
    expect(achar(c)).toBe(undefined);
  });
});

describe('equipe de montagem', () => {
  it('vem da proposta, é normalizada e muda o prazo', () => {
    const c = configPadrao();
    expect(c.proposta.equipeMontagem).toBe(4);
    const p4 = prazoMontagem(c);
    c.proposta.equipeMontagem = 8;
    const n = normalizar(JSON.parse(JSON.stringify(c)));
    expect(n.proposta.equipeMontagem).toBe(8);
    expect(prazoMontagem(n).equipe).toBe(8);
    expect(prazoMontagem(n).dias).toBe(Math.ceil(p4.horas / (8 * 8)));
    expect(normalizar({ ...JSON.parse(JSON.stringify(c)), proposta: { equipeMontagem: 0 } }).proposta.equipeMontagem >= 1).toBe(true);
  });
});

describe('cronograma de referência', () => {
  it('etapas em sequência, sem buraco, terminando no total de horas da equipe', () => {
    for (const produto of ['portaPaletes', 'mezanino'] as const) {
      const c = configPadrao();
      c.produto = produto;
      const cr = cronogramaMontagem(c);
      expect(cr[0].inicio).toBe(0);
      expect(cr.every((e, i) => e.fim > e.inicio && (i === 0 || Math.abs(e.inicio - cr[i - 1].fim) < 1e-9))).toBe(true);
      const p = prazoMontagem(c);
      expect(Math.abs(cr.at(-1)!.fim - p.horas / (p.equipe * 8)) < 1e-6).toBe(true);
      expect(Math.ceil(cr.at(-1)!.fim - 1e-9)).toBe(p.dias);
    }
  });
});

describe('comparar soluções: aço e montagem', () => {
  it('cada solução traz o aço e o prazo de montagem', () => {
    for (const s of compararSolucoes(configPadrao(), 30000, 20000, 10000)) {
      expect(`${s.produto} ${(s.acoKg ?? 0) > 0} ${(s.diasMontagem ?? 0) >= 1}`).toBe(`${s.produto} true true`);
      expect(Math.round(s.acoKg!)).toBe(Math.round(pecasDoProjeto(s.cfg).reduce((t, p) => t + (p.pesoKg ?? 0), 0)));
    }
  });
});

describe('produtividade da equipe', () => {
  it('120% monta em menos horas; o padrão é 100%', () => {
    const c = configPadrao();
    expect(c.proposta.produtividadeMontagem).toBe(100);
    const h100 = prazoMontagem(c).horas;
    c.proposta.produtividadeMontagem = 200;
    expect(Math.abs(prazoMontagem(c).horas - h100 / 2) < 1e-9).toBe(true);
    expect(Math.abs(pecasPorEtapa(c).reduce((s, e) => s + e.horas, 0) - h100 / 2) < 1e-6).toBe(true);
    expect(normalizar({ ...JSON.parse(JSON.stringify(c)), proposta: { produtividadeMontagem: 9999 } }).proposta.produtividadeMontagem).toBe(400);
  });
});

describe('banco de peças', () => {
  it('toda peça que aparece num produto tem ficha, e a ficha cita o produto', () => {
    for (const produto of ['portaPaletes', 'autoportante', 'driveIn', 'dinamico', 'pushBack', 'mezanino'] as const) {
      const c = configPadrao();
      c.produto = produto;
      if (produto === 'portaPaletes') ajustarModulo(c, c.layout.blocos[0].id, 1, (a) => (a.travX = true));
      const classes = [...new Set(pecasDoProjeto(c).map((p) => p.classe))];
      for (const cl of classes) {
        const f = fichaDaClasse(cl);
        expect(`${produto}/${cl} ${!!f}`).toBe(`${produto}/${cl} true`);
        expect(`${produto}/${cl} ${f!.produtos.includes(produto)}`).toBe(`${produto}/${cl} true`);
      }
    }
  });
  it('fichas completas e sem classe repetida', () => {
    const classes = BANCO_PECAS.map((f) => f.classe).filter(Boolean);
    expect(new Set(classes).size).toBe(classes.length);
    for (const f of BANCO_PECAS) expect(`${f.nome} ${[f.oQueE, f.funcao, f.ondeVai, f.comoMonta, f.cuidados].every((t) => t.length > 20) && f.produtos.length > 0}`).toBe(`${f.nome} true`);
    for (const p of ['portaPaletes', 'autoportante', 'driveIn', 'dinamico', 'pushBack', 'mezanino'] as const) expect(fichasDoProduto(p).length > 3).toBe(true);
  });
});

describe('busca no catálogo de peças', () => {
  it('acha pelos outros nomes e sem acento', () => {
    const nomes = (b: string) => BANCO_PECAS.filter((f) => fichaBate(f, b)).map((f) => f.nome);
    expect(nomes('montante').includes('Coluna')).toBe(true);
    expect(nomes('parabolt').includes('Chumbador')).toBe(true);
    expect(nomes('TRAVA DE SEGURANCA').includes('Trava de segurança da longarina')).toBe(true);
    expect(nomes('').length).toBe(BANCO_PECAS.length);
    expect(nomes('zzzz').length).toBe(0);
    expect(semAcento('Tração Ç')).toBe('tracao c');
  });
});

describe('planilha do banco de peças', () => {
  it('uma linha por peça, com a quantidade do projeto em cada produto', () => {
    const csv = bancoPecasCsv(configPadrao());
    const linhas = csv.replace('﻿', '').trim().split('\r\n');
    expect(linhas.length).toBe(BANCO_PECAS.length + 1);
    expect(linhas[0].startsWith('Peça;Também chamada de;Usada em')).toBe(true);
    const coluna = linhas.find((l) => l.startsWith('Coluna;'))!;
    const n = Number(coluna.split(';').at(-6));
    expect(n > 0).toBe(true);
  });
});

describe('espalhar o tipo de um módulo para outros', () => {
  it('mesma posição em todos os blocos, bloco inteiro e blocos escolhidos', () => {
    const c = configPadrao();
    while (c.layout.blocos.length < 3) c.layout.blocos.push({ ...structuredClone(c.layout.blocos[0]), id: `b${c.layout.blocos.length}`, especiais: [] });
    const nMods = c.layout.blocos[0].modulos;
    const base = [{ bloco: 0, mod: 1 }];
    expect(alvosEspalhar(c, base, 'posicao').length).toBe(2);
    expect(alvosEspalhar(c, base, 'bloco').length).toBe(nMods - 1);
    expect(JSON.stringify(alvosEspalhar(c, base, 'blocos', [2, 0, 2]))).toBe(JSON.stringify([{ bloco: 2, mod: 1 }]));
    definirTipoModulo(c, c.layout.blocos[0], 1, 'tunel');
    expect(copiarTipoPara(c, base[0], alvosEspalhar(c, base, 'posicao'))).toBe(2);
    expect(c.layout.blocos.every((b) => b.especiais.some((e) => e.indice === 1 && e.tipo === 'tunel'))).toBe(true);
    // de novo: nada muda
    expect(copiarTipoPara(c, base[0], alvosEspalhar(c, base, 'posicao'))).toBe(0);
    // um normal leva o normal (desfaz os túneis)
    expect(copiarTipoPara(c, { bloco: 0, mod: 0 }, [{ bloco: 1, mod: 1 }])).toBe(1);
    expect(c.layout.blocos[1].especiais.length).toBe(0);
  });
});

describe('banco de produtos', () => {
  it('uma página por perfil e por peça, com capítulos e ids únicos', () => {
    const ps = paginasBanco();
    expect(new Set(ps.map((p) => p.id)).size).toBe(ps.length);
    expect(ps.filter((p) => p.tipo === 'coluna').length > 0 && ps.filter((p) => p.tipo === 'longarina').length > 0).toBe(true);
    // toda peça do banco (menos coluna e longarina, que têm páginas por perfil) tem página
    for (const f of BANCO_PECAS) if (f.classe !== 'coluna' && f.classe !== 'longarina') expect(ps.some((p) => p.ficha === f)).toBe(true);
    expect(capituloDaFicha(BANCO_PECAS.find((f) => f.nome === 'Chumbador')!)).toBe('Base e fixação');
  });
  it('contas iguais às do pré-cálculo', () => {
    const c = configPadrao();
    const pl = { id: 'X', nome: 'X', h: 100, b: 50, espessuras: [2] };
    const p = passosPesoLongarina(pl, 2, 1000);
    // A = 2·2·(100+50−4) = 584 mm² → 4,58 kg/m
    expect(Math.round(p.kgm * 100)).toBe(458);
    expect(passosCapacidadeLongarina(pl, 2, 280, 2300).capacidade > 0).toBe(true);
    const pc = { id: 'Y', nome: 'Y', b: 100, d: 70, espessuras: [2] };
    expect(Math.round(passosPesoColuna(pc, 2, 1000).kgm * 100)).toBe(377);
    const cap = passosCapacidadeColuna(pc, 2, 280, 1500, 1000);
    expect(cap.capacidade > 0 && cap.passos.length === 8).toBe(true);
    expect(amostraDaClasse(c, 'sapata', ['portaPaletes'])?.peca.classe).toBe('sapata');
  });
});

describe('trocar o tipo de um módulo e tipos lado a lado', () => {
  it('um módulo vira o tipo de outro (B01 → A01 e A01 → B01)', () => {
    const c = configPadrao();
    definirTipoModulo(c, c.layout.blocos[0], 1, 'tunel');
    ajustarModulo(c, c.layout.blocos[0].id, 1, (a) => (a.travX = true));
    const t = tiposDeModulo(c);
    const codTunel = t.codigoDe(0, 1);
    const codNormal = t.codigoDe(0, 0);
    expect(codTunel !== codNormal).toBe(true);
    // o módulo 3 vira túnel com travamento em X
    const r = converterParaTipo(c, [{ bloco: 0, mod: 3 }], codTunel);
    expect(r.mudados).toBe(1);
    expect(r.diferentes.length).toBe(0);
    const t2 = tiposDeModulo(c);
    expect(t2.codigoDe(0, 3)).toBe(t2.codigoDe(0, 1));
    expect(modulosDoTipo(c, t2.codigoDe(0, 1)).length).toBe(2);
    // e os dois voltam a ser normais
    const r2 = converterParaTipo(c, modulosDoTipo(c, t2.codigoDe(0, 1)), t2.codigoDe(0, 0));
    expect(r2.mudados).toBe(2);
    expect(tiposDeModulo(c).tipos.length).toBe(1);
    expect(c.layout.blocos[0].especiais.length).toBe(0);
    expect(c.ajustes.length).toBe(0);
  });
  it('códigos da vista: um tipo, uma letra ou todos', () => {
    const c = configPadrao();
    definirTipoModulo(c, c.layout.blocos[0], 1, 'tunel');
    const todos = tiposDeModulo(c).tipos.map((x) => x.codigo);
    expect(JSON.stringify(codigosDaVista(c, '*'))).toBe(JSON.stringify(todos));
    expect(codigosDaVista(c, 'A*')!.every((x) => x.startsWith('A'))).toBe(true);
    expect(codigosDaVista(c, 'Z99')).toBe(null);
    expect(desenhoVista('frontal', c, { bloco: 0, sel: null, tipo: '*' }).split('data-tipo=').length - 1).toBe(todos.length);
  });
});

describe('catálogo de peças → banco de produtos', () => {
  it('toda ficha leva a uma página do livro', () => {
    const ids = new Set(paginasBanco().map((p) => p.id));
    for (const f of BANCO_PECAS) expect(`${f.nome}: ${ids.has(idPaginaDaFicha(f))}`).toBe(`${f.nome}: true`);
  });
});

describe('perfis do projeto no banco de produtos', () => {
  it('marca a coluna e as longarinas usadas', () => {
    const c = configPadrao();
    const ps = paginasBanco();
    const col = ps.find((p) => p.tipo === 'coluna' && p.perfilId === c.coluna.perfilId)!;
    expect(usoDoPerfil(c, col)?.espessuras[0]).toBe(c.coluna.espessura);
    expect(ps.filter((p) => p.tipo === 'coluna' && usoDoPerfil(c, p)).length).toBe(1);
    const lg = ps.find((p) => p.tipo === 'longarina' && p.perfilId === c.planos[0].longarinaId)!;
    expect(usoDoPerfil(c, lg)!.espessuras.includes(c.planos[0].espessura)).toBe(true);
    c.produto = 'mezanino';
    expect(usoDoPerfil(c, col)).toBe(null);
  });
});

describe('modo rápido com os blocos montados à mão', () => {
  it('a montagem mantém um bloco só, mesmo com um galpão grande', () => {
    const c = configPadrao();
    c.galpao.comprimento = 60000;
    c.galpao.largura = 40000;
    c.cenario.galpao = true;
    c.layout.blocos = [{ id: 'b1', tipo: 'simples', modulos: 3, especiais: [], corredorApos: null }];
    c.rapido.objetivo = 'blocos';
    const r = montarArmazem(c);
    expect(c.layout.blocos.length).toBe(1);
    expect(c.layout.blocos[0].modulos).toBe(3);
    expect(r.posicoes > 0).toBe(true);
    // sem a opção, o galpão refaz o arranjo
    c.rapido.objetivo = 'encher';
    montarArmazem(c);
    expect(c.layout.blocos.length > 1).toBe(true);
  });
});

describe('blocos à mão maiores que o galpão', () => {
  it('a montagem avisa que o galpão foi ampliado', () => {
    const c = configPadrao();
    c.galpao.comprimento = 10000;
    c.galpao.largura = 10000;
    c.cenario.galpao = true;
    c.layout.blocos = [{ id: 'b1', tipo: 'simples', modulos: 20, especiais: [], corredorApos: null }];
    c.rapido.objetivo = 'blocos';
    const r = montarArmazem(c);
    expect(r.avisos.some((a) => a.includes('não cabem no galpão'))).toBe(true);
  });
});

describe('teste rápido da central de aprendizado', () => {
  it('quatro opções diferentes, a certa entre elas, e a pista não entrega o nome', () => {
    let semente = 7;
    const r = () => ((semente = (semente * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 200; i++) {
      const p = gerarPergunta(r);
      expect(p.opcoes.length).toBe(4);
      expect(new Set(p.opcoes.map((f) => f.nome)).size).toBe(4);
      expect(p.certa >= 0 && p.certa < 4).toBe(true);
      const certa = p.opcoes[p.certa];
      if (!p.pista.startsWith('"')) expect(p.pista.toLowerCase().includes(certa.nome.toLowerCase())).toBe(false);
    }
  });
  it('troca o nome da peça por "esta peça"', () => {
    const f = BANCO_PECAS.find((x) => x.nome === 'Coluna')!;
    expect(semONome('A coluna leva o peso; cada coluna tem furos da coluna.', f)).toBe('Esta peça leva o peso; cada esta peça tem furos desta peça.');
  });
});

describe('imagens do catálogo', () => {
  it('toda peça com 3D aparece em algum produto (acessórios opcionais ligados só para as imagens)', () => {
    const c = configPadrao();
    const tem = new Set<string>();
    for (const p of ['portaPaletes', 'driveIn', 'dinamico', 'pushBack', 'autoportante', 'mezanino'] as const) for (const x of pecasDoProjeto(paraImagens(comProduto(c, p)))) tem.add(x.classe);
    expect(BANCO_PECAS.filter((f) => f.classe && !tem.has(f.classe)).map((f) => f.nome).join(', ')).toBe('');
    // o projeto em si não muda
    expect(c.estrutura.limitadorFundo).toBe(configPadrao().estrutura.limitadorFundo);
  });
});
