// Central de aprendizado: um lugar só para aprender sobre todos os produtos e as peças. Junta o que já existe
// espalhado pelos menus (que continuam lá): os produtos com imagem 3D, o banco de produtos, o catálogo de
// peças, os manuais (montagem, técnico, didático), a montagem em 3D, o glossário dos outros nomes das peças e
// a segurança, com uma trilha sugerida para quem está chegando (o progresso fica neste navegador).

import type { ClassePeca } from './bim.ts';
import { BANCO_PECAS, PRODUTO_DIDATICO, fichasDoProduto } from './bancoPecas.ts';
import { idPaginaDaFicha, paginasBanco } from './bancoProdutos.ts';
import { fichaBate } from './catalogoPecasTela.ts';
import { SEGURANCA } from './manualPecas.ts';
import { PRODUTOS, type Produto, type RackConfig } from './modelo.ts';
import { h } from './painel.ts';
import { icone, type NomeIcone } from './icones.ts';
import { gerarPergunta, pecasComImagem, perguntaDeImagem } from './quiz.ts';

const CHAVE_QUIZ = 'rack-configurador:quiz';
/** Placar do teste: acertos, total e as peças erradas (para revisar), do mais recente para o mais antigo */
interface Placar {
  acertos: number;
  total: number;
  erros: string[];
}
function lerPlacar(): Placar {
  try {
    const p = JSON.parse(localStorage.getItem(CHAVE_QUIZ) ?? 'null') as { acertos?: unknown; total?: unknown; erros?: unknown } | null;
    if (p && typeof p.acertos === 'number' && typeof p.total === 'number')
      return { acertos: p.acertos, total: p.total, erros: Array.isArray(p.erros) ? p.erros.filter((x): x is string => typeof x === 'string') : [] };
  } catch {
    /* sem placar guardado */
  }
  return { acertos: 0, total: 0, erros: [] };
}

/** O teste conta como feito na trilha: pelo menos 10 perguntas e 80% de acertos */
const testeAprovado = (p: Placar) => p.total >= 10 && p.acertos / p.total >= 0.8;

export interface ApiCentral {
  atual: () => RackConfig;
  /** Imagem 3D de uma classe em destaque na estrutura do produto */
  imagem3d?: (cfg: RackConfig, classe: ClassePeca, produto: Produto) => string | undefined;
  banco: (inicio?: string) => void;
  catalogo: (produto?: Produto | 'todas') => void;
  manualDidatico: (produtos: Produto[]) => void;
  manualDidaticoWord: (produtos: Produto[]) => void;
  manualMontagem: () => void;
  manualTecnico: () => void;
  manualTecnicoWord: () => void;
  planilhaBanco: () => void;
  /** Ações que fecham a central (usam a tela principal) */
  montagem3d: () => void;
  tour: () => void;
  solucoes: () => void;
}

/** Peça que mais "mostra" cada produto na imagem de capa */
const CLASSE_CAPA: Record<Produto, ClassePeca> = {
  portaPaletes: 'longarina',
  driveIn: 'trilho',
  dinamico: 'pista',
  pushBack: 'pista',
  autoportante: 'terca',
  mezanino: 'pisoMezanino',
};

const CHAVE_TRILHA = 'rack-configurador:trilha';
const TRILHA: { id: string; titulo: string; texto: string }[] = [
  { id: 'produtos', titulo: 'Conheça os 6 produtos', texto: 'O que cada um é e como o palete é acessado. Abra o manual didático de pelo menos um.' },
  { id: 'pecas', titulo: 'Aprenda as peças', texto: 'No banco de produtos: coluna, longarina, sapata e travamentos, com desenhos, peso e capacidade.' },
  { id: 'nomes', titulo: 'Os outros nomes', texto: 'Montante, viga, garra, parabolt… a mesma peça com nomes diferentes na obra e com o cliente.' },
  { id: 'montagem', titulo: 'Veja a montagem', texto: 'A montagem em 3D peça por peça e o manual de montagem do projeto aberto.' },
  { id: 'quiz', titulo: 'Teste o que aprendeu', texto: 'Perguntas rápidas sobre as peças: acerte pelo menos 8 de 10.' },
  { id: 'seguranca', titulo: 'Segurança', texto: 'As regras básicas, antes de ir para a obra.' },
];

