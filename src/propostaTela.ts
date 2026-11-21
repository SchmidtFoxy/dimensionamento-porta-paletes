// Tela da proposta comercial: janela para preencher os dados da empresa e as condições, e as duas
// saídas — PDF (impressão do navegador) e Word (.docx). O conteúdo vem de proposta.ts.

import { MIME_DOCX, baixar, nomeArquivo } from './documentos.ts';
import { bytesDeDataUrl, gerarPropostaDocx } from './docxProposta.ts';
import { type Empresa, guardarEmpresa, lerEmpresa } from './empresa.ts';
import type { RackConfig } from './modelo.ts';
import { type ChaveImagem, type DocumentoProposta, brl, conteudoProposta, numeroProposta, totaisProposta } from './proposta.ts';
import { campo, campoArea, campoCheck, campoNumero, campoSelect, campoTexto, h, type Ctx } from './painel.ts';
import { svgAutonomo, svgComEstilo } from './vistas2d.ts';
import { resumoProduto } from './produtos.ts';
import { svgPlantaGalpaoAutonomo } from './plantaGalpao.ts';

type Imagens = Partial<Record<ChaveImagem | string, string>>;

/** Limites dos campos numéricos (os mesmos do saneamento em modelo.ts) */
const LIMITES_PROPOSTA = { validade: [1, 365], desconto: [0, 100], valor: [0, 1e9] } as const;

/** Planta 2D (SVG do próprio configurador) convertida em PNG, para o Word e para a impressão. */
export async function plantaPng(cfg: RackConfig, svgPronto?: string): Promise<string | null> {
  try {
    const svg = svgPronto ?? svgAutonomo('planta', cfg, 0);
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    const img = new Image();
    await new Promise<void>((ok, erro) => {
      img.onload = () => ok();
      img.onerror = () => erro(new Error('svg'));
      img.src = url;
    });
    const largura = 1600;
    const altura = Math.max(1, Math.round((largura * (img.naturalHeight || 900)) / (img.naturalWidth || 1600)));
    const c = document.createElement('canvas');
    c.width = largura;
    c.height = altura;
    const g = c.getContext('2d')!;
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, largura, altura);
    g.drawImage(img, 0, 0, largura, altura);
    URL.revokeObjectURL(url);
    return c.toDataURL('image/png');
  } catch {
    return null;
  }
}