function lerTrilha(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(CHAVE_TRILHA) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}
function gravarTrilha(s: Set<string>): void {
  try {
    localStorage.setItem(CHAVE_TRILHA, JSON.stringify([...s]));
  } catch {
    /* sem armazenamento: o progresso vale só nesta janela */
  }
}

export function abrirCentral(raiz: HTMLElement, api: ApiCentral): void {
  const cfg = api.atual();
  const feitos = lerTrilha();
  const paginas = paginasBanco();
  const fechar = () => dlg.close();
  const eFechar = (fn: () => void) => () => {
    fechar();
    fn();
  };

  // ---- trilha
  const trilha = h('ol', { class: 'ca-trilha' });
  const desenharTrilha = () =>
    trilha.replaceChildren(
      ...TRILHA.map((p, i) => {
        const ok = feitos.has(p.id);
        return h(
          'li',
          { class: ok ? 'feito' : '' },
          h(
            'button',
            {
              type: 'button',
              class: 'ca-passo',
              'aria-pressed': String(ok),
              title: ok ? 'Marcar como não feito' : 'Marcar como feito',
              onclick: () => {
                if (ok) feitos.delete(p.id);
                else feitos.add(p.id);
                gravarTrilha(feitos);
                desenharTrilha();
              },
            },
            ok ? '✓' : String(i + 1),
          ),
          h('a', { href: `#ca-${p.id}`, onclick: (ev: Event) => (ev.preventDefault(), dlg.querySelector(`#ca-${p.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })) }, h('b', {}, p.titulo), h('span', {}, p.texto)),
        );
      }),
      h('li', { class: 'ca-progresso' }, `${feitos.size} de ${TRILHA.length} feitos`),
    );
  desenharTrilha();

  // ---- produtos (imagens 3D geradas uma a uma depois que a janela aparece)
  const fila: (() => void)[] = [];
  const cartoesProduto = PRODUTOS.map(([id]) => {
    const p = id as Produto;
    const d = PRODUTO_DIDATICO[p];
    const img = h('div', { class: 'ca-prod-img' }, h('span', {}, api.imagem3d ? 'Gerando a imagem 3D…' : ''));
    if (api.imagem3d)
      fila.push(() => {
        const src = api.imagem3d!(cfg, CLASSE_CAPA[p], p);
        img.replaceChildren(src ? h('img', { src, alt: `${d.nome} em 3D` }) : h('span', {}, ''));
      });
    return h(
      'article',
      { class: `ca-prod${p === cfg.produto ? ' atual' : ''}` },
      img,
      h('h4', {}, d.nome, p === cfg.produto ? h('small', { class: 'ca-tag' }, 'projeto aberto') : null),
      h('p', {}, d.texto),
      h('p', { class: 'ca-fraco' }, h('b', {}, 'Acesso: '), d.acesso),
      h('p', { class: 'ca-fraco' }, `${fichasDoProduto(p).length} tipos de peça`),
      h(
        'div',
        { class: 'ca-acoes' },
        h('button', { type: 'button', class: 'rc-btn', onclick: () => api.catalogo(p) }, icone('porca'), 'Peças'),
        h('button', { type: 'button', class: 'rc-btn', onclick: () => api.manualDidatico([p]), title: 'Manual didático deste produto (imprimir / PDF)' }, icone('documento'), 'Manual'),
        h('button', { type: 'button', class: 'rc-btn', onclick: () => api.manualDidaticoWord([p]), title: 'Manual didático em Word' }, 'Word'),
      ),
    );
  });

  // ---- glossário
  const campo = h('input', { type: 'search', class: 'rc-pecas-busca', placeholder: 'Buscar um nome (ex.: montante, viga, garra, parabolt)…', 'aria-label': 'Buscar no glossário' }) as HTMLInputElement;
  const lista = h('div', { class: 'ca-glossario' });
  const desenharGlossario = () => {
    const achadas = BANCO_PECAS.filter((f) => fichaBate(f, campo.value) && (campo.value.trim() || f.tambem));
    lista.replaceChildren(
      ...achadas.map((f) =>
        h(
          'button',
          { type: 'button', class: 'ca-termo', onclick: () => api.banco(idPaginaDaFicha(f)), title: 'Abrir no banco de produtos' },
          h('b', {}, f.nome),
          f.tambem ? h('small', {}, `também: ${f.tambem}`) : null,
          h('span', {}, f.oQueE),
        ),
      ),
      ...(achadas.length ? [] : [h('p', { class: 'ca-fraco' }, 'Nenhuma peça com esse nome.')]),
    );
  };
  campo.addEventListener('input', desenharGlossario);
  desenharGlossario();

  // ---- teste rápido
  const placar = lerPlacar();
  const placarEl = h('p', { class: 'ca-quiz-placar' });
  const desenharPlacar = () =>
    placarEl.replaceChildren(
      ...([
      h('b', {}, `${placar.acertos} de ${placar.total}`),
      ' acertos',
      placar.total ? ` (${Math.round((placar.acertos / placar.total) * 100)}%)` : '',
      placar.total
        ? h(
            'button',
            {
              type: 'button',
              class: 'ri-link',
              onclick: () => {
                placar.acertos = 0;
                placar.total = 0;
                placar.erros = [];
                gravarPlacar();
                desenharPlacar();
              },
            },
            'zerar',
          )
        : null,
      ].filter((x): x is HTMLElement | string => !!x)),
    );
  const revisarEl = h('div', { class: 'ca-revisar' });
  const desenharRevisar = () => {
    const nomes = placar.erros.slice(0, 8);
    revisarEl.hidden = !nomes.length;
    revisarEl.replaceChildren(
      h('span', { class: 'rc-peca-onde-rot' }, 'Peças para revisar'),
      ...nomes.map((n) => {
        const f = BANCO_PECAS.find((x) => x.nome === n);
        return f ? h('button', { type: 'button', class: 'rc-chip-prod', title: 'Abrir no banco de produtos', onclick: () => api.banco(idPaginaDaFicha(f)) }, n) : null;
      }).filter((x): x is HTMLButtonElement => !!x),
    );
  };
  const gravarPlacar = () => {
    try {
      localStorage.setItem(CHAVE_QUIZ, JSON.stringify(placar));
    } catch {
      /* sem armazenamento: o placar vale só nesta janela */
    }
  };
  const caixaQuiz = h('div', { class: 'ca-quiz' });
  let recentes: string[] = [];
  const imagensQuiz = new Map<string, string>();
  const novaPergunta = (): void => {
    // uma em cada três, quando há 3D: a peça em destaque numa imagem de verdade da estrutura
    let imagem: string | undefined;
    let p = gerarPergunta(Math.random, recentes);
    if (api.imagem3d && Math.random() < 0.34) {
      const pool = pecasComImagem().filter((x) => !recentes.includes(x.nome));
      const f = pool[Math.floor(Math.random() * pool.length)];
      if (f?.classe) {
        const produto = f.produtos.includes(cfg.produto) ? cfg.produto : f.produtos[0];
        const chave = `${produto}:${f.classe}`;
        imagem = imagensQuiz.get(chave) ?? api.imagem3d(cfg, f.classe, produto);
        if (imagem) {
          imagensQuiz.set(chave, imagem);
          p = perguntaDeImagem(f);
        }
      }
    }
    const certa = p.opcoes[p.certa];
    recentes = [...recentes, certa.nome].slice(-6);
    let respondida = false;
    const resultado = h('div', { class: 'ca-quiz-resultado', hidden: true });
    const botoes: HTMLButtonElement[] = p.opcoes.map((f, i) =>
      h(
        'button',
        {
          type: 'button',
          class: 'ca-quiz-op',
          onclick: () => {
            if (respondida) return;
            respondida = true;
            const ok = i === p.certa;
            placar.total++;
            if (ok) {
              placar.acertos++;
              placar.erros = placar.erros.filter((n) => n !== certa.nome);
            } else placar.erros = [certa.nome, ...placar.erros.filter((n) => n !== certa.nome)].slice(0, 12);
            gravarPlacar();
            desenharPlacar();
            desenharRevisar();
            // 80% em 10 perguntas ou mais: o passo da trilha fica marcado
            if (testeAprovado(placar) && !feitos.has('quiz')) {
              feitos.add('quiz');
              gravarTrilha(feitos);
              desenharTrilha();
            }
            botoes.forEach((b, k) => {
              b.classList.toggle('certa', k === p.certa);
              b.classList.toggle('errada', k === i && !ok);
              b.disabled = true;
            });
            resultado.hidden = false;
            resultado.classList.toggle('ok', ok);
            resultado.replaceChildren(
              ...[
              h('b', {}, ok ? 'Certo!' : `Era: ${certa.nome}`),
              h('p', {}, certa.oQueE),
              certa.tambem ? h('p', { class: 'ca-fraco' }, `Também chamada de: ${certa.tambem}`) : null,
              h(
                'div',
                { class: 'ca-acoes' },
                h('button', { type: 'button', class: 'rc-btn ri-btn-ic', onclick: () => api.banco(idPaginaDaFicha(certa)) }, icone('livro'), 'Ver no banco de produtos'),
                h('button', { type: 'button', class: 'rc-btn primario ri-btn-seta', onclick: novaPergunta }, 'Próxima pergunta', icone('seta')),
              ),
              ].filter((x): x is HTMLElement => !!x),
            );
          },
        },
        f.nome,
      ),
    );
    caixaQuiz.replaceChildren(
      h('p', { class: 'ca-quiz-enunciado' }, p.enunciado),
      imagem ? h('img', { class: 'ca-quiz-img', src: imagem, alt: 'Estrutura com uma peça em destaque' }) : h('blockquote', { class: 'ca-quiz-pista' }, p.pista),
      h('div', { class: 'ca-quiz-ops' }, ...botoes),
      resultado,
    );
  };
  desenharPlacar();
  desenharRevisar();
  novaPergunta();

  const cartao = (ico: NomeIcone, titulo: string, texto: string, onclick: () => void, extra?: HTMLElement | null) =>
    h('div', { class: 'ca-cartao' }, h('button', { type: 'button', class: 'ca-cartao-btn', onclick }, icone(ico, 'ca-cartao-ic'), h('b', {}, titulo), h('span', {}, texto)), extra ?? null);

  const secao = (id: string, titulo: string, sub: string, ...filhos: (HTMLElement | null)[]) =>
    h('section', { class: 'ca-secao', id: `ca-${id}` }, h('h3', {}, titulo), sub ? h('p', { class: 'ca-fraco' }, sub) : null, ...filhos);

  const capitulos = [...new Set(paginas.map((p) => p.capitulo))].filter((c) => c !== 'Início');
  const NAV: [string, string][] = [
    ['produtos', 'Produtos'],
    ['pecas', 'Peças e detalhes técnicos'],
    ['montagem', 'Montagem e manuais'],
    ['nomes', 'Glossário'],
    ['quiz', 'Teste'],
    ['seguranca', 'Segurança'],
  ];

  const corpo = h(
    'div',
    { class: 'ca-corpo' },
    h(
      'section',
      { class: 'ca-secao ca-boasvindas' },
      h('h3', {}, 'Trilha para quem está chegando'),
      h('p', { class: 'ca-fraco' }, 'Siga na ordem e marque o que já fez (fica salvo neste navegador). Tudo aqui também está nos menus Projeto e Documentos.'),
      trilha,
    ),
    secao('produtos', 'Os produtos', 'Cada estrutura com a peça que mais a caracteriza em destaque (rosa), montada com as medidas do projeto aberto.', h('div', { class: 'ca-prods' }, ...cartoesProduto)),
    secao(
      'pecas',
      'Peças e detalhes técnicos',
      `${paginas.length} páginas no banco de produtos, ${BANCO_PECAS.length} peças no catálogo.`,
      h(
        'div',
        { class: 'ca-cartoes' },
        cartao('livro', 'Banco de produtos', 'O livro das peças: desenhos cotados, imagem 3D, peso e capacidade passo a passo, todas as chapas.', () => api.banco()),
        cartao('porca', 'Catálogo de peças', 'Cada peça de cada produto, com imagem, onde vai e quanto o projeto aberto usa. Busca pelos outros nomes.', () => api.catalogo('todas')),
        cartao('documento', 'Catálogo completo (PDF)', 'Todos os produtos e peças num documento só, para imprimir.', () => api.manualDidatico(PRODUTOS.map(([id]) => id as Produto))),
        cartao('tabela', 'Planilha do banco de peças', 'CSV com cada peça, outros nomes, textos e quantidades do projeto por produto.', api.planilhaBanco),
      ),
      h('p', { class: 'ca-fraco ca-caps-titulo' }, 'Ir direto a um capítulo do banco:'),
      h('div', { class: 'ca-chips' }, ...capitulos.map((c) => h('button', { type: 'button', class: 'ca-chip', onclick: () => api.banco(paginas.find((p) => p.capitulo === c)?.id) }, c))),
    ),
    secao(
      'montagem',
      'Montagem e manuais',
      `Do projeto aberto (${PRODUTO_DIDATICO[cfg.produto].nome}${cfg.projeto.nome ? `, "${cfg.projeto.nome}"` : ''}).`,
      h(
        'div',
        { class: 'ca-cartoes' },
        cartao('guindaste', 'Montagem em 3D', 'A estrutura se monta sozinha: o primeiro quadro peça por peça, depois o resto. Dá para gravar vídeo.', eFechar(api.montagem3d)),
        cartao('documento', 'Manual de montagem', 'Etapas com imagens, peças por etapa e prazo de referência (imprimir / PDF).', api.manualMontagem),
        cartao('livro', 'Manual técnico completo', 'Projeto, cálculo, desenhos, lista de peças e montagem.', api.manualTecnico, h('button', { type: 'button', class: 'rc-link', onclick: api.manualTecnicoWord }, 'versão Word')),
        cartao('comparar', 'Comparar soluções', 'Para um mesmo espaço: quantas posições, aço e prazo de cada produto.', eFechar(api.solucoes)),
        cartao('bussola', 'Tour guiado da tela', 'O que é cada parte do configurador.', eFechar(api.tour)),
      ),
    ),
    secao('nomes', 'Glossário: os outros nomes', 'Clique numa peça para abrir a página dela no banco de produtos.', campo, lista),
    secao('quiz', 'Teste o que aprendeu', 'Perguntas sobre as peças, geradas do banco de peças. O placar fica salvo neste navegador; com 80% de acertos em 10 perguntas, o passo da trilha fica marcado.', placarEl, revisarEl, caixaQuiz),
    secao(
      'seguranca',
      'Segurança: o básico',
      '',
      h('ul', { class: 'man-checklist ca-seguranca' }, ...SEGURANCA.map((t) => h('li', {}, h('span', { class: 'man-check', 'aria-hidden': 'true' }), t))),
      h('p', { class: 'ca-fraco' }, 'Material de referência e treinamento: perfis, cargas e procedimentos de cada obra são os do projeto e da engenharia.'),
    ),
  );

  const nav = h(
    'nav',
    { class: 'ca-nav', 'aria-label': 'Seções' },
    ...NAV.map(([id, nome]) => h('button', { type: 'button', onclick: () => corpo.querySelector(`#ca-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }, nome)),
  );

  const dlg = h(
    'dialog',
    { class: 'rc-dialogo rc-dialogo-grande ca-janela' },
    h(
      'div',
      { class: 'ca-livro' },
      h('header', { class: 'bp-topo' }, h('h2', { class: 'ca-titulo' }, icone('capelo'), 'Central de aprendizado'), h('span', { class: 'rc-dica-txt' }, 'tudo sobre os produtos e as peças, num lugar só'), h('span', { class: 'rc-espaco' }), h('button', { type: 'button', class: 'rc-icone neutro', 'aria-label': 'Fechar', onclick: fechar }, '✕')),
      nav,
      corpo,
    ),
  );
  dlg.addEventListener('close', () => {
    fila.length = 0;
    dlg.remove();
  });
  raiz.append(dlg);
  dlg.showModal();
  // imagens dos produtos, uma por vez, sem travar a janela
  const proxima = () => {
    const f = fila.shift();
    if (!f || !dlg.isConnected) return;
    f();
    setTimeout(proxima, 30);
  };
  setTimeout(proxima, 80);
}