/** Logo enviada pelo usuário: qualquer imagem vira PNG de até 600 px no lado maior. */
async function lerLogo(arquivo: File): Promise<string | null> {
  const url = URL.createObjectURL(arquivo);
  try {
    const img = new Image();
    await new Promise<void>((ok, erro) => {
      img.onload = () => ok();
      img.onerror = () => erro(new Error('imagem'));
      img.src = url;
    });
    const k = Math.min(1, 600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/png');
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// ---------------------------------------------------------------- versão para impressão

export function montarPropostaHtml(doc: DocumentoProposta, imagens: Imagens): HTMLElement {
  const e = doc.empresa;
  const pares = (itens: [string, string][]) => h('dl', { class: 'prop-pares' }, ...itens.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]));
  const corpo = doc.blocos.map((b) => {
    switch (b.tipo) {
      case 'titulo':
        return h('h2', {}, b.texto);
      case 'subtitulo':
        return h('h3', {}, b.texto);
      case 'lista':
        return h('ul', {}, ...b.itens.map((x) => h('li', {}, x)));
      case 'paragrafo':
        return h('p', { class: b.fraco ? 'prop-fraco' : '' }, b.texto);
      case 'quebra':
        return h('div', { class: 'rel-quebra' });
      case 'pares':
        return pares(b.itens);
      case 'tabela':
        return h(
          'table',
          { class: 'prop-tabela' },
          h('thead', {}, h('tr', {}, ...b.cabecalho.map((c, i) => h('th', { class: b.numericas.includes(i) ? 'num' : '' }, c)))),
          h('tbody', {}, ...b.linhas.map((l) => h('tr', {}, ...l.map((c, i) => h('td', { class: b.numericas.includes(i) ? 'num' : '' }, c))))),
          h('tfoot', {}, ...b.totais.map(([k, v], i) => h('tr', { class: i === b.totais.length - 1 ? 'prop-total' : '' }, h('td', { colspan: b.cabecalho.length - 1, class: 'num' }, k), h('td', { class: 'num' }, v)))),
        );
      case 'imagem':
        return imagens[b.chave] ? h('figure', { class: 'prop-figura' }, h('img', { src: imagens[b.chave]!, alt: b.legenda }), h('figcaption', {}, b.legenda)) : null;
      case 'assinaturas':
        return h('div', { class: 'prop-assinaturas' }, ...b.pessoas.map(([nome, papel]) => h('div', {}, h('b', {}, nome), h('span', {}, papel))));
    }
  });
  const contatos = [e.cnpj && `CNPJ ${e.cnpj}`, e.endereco, [e.telefone, e.email].filter(Boolean).join(' · '), e.site].filter(Boolean);
  return h(
    'div',
    { class: 'rc-relatorio rc-proposta', style: `--cor-prop:${e.cor}` },
    h(
      'header',
      { class: 'prop-topo' },
      e.logo ? h('img', { class: 'prop-logo', src: e.logo, alt: '' }) : h('span', {}),
      h('div', { class: 'prop-empresa' }, h('b', {}, e.nome), ...contatos.map((c) => h('span', {}, c))),
    ),
    h('h1', {}, doc.titulo),
    pares(doc.capa),
    ...corpo,
    doc.rodape ? h('footer', { class: 'prop-rodape' }, doc.rodape) : null,
  );
}

function imprimir(el: HTMLElement): void {
  document.querySelectorAll('body > .rc-relatorio').forEach((x) => x.remove());
  document.body.append(el);
  document.body.classList.add('rc-imprimindo');
  const limpar = () => {
    document.body.classList.remove('rc-imprimindo');
    el.remove();
    window.removeEventListener('afterprint', limpar);
  };
  window.addEventListener('afterprint', limpar);
  // espera as imagens entrarem no layout antes de abrir a impressão
  const pendentes = [...el.querySelectorAll('img')].filter((i) => !i.complete).map((i) => new Promise((ok) => i.addEventListener('load', ok, { once: true })));
  void Promise.all(pendentes).then(() => setTimeout(() => window.print(), 80));
}

// ---------------------------------------------------------------- janela

export interface OpcoesProposta {
  /** Imagens 3D da cena (vazio se não houver 3D) */
  capturar3d: () => Partial<Record<'galpao' | 'planta', string>>;
  avisar: (texto: string) => void;
}

export function abrirProposta(raiz: HTMLElement, ctx: Ctx, opcoes: OpcoesProposta): void {
  let empresa: Empresa = lerEmpresa();
  const corpo = h('div', { class: 'rc-prop-corpo' });
  const btnPdf = h('button', { type: 'button', class: 'rc-btn primario' }, 'Gerar PDF');
  const btnWord = h('button', { type: 'button', class: 'rc-btn primario' }, 'Gerar Word');
  const entradaLogo = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/svg+xml', hidden: true });
  const dlg = h(
    'dialog',
    { class: 'rc-dialogo rc-dialogo-proposta' },
    h(
      'div',
      { class: 'rc-calc' },
      h('header', {}, h('h2', {}, 'Proposta comercial'), h('span', { class: 'rc-espaco' }), h('button', { type: 'button', class: 'rc-icone neutro', 'aria-label': 'Fechar', onclick: () => dlg.close() }, '✕')),
      corpo,
      h('footer', {}, h('button', { type: 'button', class: 'rc-btn', onclick: () => dlg.close() }, 'Fechar'), btnWord, btnPdf),
    ),
    entradaLogo,
  );

  const mudarEmpresa = (fn: (e: Empresa) => void, redesenhar = false) => {
    fn(empresa);
    if (!guardarEmpresa(empresa)) opcoes.avisar('Não foi possível guardar os dados da empresa neste navegador.');
    empresa = lerEmpresa();
    if (redesenhar) desenhar();
  };
  const mudar = (fn: (c: RackConfig) => void, redesenhar = false) => {
    ctx.alterar(fn);
    if (redesenhar) desenhar();
    else atualizarTotais();
  };
  const elTotais = h('p', { class: 'rc-nota' });
  const atualizarTotais = () => {
    const t = totaisProposta(ctx.cfg);
    const semPreco = t.itens.every((i) => !i.unitario);
    elTotais.replaceChildren(
      semPreco
        ? 'Os itens da estrutura estão sem preço: cadastre os preços unitários na etapa Resumo (Orçamento). Enquanto isso, a proposta sai com as quantidades e os extras.'
        : `Estrutura e acessórios ${brl(t.subtotal - t.extras.reduce((s, x) => s + x.valor, 0))}`,
      h('br'),
      h('b', {}, `Total da proposta: ${t.total ? brl(t.total) : 'a definir'}`),
      t.desconto ? ` (desconto de ${brl(t.desconto)})` : '',
    );
  };

  entradaLogo.addEventListener('change', async () => {
    const arq = entradaLogo.files?.[0];
    entradaLogo.value = '';
    if (!arq) return;
    const logo = await lerLogo(arq);
    if (!logo) opcoes.avisar('Não consegui ler essa imagem. Use PNG ou JPEG.');
    else mudarEmpresa((e) => (e.logo = logo), true);
  });

  function desenhar(): void {
    const cfg = ctx.cfg;
    const p = cfg.proposta;
    const sec = (titulo: string, ...filhos: (Node | false | null)[]) => h('section', { class: 'rc-secao' }, h('h3', {}, titulo), ...filhos.filter((f): f is Node => !!f));
    const grade = (...filhos: Node[]) => h('div', { class: 'rc-grade' }, ...filhos);
    const extras = h(
      'div',
      { class: 'rc-prop-extras' },
      ...p.extras.map((x, i) =>
        h(
          'div',
          { class: 'rc-prop-extra' },
          campoTexto('Item à parte', x.descricao, (v) => mudar((c) => (c.proposta.extras[i].descricao = v)), 'ex.: Frete, Projeto e ART'),
          campoNumero('Valor', x.valor, LIMITES_PROPOSTA.valor, (v) => mudar((c) => (c.proposta.extras[i].valor = v)), { un: 'R$', passo: 100 }),
          h('button', { type: 'button', class: 'rc-icone neutro', 'aria-label': 'Remover item', title: 'Remover item', onclick: () => mudar((c) => c.proposta.extras.splice(i, 1), true) }, '✕'),
        ),
      ),
      h('button', { type: 'button', class: 'rc-btn', onclick: () => mudar((c) => c.proposta.extras.push({ descricao: '', valor: 0 }), true) }, '+ Item à parte (frete, montagem, projeto…)'),
    );
    atualizarTotais();
    corpo.replaceChildren(
      h(
        'div',
        { class: 'rc-prop-colunas' },
        h(
          'div',
          {},
          sec(
            'Sua empresa',
            h('p', { class: 'rc-dica-txt' }, 'Fica guardado neste navegador e vale para todas as propostas.'),
            h(
              'div',
              { class: 'rc-prop-logo' },
              empresa.logo ? h('img', { src: empresa.logo, alt: 'Logo' }) : h('span', { class: 'rc-dica-txt' }, 'Sem logo'),
              h('button', { type: 'button', class: 'rc-btn', onclick: () => entradaLogo.click() }, empresa.logo ? 'Trocar logo' : 'Enviar logo'),
              empresa.logo && h('button', { type: 'button', class: 'rc-link', onclick: () => mudarEmpresa((e) => (e.logo = ''), true) }, 'Remover'),
            ),
            campoTexto('Nome da empresa', empresa.nome, (v) => mudarEmpresa((e) => (e.nome = v))),
            grade(
              campoTexto('CNPJ', empresa.cnpj, (v) => mudarEmpresa((e) => (e.cnpj = v))),
              campoTexto('Telefone', empresa.telefone, (v) => mudarEmpresa((e) => (e.telefone = v))),
              campoTexto('E-mail', empresa.email, (v) => mudarEmpresa((e) => (e.email = v))),
              campoTexto('Site', empresa.site, (v) => mudarEmpresa((e) => (e.site = v))),
              campoTexto('Quem assina', empresa.responsavel, (v) => mudarEmpresa((e) => (e.responsavel = v))),
              campoTexto('Cargo', empresa.cargo, (v) => mudarEmpresa((e) => (e.cargo = v))),
            ),
            campoTexto('Endereço', empresa.endereco, (v) => mudarEmpresa((e) => (e.endereco = v))),
            campo(
              'Cor da proposta',
              (() => {
                const i = h('input', { type: 'color', value: empresa.cor });
                i.addEventListener('input', () => mudarEmpresa((e) => (e.cor = i.value)));
                return i;
              })(),
            ),
          ),
          sec(
            'Proposta',
            grade(
              campoTexto('Número', p.numero, (v) => mudar((c) => (c.proposta.numero = v)), numeroProposta({ ...cfg, proposta: { ...p, numero: '' } })),
              campoNumero('Validade', p.validadeDias, LIMITES_PROPOSTA.validade, (v) => mudar((c) => (c.proposta.validadeDias = Math.round(v))), { un: 'dias' }),
            ),
            campoTexto('A/C (quem recebe no cliente)', p.aosCuidados, (v) => mudar((c) => (c.proposta.aosCuidados = v))),
            h('p', { class: 'rc-dica-txt' }, `Cliente: ${cfg.projeto.cliente || '(preencha na etapa 1)'} · data do projeto: ${cfg.projeto.data.split('-').reverse().join('/')}`),
            campoArea('Apresentação', p.apresentacao, (v) => mudar((c) => (c.proposta.apresentacao = v))),
          ),
        ),
        h(
          'div',
          {},
          sec(
            'Investimento',
            elTotais,
            campoNumero('Desconto', p.desconto, LIMITES_PROPOSTA.desconto, (v) => mudar((c) => (c.proposta.desconto = v)), { un: '%', passo: 0.5 }),
            extras,
            campoCheck('Mostrar o preço de cada item', p.detalharPrecos, (v) => mudar((c) => (c.proposta.detalharPrecos = v))),
            campoCheck('Incluir imagens 3D e planta', p.incluirImagens, (v) => mudar((c) => (c.proposta.incluirImagens = v))),
          ),
          sec(
            'Condições comerciais',
            campoTexto('Pagamento', p.pagamento, (v) => mudar((c) => (c.proposta.pagamento = v))),
            campoTexto('Prazo de entrega', p.prazoEntrega, (v) => mudar((c) => (c.proposta.prazoEntrega = v))),
            grade(
              campoSelect(
                'Montagem',
                [
                  ['inclusa', 'Inclusa no valor'],
                  ['naoInclusa', 'Não inclusa'],
                  ['aParte', 'Cobrada à parte'],
                ],
                p.montagem,
                (v) => mudar((c) => (c.proposta.montagem = v)),
              ),
              campoNumero('Montadores na equipe', p.equipeMontagem, [1, 50], (v) => mudar((c) => (c.proposta.equipeMontagem = Math.round(v))), { un: 'pessoas' }),
              campoNumero('Produtividade da equipe', p.produtividadeMontagem, [25, 400], (v) => mudar((c) => (c.proposta.produtividadeMontagem = Math.round(v))), { un: '%', passo: 5 }),
              campoSelect(
                'Frete',
                [
                  ['incluso', 'Incluso (CIF)'],
                  ['fob', 'Por conta do cliente (FOB)'],
                  ['aParte', 'Cobrado à parte'],
                ],
                p.frete,
                (v) => mudar((c) => (c.proposta.frete = v)),
              ),
            ),
            campoTexto('Impostos', p.impostos, (v) => mudar((c) => (c.proposta.impostos = v))),
            campoTexto('Garantia', p.garantia, (v) => mudar((c) => (c.proposta.garantia = v))),
            campoArea('Observações', p.observacoes, (v) => mudar((c) => (c.proposta.observacoes = v)), 'ex.: escopo não inclui obras civis'),
          ),
        ),
      ),
    );
  }

  /** Junta as imagens que a proposta usa (só se a opção estiver ligada). */
  async function imagens(): Promise<Imagens> {
    if (!ctx.cfg.proposta.incluirImagens) return {};
    const tres = opcoes.capturar3d();
    const prod = resumoProduto(ctx.cfg);
    const desenho = await plantaPng(ctx.cfg, prod ? svgComEstilo(prod.desenho('planta')) : undefined);
    const implantacao = ctx.cfg.cenario.galpao && !prod ? await plantaPng(ctx.cfg, svgPlantaGalpaoAutonomo(ctx.cfg)) : null;
    return { ...tres, ...(desenho ? { desenho } : {}), ...(implantacao ? { implantacao } : {}) };
  }
  const avisoSemEmpresa = () => {
    if (!empresa.nome) opcoes.avisar('Dica: preencha o nome da sua empresa para ele sair no cabeçalho da proposta.');
  };

  btnPdf.addEventListener('click', async () => {
    avisoSemEmpresa();
    const doc = conteudoProposta(ctx.cfg, empresa);
    const el = montarPropostaHtml(doc, await imagens());
    dlg.close();
    imprimir(el);
  });
  btnWord.addEventListener('click', async () => {
    avisoSemEmpresa();
    const doc = conteudoProposta(ctx.cfg, empresa);
    const im = await imagens();
    const bytes = (Object.entries(im) as [ChaveImagem, string][]).reduce<Partial<Record<ChaveImagem, Uint8Array>>>((acc, [k, url]) => {
      const b = bytesDeDataUrl(url);
      if (b) acc[k] = b;
      return acc;
    }, {});
    const docx = gerarPropostaDocx(doc, bytes, empresa.logo ? bytesDeDataUrl(empresa.logo) : null);
    baixar(docx, nomeArquivo(ctx.cfg, `Proposta ${numeroProposta(ctx.cfg)}`, 'docx'), MIME_DOCX);
  });

  dlg.addEventListener('close', () => dlg.remove());
  raiz.append(dlg);
  desenhar();
  dlg.showModal();
}
