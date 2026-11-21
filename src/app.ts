// Ponto de entrada do configurador. Independe de framework: monta-se em qualquer <div>.
//
//   const inst = RackConfigurator.mount(document.getElementById('rack'), {
//     config: jsonVindoDaApi,           // opcional
//     onChange: (cfg) => salvar(cfg),   // opcional
//   });
//   inst.getConfig();  inst.setConfig(json);  inst.destruir();

import './estilo.css';
import { quantitativos, todosPlanos, verificar } from './calculo.ts';
import { abrirCalculador } from './calculador.ts';
import { type EstadoMontagem, type VistasExtras, Cena3D, miniaturasCarga } from './cena3d.ts';
import { cenario } from './cenario.ts';
import { enderecosCsv } from './enderecos.ts';
import { minigrafico } from './graficos.ts';
import { abrirEtiquetas } from './etiquetas.ts';
import { gerarDxf } from './dxfExporta.ts';
import { encaixarNoGalpao } from './montagem.ts';
import { MIME_DOCX, MIME_XLSX, baixar, gerarChecklist, gerarDimensionamento, nomeArquivo } from './documentos.ts';
import { linkDoProjeto, projetoDoEndereco } from './link.ts';
import { PRODUTOS, baseadoEmPortaPaletes, configPadrao, normalizar, novoId, type RackConfig } from './modelo.ts';
import { criarMenuModulo, criarMenuTipo, criarMenuVarios, type ModuloSelecionado } from './menuModulo.ts';
import { ETAPAS, etapaProjeto, h, type Ctx, type EtapaRender, type ModoAssistente } from './painel.ts';
import { ETAPAS_RAPIDAS } from './etapasRapidas.ts';
import { criarGaveta } from './gaveta.ts';
import { projetoDemo, type EtapaDemo } from './demo.ts';
import { corDoTipo, pecasPorTipoCsv, resumoTipo, tiposDeModulo } from './tiposModulo.ts';
import { iniciarTour, type PassoTour } from './tour.ts';
import { abrirProjetos, guardarProjeto, listarProjetos } from './projetos.ts';
import { NOME_FLUXO, abrirInicio, mostrarInicioAoAbrir } from './inicio.ts';
import { abrirProposta } from './propostaTela.ts';
import { imprimirRelatorio } from './relatorio.ts';
import { imprimirManual } from './manualMontagem.ts';
import { imprimirManualTecnico } from './manualTecnico.ts';
import { docxDeDocumento, gerarManualTecnicoDocx } from './manualTecnicoWord.ts';
import { abrirRevisoes, salvarRevisao } from './revisoes.ts';
import { abrirSolucoes } from './solucoesTela.ts';
import { abrirCatalogoPecas, comProduto, paraImagens } from './catalogoPecasTela.ts';
import { abrirBancoProdutos } from './bancoProdutosTela.ts';
import { abrirCentral } from './centralTela.ts';
import { icone } from './icones.ts';
import { bancoPecasCsv } from './catalogoPecasTela.ts';
import { idPaginaDaFicha } from './bancoProdutos.ts';
import { fichasDoProduto } from './bancoPecas.ts';
import { type ImagensProduto, imprimirManualPecas, montarManualPecas } from './manualPecas.ts';
import { ETAPAS_DRIVEIN } from './etapasDriveIn.ts';
import { ajustarDriveInAoPalete, desenhoDriveIn, quantitativosDriveIn, renderVistaDriveIn, verificarDriveIn } from './driveIn.ts';
import { imprimirRelatorioProduto } from './relatorioDriveIn.ts';
import { ETAPAS_FLUXO } from './etapasFluxo.ts';
import { etapaCobertura } from './etapaAutoportante.ts';
import { ETAPAS_MEZANINO } from './etapasMezanino.ts';
import { listaPecasCsv, resumoProduto } from './produtos.ts';
import { pecasDoProjeto, pecasPorEtapa, pecasPorEtapaCsv } from './bimProdutos.ts';
import { gerarIfc } from './ifc.ts';
import { dxfDeDesenhos } from './dxfDeSvg.ts';
import { desenhoMezanino, geometriaMezanino, quantitativosMezanino, renderVistaMezanino, verificarMezanino } from './mezanino.ts';
import { NOME_SISTEMA, ajustarFluxoAoPalete, desenhoFluxo, fluxoDe, quantitativosFluxo, renderVistaFluxo, sistemaDe, verificarFluxo } from './fluxo.ts';
import { lerEmpresa } from './empresa.ts';
import { nomeDaSelecaoTipo, svgComEstilo, renderVista, svgAutonomo, type Vista2D } from './vistas2d.ts';

export type { RackConfig } from './modelo.ts';
export { configPadrao, normalizar } from './modelo.ts';
export { geometria, quantitativos, verificar } from './calculo.ts';
export { calcularLayout } from './calculador.ts';
export { catalogoAtual, definirCatalogo } from './catalogo.ts';
export { dadosChecklist, gerarChecklist, gerarDimensionamento, linhasDimensionamento } from './documentos.ts';
export { codificarProjeto, decodificarProjeto } from './link.ts';

declare const __VERSAO__: string;
export const VERSAO: string = typeof __VERSAO__ === 'string' ? __VERSAO__ : 'dev';

export interface OpcoesMount {
  /** Configuração inicial (JSON no formato RackConfig). */
  config?: unknown;
  /** Guarda a configuração no localStorage do navegador. */
  persistir?: boolean;
  /** Abre o projeto que vier no endereço (#p=...) e habilita "Copiar link do projeto". */
  linkNoEndereco?: boolean;
  /** Chamado a cada alteração feita pelo usuário. */
  onChange?: (cfg: RackConfig) => void;
}

export interface Instancia {
  getConfig(): RackConfig;
  setConfig(config: unknown): void;
  irParaEtapa(indice: number): void;
  desfazer(): void;
  refazer(): void;
  destruir(): void;
}

type Vista = '3d' | Vista2D;
const CHAVE = 'rack-configurador:v1';
const CHAVE_ID = 'rack-configurador:id';
const CHAVE_APARENCIA = 'rack-configurador:aparencia';
/** Projeto do usuário guardado enquanto o tour mostra o exemplo */
const CHAVE_ANTES_DEMO = 'rack-configurador:antes-demo';
const MAX_HISTORICO = 100;
const VISTAS: [Vista, string][] = [
  ['3d', '3D'],
  ['frontal', 'Frontal'],
  ['lateral', 'Lateral'],
  ['planta', 'Planta baixa'],
  ['modulos', 'Módulos'],
];
const NOME_VISTA: Record<Vista2D, string> = { frontal: 'Vista frontal', lateral: 'Vista lateral', planta: 'Planta baixa', modulos: 'Tipos de módulo' };

export function mount(raiz: HTMLElement, opcoes: OpcoesMount = {}): Instancia {
  const salvoLocal = lerSalvo();
  const doLink = opcoes.linkNoEndereco ? projetoDoEndereco(location.hash) : null;
  let cfg: RackConfig = normalizar(opcoes.config ?? doLink ?? salvoLocal ?? configPadrao());
  let etapa = 0;
  // modo do assistente: preferência do navegador; quem chega pela primeira vez começa no rápido
  const CHAVE_MODO = 'rack-configurator:modo';
  let modo: ModoAssistente = 'rapido';
  try {
    const m = localStorage.getItem(CHAVE_MODO);
    if (m === 'completo' || m === 'checklist' || m === 'dimensionar') modo = m;
  } catch {
    /* sem preferência */
  }
  // fluxos: só as etapas de um trabalho
  const IDS_FLUXO: Partial<Record<ModoAssistente, string[]>> = {
    checklist: ['projeto', 'galpao', 'paletes', 'checklist'],
    dimensionar: ['layout', 'dimensoes', 'colunas', 'planos', 'paletes', 'resumo'],
  };
  const etapas = () => {
    if (cfg.produto === 'driveIn') return ETAPAS_DRIVEIN;
    if (cfg.produto === 'dinamico' || cfg.produto === 'pushBack') return ETAPAS_FLUXO;
    if (cfg.produto === 'mezanino') return ETAPAS_MEZANINO;
    // autoportante: as etapas do porta-paletes, com a cobertura no lugar do galpão
    if (cfg.produto === 'autoportante') return ETAPAS.map((e) => (e.id === 'galpao' ? etapaCobertura : e));
    if (modo === 'rapido') return ETAPAS_RAPIDAS;
    const ids = IDS_FLUXO[modo];
    return ids ? ids.map((id) => [etapaProjeto, ...ETAPAS].find((e) => e.id === id)!) : ETAPAS;
  };
  /** Etapa em uso (o índice pode ter ficado além do fim ao trocar de produto ou de modo) */
  const etapaAtual = () => {
    const lista = etapas();
    return lista[Math.max(0, Math.min(etapa, lista.length - 1))];
  };
  let vista: Vista = '3d';
  let planoSelId: string | null = cfg.planos[0]?.id ?? null;
  let painelAtual: EtapaRender | null = null;
  let vistaBloco = 0;
  /** Frontal / lateral de um tipo de módulo só (A01…); null = bloco ou estrutura */
  let vistaTipo: string | null = null;
  let conjuntoEdicao: string | null = null;
  let modSel: { bloco: number; mod: number; id: string; nivel: string | null } | null = null;
  // vários módulos selecionados na planta / frontal (Shift/Ctrl + clique ou "Selecionar vários")
  let varios: ModuloSelecionado[] = [];
  let selecionando = false;
  let elMenu: HTMLElement | null = null;
  /** Aviso na vista 3D com o tipo de módulo em foco */
  const elFocoTipo = h('div', { class: 'rc-foco-tipo', hidden: true, role: 'status' });

  /** Item da lista de projetos salvos a que o projeto de trabalho está ligado (null = não está na lista) */
  let idProjeto: string | null = null;
  if (opcoes.persistir && !doLink && !opcoes.config) {
    try {
      idProjeto = localStorage.getItem(CHAVE_ID);
    } catch {
      /* sem armazenamento */
    }
  }
  function vincularProjeto(id: string | null): void {
    idProjeto = id;
    queueMicrotask(marcaSalvo); // a marca é criada mais abaixo, no mount
    try {
      if (id) localStorage.setItem(CHAVE_ID, id);
      else localStorage.removeItem(CHAVE_ID);
    } catch {
      /* sem armazenamento */
    }
  }

  // histórico para desfazer / refazer (fotos do projeto em JSON)
  let passado: string[] = [];
  let futuro: string[] = [];
  // o histórico fica também na sessão da aba: um F5 (ou o recarregar do navegador) não perde o desfazer
  const CHAVE_HISTORICO = 'rack-configurador:historico';
  if (opcoes.persistir)
    try {
      const salvo = JSON.parse(sessionStorage.getItem(CHAVE_HISTORICO) ?? 'null') as { passado?: unknown; futuro?: unknown } | null;
      const textos = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
      if (salvo) {
        passado = textos(salvo.passado);
        futuro = textos(salvo.futuro);
      }
    } catch {
      /* sem sessão: o histórico vale só nesta página */
    }
  let tempoHistorico = 0;
  function guardarHistorico(): void {
    if (!opcoes.persistir) return;
    clearTimeout(tempoHistorico);
    tempoHistorico = window.setTimeout(() => {
      try {
        sessionStorage.setItem(CHAVE_HISTORICO, JSON.stringify({ passado: passado.slice(-40), futuro: futuro.slice(-40) }));
      } catch {
        /* sessão cheia: o histórico fica só na memória */
      }
    }, 400);
  }
  let ultimoRegistro = 0;

  function lerSalvo(): unknown {
    if (!opcoes.persistir) return null;
    try {
      // a página fechou no meio do tour: o projeto do usuário volta no lugar do exemplo
      const antes = localStorage.getItem(CHAVE_ANTES_DEMO);
      if (antes) {
        localStorage.removeItem(CHAVE_ANTES_DEMO);
        const { cfg: salvo, id, modo: m } = JSON.parse(antes) as { cfg: unknown; id: string | null; modo?: string };
        localStorage.setItem(CHAVE, JSON.stringify(salvo));
        if (m) localStorage.setItem('rack-configurator:modo', m);
        if (id) localStorage.setItem(CHAVE_ID, id);
        return salvo;
      }
      const s = localStorage.getItem(CHAVE);
      return s ? JSON.parse(s) : null;
    } catch {
      return null;
    }
  }
  function salvar(): void {
    if (!opcoes.persistir) return;
    try {
      localStorage.setItem(CHAVE, JSON.stringify(cfg));
      // se o projeto de trabalho é um item da lista de projetos salvos, mantém o item em dia
      if (idProjeto) guardarProjeto(cfg, idProjeto);
    } catch {
      /* armazenamento indisponível: segue sem persistir */
    }
  }

  // ------------------------------------------------------------ estrutura da interface
  const elPassos = h('nav', { class: 'rc-passos', 'aria-label': 'Etapas' });
  const elTitulo = h('h2', {});
  const elPergunta = h('p', {});
  const elEtapa = h('div', { class: 'rc-etapa' });
  const btnVoltar = h('button', { type: 'button', class: 'rc-btn', onclick: () => irParaEtapa(etapa - 1) }, '← Voltar');
  const btnAvancar = h('button', { type: 'button', class: 'rc-btn primario', onclick: () => irParaEtapa(etapa + 1) }, 'Avançar →');
  const btnDesfazer = h('button', { type: 'button', class: 'rc-btn', title: 'Desfazer (Ctrl+Z)', 'aria-label': 'Desfazer', onclick: () => desfazer() }, '↶');
  const btnRefazer = h('button', { type: 'button', class: 'rc-btn', title: 'Refazer (Ctrl+Y)', 'aria-label': 'Refazer', onclick: () => refazer() }, '↷');

  const elAbas = h('div', { class: 'rc-abas', role: 'tablist' });
  const el3d = h('div', { class: 'rc-3d' });
  const el2d = h('div', { class: 'rc-2d', hidden: true });
  const elLegenda = h('div', { class: 'rc-legenda' });
  const elStatus = h('div', { class: 'rc-status' });
  const elNome = h('span', { class: 'rc-nome' });
  // se o projeto está na lista de projetos salvos (e se atualiza sozinho) ou só neste navegador
  const elSalvo = h('button', { type: 'button', class: 'rc-salvo', onclick: () => salvarNaLista() });
  function marcaSalvo(): void {
    if (!opcoes.persistir) {
      elSalvo.hidden = true;
      return;
    }
    elSalvo.textContent = idProjeto ? '● salvo' : '○ salvar';
    elSalvo.classList.toggle('ok', !!idProjeto);
    elSalvo.title = idProjeto ? 'Está em "Projetos salvos" e se atualiza sozinho a cada mudança' : 'Salvar em "Projetos salvos" (Ctrl+S) para reabrir depois';
  }
  marcaSalvo();
  /** Miniatura do 3D (JPEG de 240 px) para a lista de projetos salvos; null sem 3D */
  function miniatura3d(): string | undefined {
    const jpg = cena?.miniatura(240);
    return jpg && jpg.length > 200 && jpg.length < 60000 ? jpg : undefined;
  }

  /** Ctrl+S: guarda o projeto na lista de projetos salvos (se já está, avisa que se atualiza sozinho) */
  function salvarNaLista(): void {
    if (!opcoes.persistir) return;
    if (idProjeto) {
      guardarProjeto(cfg, idProjeto, localStorage, miniatura3d());
      avisar(`"${cfg.projeto.nome}" está salvo: ele se atualiza sozinho a cada mudança.`);
      return;
    }
    const id = guardarProjeto(cfg, null, localStorage, miniatura3d());
    if (!id) return avisar('Não foi possível salvar (armazenamento do navegador cheio ou bloqueado).');
    vincularProjeto(id);
    avisar(`"${cfg.projeto.nome}" salvo em Projetos salvos. Para abrir outro depois: Início ou Projeto → Projetos salvos.`);
  }
  const elAviso = h('div', { class: 'rc-toast', role: 'status', hidden: true });
  const btnTema = h('button', { type: 'button', class: 'rc-btn', onclick: () => definirAparencia({ claro: !aparencia.claro }) });
  // alternância entre o modo rápido (4 perguntas) e o completo (todas as etapas técnicas)
  // painel das etapas: dá para esconder e deixar a vista ocupar a tela toda
  const btnOcultarPainel = h('button', { type: 'button', class: 'rc-icone neutro rc-btn-ocultar', title: 'Ocultar o painel (a vista ocupa a tela)', 'aria-label': 'Ocultar o painel', onclick: () => alternarPainel(true) }, '⟨');
  const btnMostrarPainel = h('button', { type: 'button', class: 'rc-btn rc-btn-mostrar-painel', title: 'Mostrar o painel das etapas', onclick: () => alternarPainel(false) }, '☰ Etapas');
  // alça da gaveta (só aparece no celular)
  const elAlca = h('div', { class: 'rc-alca', role: 'button', tabindex: '0', 'aria-label': 'Arraste para subir ou descer o painel; toque para abrir ou recolher' }, h('i'));
  const btnAprender = h('button', { type: 'button', class: 'rc-btn rc-btn-aprender', title: 'Central de aprendizado: produtos, peças, manuais, montagem, glossário e segurança num lugar só', onclick: () => central() }, icone('capelo'), 'Aprender');
  const btnAjuda = h('button', { type: 'button', class: 'rc-btn rc-btn-ajuda', title: 'Tour guiado: o que é cada parte da tela', 'aria-label': 'Tour guiado', onclick: () => abrirTour() }, '?');
  const btnRapido = h('button', { type: 'button', title: 'Poucas perguntas, o resto é automático', onclick: () => mudarModo('rapido') }, 'Rápido');
  const btnCompleto = h('button', { type: 'button', title: 'Todas as etapas técnicas', onclick: () => mudarModo('completo') }, 'Completo');
  const elModo = h('div', { class: 'rc-seg rc-modo', role: 'group', 'aria-label': 'Modo do assistente' }, btnRapido, btnCompleto);
  const btnInicio = h('button', { type: 'button', class: 'rc-btn', title: 'Início: escolher o que fazer (projeto rápido, checklist, dimensionamento, reabrir um projeto)', onclick: () => inicio() }, '⌂', h('span', { class: 'rc-rotulo-largo' }, ' Início'));
  const elFluxo = h('div', { class: 'rc-fluxo', hidden: true });
  const btnVidro = h('button', { type: 'button', class: 'rc-btn', title: 'Liga ou desliga o efeito de vidro da interface', onclick: () => definirAparencia({ vidro: !aparencia.vidro }) }, '◇', h('span', { class: 'rc-rotulo-largo' }, ' Vidro'));
  const btnLetras = h('button', { type: 'button', class: 'rc-btn rc-btn-letras', title: 'Letras grandes: aumenta textos e botões do painel, dos menus e das janelas', 'aria-label': 'Letras grandes', onclick: () => definirAparencia({ grande: !aparencia.grande }) }, 'A', h('span', { class: 'rc-letras-mais' }, 'A'));
  const btnVista = h('button', { type: 'button', class: 'rc-btn rc-btn-vista', onclick: () => alternarVistaRecolhida() });
  const btnCheia = h('button', { type: 'button', class: 'rc-btn rc-btn-cheia', onclick: () => void alternarTelaCheia() }, '⛶ Tela cheia');
  const btnPlanta = h('button', { type: 'button', class: 'rc-btn', title: 'Ver o galpão de cima, como uma planta baixa', onclick: () => cena?.irPara('planta') }, '▦ Planta');
  const btnAndar = h('button', { type: 'button', class: 'rc-btn', title: 'Andar pelo galpão em primeira pessoa', onclick: () => cena?.alternarCaminhada() }, '🚶 Andar');
  const btnGalpao = h(
    'button',
    { type: 'button', class: 'rc-btn', title: 'Mostra ou esconde o galpão em volta da estrutura', onclick: () => ctx.alterar((c) => (c.cenario.galpao = !c.cenario.galpao), true) },
    '⌂ Galpão',
  );
  const btnSimular = h('button', { type: 'button', class: 'rc-btn', title: 'Simula a operação: caminhões, empilhadeiras e pessoas', onclick: () => alternarSimulacao() }, '▶ Simular');
  // giroscópio: só aparece em aparelhos de toque que têm o sensor
  const temGiro = window.matchMedia('(pointer: coarse)').matches && 'DeviceOrientationEvent' in window;
  const btnGiro = h('button', { type: 'button', class: 'rc-btn', hidden: !temGiro, 'aria-pressed': 'false', title: 'Liga ou desliga o giroscópio: mova o celular para olhar em volta', onclick: () => void alternarGiroscopio() }, '📱 Giroscópio');
  const btnDirigir = h('button', { type: 'button', class: 'rc-btn', title: 'Dirigir uma empilhadeira retrátil pelos corredores (mostra se o corredor comporta a máquina)', onclick: () => cena?.alternarCaminhada(!cena.andando) }, '🚜 Dirigir');
  const btnApresentar = h(
    'button',
    { type: 'button', class: 'rc-btn', title: 'Apresentação: a câmera passeia sozinha pelo armazém com a operação rodando (para reuniões). Toque na vista para parar.', onclick: () => alternarApresentacao() },
    '🎬 Apresentar',
  );
  const btnMontagem = h(
    'button',
    { type: 'button', class: 'rc-btn', title: 'Montagem em 3D: a estrutura se monta sozinha, etapa por etapa (sapatas, quadros, longarinas, travamentos e acessórios)', onclick: () => (cena?.montando ? cena.pararMontagem() : cena?.iniciarMontagem()) },
    '🏗 Montagem',
  );
  // barra da montagem em 3D: etapa, texto e controles
  const elMontTitulo = h('b', {});
  const elMontTexto = h('span', {});
  const btnMontTocar = h('button', { type: 'button', class: 'rc-btn', title: 'Pausar ou continuar', 'aria-label': 'Pausar ou continuar', onclick: () => cena?.tocarMontagem() }, '⏸');
  const btnMontAnt = h('button', { type: 'button', class: 'rc-btn', title: 'Etapa anterior', 'aria-label': 'Etapa anterior', onclick: () => cena?.etapaMontagemAnterior() }, '⏮');
  const btnMontProx = h('button', { type: 'button', class: 'rc-btn', title: 'Próxima etapa', 'aria-label': 'Próxima etapa', onclick: () => estadoMontagem && cena?.etapaMontagem(estadoMontagem.etapa + 1) }, '⏭');
  let estadoMontagem: EstadoMontagem | null = null;
  // lista das peças da etapa (o que separar), por cima da barra
  const elMontPecas = h('div', { class: 'rc-sim-graficos rc-mont-pecas', hidden: true, 'aria-label': 'Peças da etapa' });
  const btnMontPecas = h(
    'button',
    {
      type: 'button',
      class: 'rc-btn',
      'aria-pressed': 'false',
      title: 'Peças desta etapa: o que separar antes de começar',
      onclick: () => {
        elMontPecas.hidden = !elMontPecas.hidden;
        btnMontPecas.classList.toggle('ligado', !elMontPecas.hidden);
        btnMontPecas.setAttribute('aria-pressed', String(!elMontPecas.hidden));
        listaPecasEtapa();
      },
    },
    '📋 Peças',
  );
  // ---------- vídeo da montagem: a vista 3D + uma faixa com a etapa, gravados pelo próprio navegador
  let gravacao: { parar: () => void } | null = null;
  const btnMontGravar = h('button', { type: 'button', class: 'rc-btn', title: 'Grava a montagem inteira, do começo ao fim, num vídeo (.webm) com o título de cada etapa', onclick: () => (gravacao ? gravacao.parar() : gravarMontagem()) }, '⏺ Vídeo');
  function gravarMontagem(): void {
    const fonte = el3d.querySelector('canvas');
    if (!cena || !fonte || typeof MediaRecorder === 'undefined' || !('captureStream' in HTMLCanvasElement.prototype)) {
      avisar('Este navegador não grava vídeo da vista 3D. Use o Chrome ou o Edge no computador.');
      return;
    }
    const tipo = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find((t) => MediaRecorder.isTypeSupported(t));
    if (!tipo) {
      avisar('Este navegador não grava vídeo neste formato. Use o Chrome ou o Edge no computador.');
      return;
    }
    // quadro do vídeo (16:9): a vista 3D centralizada e a faixa de baixo com o projeto e a etapa
    const tela = document.createElement('canvas');
    tela.width = 1280;
    tela.height = 720;
    const g = tela.getContext('2d')!;
    const nomeProjeto = [cfg.projeto.nome, cfg.projeto.cliente].filter((x) => x.trim()).join(' · ');
    let ativo = true;
    const quadro = () => {
      if (!ativo) return;
      requestAnimationFrame(quadro);
      g.fillStyle = '#14171d';
      g.fillRect(0, 0, tela.width, tela.height);
      const alt = tela.height - 64;
      const k = Math.min(tela.width / fonte.width, alt / fonte.height);
      const w = fonte.width * k;
      const hh = fonte.height * k;
      try {
        g.drawImage(fonte, (tela.width - w) / 2, (alt - hh) / 2, w, hh);
      } catch {
        /* quadro perdido */
      }
      g.fillStyle = 'rgba(20, 23, 29, 0.92)';
      g.fillRect(0, alt, tela.width, 64);
      g.fillStyle = '#ffb07a';
      g.font = 'bold 22px Segoe UI, Arial, sans-serif';
      const e = estadoMontagem;
      g.fillText(e ? `Etapa ${e.etapa + 1} de ${e.total} · ${e.titulo}` : 'Montagem', 24, alt + 28);
      g.fillStyle = '#c9d1dc';
      g.font = '16px Segoe UI, Arial, sans-serif';
      g.fillText(nomeProjeto || 'Montagem da estrutura', 24, alt + 52);
    };
    const partes: Blob[] = [];
    const rec = new MediaRecorder(tela.captureStream(30), { mimeType: tipo, videoBitsPerSecond: 6_000_000 });
    rec.ondataavailable = (ev) => ev.data.size && partes.push(ev.data);
    rec.onstop = async () => {
      const blob = new Blob(partes, { type: tipo });
      baixar(new Uint8Array(await blob.arrayBuffer()), nomeArquivo(cfg, 'Montagem', tipo.includes('mp4') ? 'mp4' : 'webm'), tipo.split(';')[0]);
      avisar(`Vídeo da montagem baixado (${(blob.size / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB).`);
    };
    gravacao = {
      parar: () => {
        if (!gravacao) return;
        gravacao = null;
        ativo = false;
        cena?.definirTamanhoFixo(null);
        cena?.girarDevagar(false);
        btnMontGravar.textContent = '⏺ Vídeo';
        btnMontGravar.classList.remove('primario');
        if (rec.state !== 'inactive') rec.stop();
        // devolve os controles
        if (estadoMontagem) {
          btnMontTocar.disabled = false;
          btnMontAnt.disabled = estadoMontagem.etapa === 0;
          btnMontProx.disabled = estadoMontagem.etapa >= estadoMontagem.total - 1;
        }
      },
    };
    btnMontGravar.textContent = '⏹ Parar vídeo';
    btnMontGravar.classList.add('primario');
    // a vista 3D desenha no formato do vídeo enquanto grava
    cena.definirTamanhoFixo([tela.width, tela.height - 64]);
    cena.girarDevagar(!cena.cameraGuiadaAtiva);
    if (!cena.montando) cena.iniciarMontagem();
    else cena.etapaMontagem(0);
    quadro();
    rec.start(1000);
    avisar('Gravando a montagem do começo ao fim. O vídeo é baixado sozinho quando terminar.');
  }

  function listaPecasEtapa(): void {
    if (elMontPecas.hidden || !estadoMontagem) return;
    const e = pecasPorEtapa(cfg).find((x) => x.etapa === estadoMontagem!.etapa);
    elMontPecas.replaceChildren(
      h('b', {}, `Etapa ${estadoMontagem.etapa + 1} · ${estadoMontagem.titulo}`, e ? h('small', {}, ` · ≈ ${Math.max(1, Math.round(e.horas))} h × pessoa`) : null),
      e
        ? h(
            'table',
            { class: 'rc-tabela' },
            h('tbody', {}, ...e.itens.map((i) => h('tr', {}, h('td', {}, i.nome, i.perfil ? h('small', {}, ` ${i.perfil}`) : null), h('td', { class: 'num' }, `${i.comprimento.toLocaleString('pt-BR')} mm`), h('td', { class: 'num' }, h('b', {}, `${i.quantidade.toLocaleString('pt-BR')}×`))))),
          )
        : h('span', {}, 'Sem peças nesta etapa.'),
    );
  }
  const btnMontCamera = h(
    'button',
    {
      type: 'button',
      class: 'rc-btn ligado',
      'aria-pressed': 'true',
      title: 'Câmera guiada: começa de perto na primeira peça de cada etapa e depois abre para a estrutura. Mexer na vista desliga; toque aqui para ligar de novo.',
      onclick: () => cena?.definirCameraGuiada(!cena.cameraGuiadaAtiva),
    },
    '🎥 Câmera',
  );
  const elMontagem = h(
    'div',
    { class: 'rc-sim rc-montagem', hidden: true, role: 'toolbar', 'aria-label': 'Montagem em 3D' },
    elMontPecas,
    h('div', { class: 'rc-montagem-txt', 'aria-live': 'polite' }, elMontTitulo, elMontTexto),
    btnMontAnt,
    btnMontTocar,
    btnMontProx,
    btnMontCamera,
    btnMontPecas,
    btnMontGravar,
    h('button', { type: 'button', class: 'rc-btn', title: 'Sair da montagem', onclick: () => cena?.pararMontagem() }, '✕ Sair'),
  );
  const btnMedir = h('button', { type: 'button', class: 'rc-btn', title: 'Régua: clique em dois pontos da vista (piso ou estrutura) para medir a distância', onclick: () => cena?.alternarMedicao() }, '📏 Medir');
  // cores por tipo de módulo no 3D, com a legenda (A01, A02…)
  const elLegendaTipos = h('div', { class: 'rc-legenda-tipos', hidden: true, 'aria-label': 'Cores dos tipos de módulo' });
  const btnTipos = h('button', { type: 'button', class: 'rc-btn', 'aria-pressed': 'false', title: 'Pinta cada módulo com a cor do tipo dele (A01, A02…), com a legenda', onclick: () => alternarCoresTipo() }, '🎨 Tipos');
  function legendaTipos(): void {
    if (!cena?.coresPorTipo) return;
    const { tipos } = tiposDeModulo(cfg);
    elLegendaTipos.replaceChildren(
      h('b', {}, 'Tipos de módulo'),
      ...tipos.map((t, i) => h('span', { title: resumoTipo(t) }, h('i', { style: `background:${corDoTipo(i)}` }), `${t.codigo}`, h('small', {}, ` ${t.quantidade}`))),
    );
  }
  function alternarCoresTipo(): void {
    if (!cena) return;
    const ligar = !cena.coresPorTipo;
    cena.definirCorPorTipo(ligar);
    btnTipos.classList.toggle('ligado', ligar);
    btnTipos.setAttribute('aria-pressed', String(ligar));
    elLegendaTipos.hidden = !ligar;
    legendaTipos();
  }
  for (const b of [btnSimular, btnApresentar, btnAndar, btnDirigir, btnTipos, btnGalpao]) b.setAttribute('data-so-pp', '');
  btnGalpao.setAttribute('data-sem-auto', '');
  // barra do 3D em grupos com nome (Ver / Explorar / Operação): botões grandes e com contraste
  const grupo = (nome: string, ...botoes: HTMLElement[]) => h('div', { class: 'rc-ferr-grupo', role: 'group', 'aria-label': nome }, h('span', { class: 'rc-ferr-rot', 'aria-hidden': 'true' }, nome), ...botoes);
  const elFerr3d = h(
    'div',
    { class: 'rc-ferr3d', role: 'toolbar', 'aria-label': 'Ferramentas da vista 3D' },
    grupo('Ver', btnGalpao, btnPlanta, btnTipos, btnCheia, btnGiro),
    grupo('Explorar', btnAndar, btnDirigir),
    grupo('Operação', btnSimular, btnApresentar, btnMontagem),
  );
  // a altura da barra muda quando ela quebra em duas linhas: o resto da vista se posiciona abaixo dela
  new ResizeObserver(() => elFerr3d.parentElement?.style.setProperty('--alt-ferr', `${Math.ceil(elFerr3d.getBoundingClientRect().height)}px`)).observe(elFerr3d);
  // barra da simulação: pausa, velocidade, parar e indicadores
  const btnPausa = h('button', { type: 'button', class: 'rc-btn', title: 'Pausar ou continuar', onclick: () => pausarSimulacao() }, '⏸');
  const botoesVelocidade = [1, 5, 20].map((v) =>
    h('button', { type: 'button', class: `rc-btn${v === 1 ? ' ligado' : ''}`, title: `Velocidade ${v}×`, onclick: () => velocidadeSimulacao(v) }, `${v}×`),
  );
  const elIndicadores = h('div', { class: 'rc-sim-ind', 'aria-live': 'off' });
  const btnCalor = h('button', { type: 'button', class: 'rc-btn', 'aria-pressed': 'false', title: 'Mapa de calor: pinta o piso por onde empilhadeiras e pessoas mais circulam (azul = pouco, vermelho = muito)', onclick: () => alternarCalor() }, '🔥 Calor');
  // painel com a evolução dos indicadores (abre por cima da barra)
  const elGraficos = h('div', { class: 'rc-sim-graficos', hidden: true, 'aria-label': 'Gráficos da operação' });
  const btnGraficos = h(
    'button',
    {
      type: 'button',
      class: 'rc-btn',
      'aria-pressed': 'false',
      title: 'Gráficos da operação: movimentos por hora, ocupação, docas e uso das empilhadeiras ao longo do dia',
      onclick: () => {
        elGraficos.hidden = !elGraficos.hidden;
        btnGraficos.classList.toggle('ligado', !elGraficos.hidden);
        btnGraficos.setAttribute('aria-pressed', String(!elGraficos.hidden));
        mostrarIndicadores();
      },
    },
    '📈 Gráficos',
  );
  const elSim = h(
    'div',
    { class: 'rc-sim', hidden: true, role: 'toolbar', 'aria-label': 'Simulação' },
    elGraficos,
    btnPausa,
    h('div', { class: 'rc-sim-vel' }, ...botoesVelocidade),
    h('button', { type: 'button', class: 'rc-btn', title: 'Parar a simulação', onclick: () => alternarSimulacao() }, '⏹'),
    btnCalor,
    btnGraficos,
    elIndicadores,
  );
  const entradaArquivo = h('input', { type: 'file', accept: '.json,application/json', hidden: true });

  const elArea = h(
    'div',
    { class: 'rc-area' },
    el3d,
    elLegenda,
    elLegendaTipos,
    h('div', { class: 'rc-dica' }, 'Arraste para orbitar · botão direito para mover · rolagem para zoom · clique em um módulo para mudar o tipo'),
    el2d,
    elAviso,
    btnMostrarPainel,
    elSim,
    elMontagem,
    elFerr3d,
  );

  /** Menu suspenso simples da barra do topo. */
  /** Menu suspenso; um texto solto na lista vira o título de um grupo */
  function menu(rotulo: string, itens: ([string, () => void] | string)[]): HTMLElement {
    const det = h('details', { class: 'rc-menu' });
    det.append(
      h('summary', { class: 'rc-btn' }, `${rotulo} ▾`),
      h(
        'div',
        { class: 'rc-menu-itens', role: 'menu' },
        ...itens.map((item) => {
          if (typeof item === 'string') return h('div', { class: 'rc-menu-grupo', role: 'presentation' }, item);
          const [texto, acao] = item;
          return h(
            'button',
            {
              type: 'button',
              role: 'menuitem',
              onclick: () => {
                det.open = false;
                acao();
              },
            },
            texto,
          );
        }),
      ),
    );
    // a lista abre alinhada à direita do botão; se o botão estiver na esquerda (topo quebrado em duas
    // linhas) ela sairia da tela: então alinha à esquerda
    det.addEventListener('toggle', () => {
      const lista = det.querySelector<HTMLElement>('.rc-menu-itens')!;
      lista.style.left = '';
      lista.style.right = '';
      if (!det.open) return;
      if (lista.getBoundingClientRect().left < 8) {
        lista.style.left = '0';
        lista.style.right = 'auto';
      }
    });
    return det;
  }

  const app = h(
    'div',
    { class: 'rc-raiz' },
    h(
      'header',
      { class: 'rc-topo' },
      h('strong', {}, 'Dimensionamento de Porta-Paletes'),
      elNome,
      elSalvo,
      h('span', { class: 'rc-espaco' }),
      btnInicio,
      btnTema,
      elModo,
      btnAprender,
      btnAjuda,
      btnLetras,
      btnVidro,
      btnDesfazer,
      btnRefazer,
      menu('Documentos', [
        'Comercial',
        ['Proposta comercial…', proposta],
        ['Relatório (imprimir / PDF)', relatorio],
        'Manuais',
        ['Manual de montagem (imprimir / PDF)', () => (baseadoEmPortaPaletes(cfg) ? imprimirManual(cfg, etapas3d()) : imprimirManualTecnico(cfg, cena?.capturar() ?? null, lerEmpresa(), etapas3d()))],
        ['Manual técnico completo (imprimir / PDF)', () => imprimirManualTecnico(cfg, cena?.capturar() ?? null, lerEmpresa(), etapas3d())],
        ['Manual técnico completo (Word)', () => void manualTecnicoWord()],
        ['Manual didático das peças (imprimir / PDF)', () => manualPecas([cfg.produto])],
        ['Manual didático das peças (Word)', () => void manualPecasWord([cfg.produto])],
        ['Catálogo completo de peças, todos os produtos (imprimir / PDF)', () => manualPecas(PRODUTOS.map(([id]) => id as RackConfig['produto']))],
        'Desenhos e modelos',
        ['Planta para CAD (.dxf)', docDxf],
        ['Modelo BIM (.ifc)', docBim],
        ['Imagem da vista 3D (.png)', () => void imagem3d()],
        'Listas e planilhas',
        ['Lista de peças (.csv)', () => docListaPecas()],
        ['Peças por etapa da montagem (.csv)', () => docPecasEtapa()],
        ['Peças por tipo de módulo (.csv)', soPortaPaletes(docPecasTipo)],
        ['Dimensionamento (.xlsx)', soPortaPaletes(docDimensionamento)],
        ['Endereços do armazém (.csv)', soPortaPaletes(docEnderecos)],
        ['Etiquetas de endereço (imprimir)…', soPortaPaletes(docEtiquetas)],
        ['Checklist (.docx)', soPortaPaletes(docChecklist)],
      ]),
      menu('Projeto', [
        ['Novo projeto', reiniciar],
        ['Tour guiado', () => abrirTour()],
        ...(opcoes.persistir ? ([['Projetos salvos…', projetosSalvos]] as [string, () => void][]) : []),
        ['Salvar projeto (Ctrl+S)', () => salvarNaLista()],
        ['Revisões do projeto…', revisoes],
        ['Comparar soluções para um espaço…', solucoes],
        ['Central de aprendizado…', () => central()],
        ['Banco de produtos (livro das peças)…', () => bancoProdutos()],
        ['Catálogo de peças…', catalogoPecas],
        ['Atalhos de teclado', () => abrirAtalhos()],
        ['Zerar estrutura', zerarEstrutura],
        ['Importar JSON…', importar],
        ['Exportar JSON', exportar],
        ...(opcoes.linkNoEndereco ? ([['Copiar link do projeto', copiarLink]] as [string, () => void][]) : []),
      ]),
      entradaArquivo,
    ),
    h(
      'div',
      { class: 'rc-corpo' },
      h('aside', { class: 'rc-painel' }, elAlca, h('div', { class: 'rc-painel-topo' }, elPassos, btnOcultarPainel), h('div', { class: 'rc-cabecalho' }, elFluxo, elTitulo, elPergunta), elEtapa, h('footer', { class: 'rc-rodape' }, btnVoltar, btnAvancar)),
      h('main', { class: 'rc-palco' }, elAbas, elArea, elStatus),
    ),
  );
  raiz.replaceChildren(app);
  const gaveta = criarGaveta(app, elAlca);
  elAlca.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      gaveta.definir(gaveta.estado === 'baixa' ? 'meia' : 'baixa');
    }
  });

  // sem WebGL (driver antigo, acesso remoto...) o configurador segue funcionando só com as vistas 2D
  let cena: Cena3D | null = null;
  try {
    cena = new Cena3D(el3d);
    cena.aoClicarModulo = (bloco, mod, nivel, somar) => (somar ? alternarSelecao(bloco, mod) : abrirMenuModulo(bloco, mod, nivel));
    cena.aoMudarGiroscopio = (ativo) => {
      btnGiro.classList.toggle('ligado', ativo);
      btnGiro.setAttribute('aria-pressed', String(ativo));
      btnGiro.textContent = ativo ? '📱 Giroscópio ligado' : '📱 Giroscópio';
      if (!ativo) giroPelaTelaCheia = false;
    };
    cena.aoAvisar = (t) => avisar(t);
    cena.aoMudarMedicao = (ativa) => {
      btnMedir.textContent = ativa ? '✕ Parar de medir' : '📏 Medir';
      btnMedir.classList.toggle('primario', ativa);
      app.classList.toggle('rc-medindo', ativa);
      if (ativa) avisar('Régua: clique em dois pontos (no piso ou na estrutura). Esc ou o botão encerram.');
    };
    cena.aoMudarMontagem = (e) => {
      // no celular, ao começar, a gaveta desce para a vista ter espaço
      if (e && !estadoMontagem && gaveta.estado !== 'baixa') gaveta.definir('baixa');
      estadoMontagem = e;
      elMontagem.hidden = !e;
      app.classList.toggle('rc-montando', !!e);
      btnMontagem.textContent = e ? '✕ Parar montagem' : '🏗 Montagem';
      btnMontagem.classList.toggle('primario', !!e);
      if (!e) {
        gravacao?.parar(); // saiu da montagem gravando: fecha o vídeo com o que foi gravado
        return;
      }
      elMontTitulo.textContent = `Etapa ${e.etapa + 1} de ${e.total} · ${e.titulo}`;
      elMontTexto.textContent = ` ${e.texto}${e.pecas ? ` (${e.pecas.toLocaleString('pt-BR')} peças nesta etapa)` : ''}`;
      btnMontTocar.textContent = e.tocando ? '⏸' : '▶';
      btnMontCamera.classList.toggle('ligado', e.cameraGuiada);
      btnMontCamera.setAttribute('aria-pressed', String(e.cameraGuiada));
      btnMontAnt.disabled = e.etapa === 0 || !!gravacao;
      btnMontProx.disabled = e.etapa >= e.total - 1 || !!gravacao;
      btnMontTocar.disabled = !!gravacao;
      listaPecasEtapa();
      // gravando: a montagem parou sozinha no fim da última etapa → fecha o vídeo
      if (gravacao && !e.tocando) gravacao.parar();
    };
    cena.aoMudarApresentacao = (ativa) => {
      btnApresentar.textContent = ativa ? '⏹ Parar apresentação' : '🎬 Apresentar';
      btnApresentar.classList.toggle('primario', ativa);
      app.classList.toggle('rc-apresentando', ativa);
    };
    cena.aoMudarCaminhada = (ativa) => {
      const dirigindo = ativa && !!cena?.dirigindo;
      btnAndar.textContent = ativa && !dirigindo ? '✕ Parar de andar' : '🚶 Andar';
      btnAndar.classList.toggle('primario', ativa && !dirigindo);
      btnAndar.hidden = dirigindo;
      btnDirigir.textContent = dirigindo ? '✕ Sair da empilhadeira' : '🚜 Dirigir';
      btnDirigir.classList.toggle('primario', dirigindo);
      btnDirigir.hidden = ativa && !dirigindo;
      app.classList.toggle('rc-andando', ativa);
      // no celular, andando a gaveta desce para os analógicos e a vista terem espaço
      if (ativa && gaveta.estado !== 'baixa') gaveta.definir('baixa');
    };
  } catch {
    el3d.append(h('p', { class: 'rc-sem-3d' }, 'Não foi possível iniciar a vista 3D neste navegador (WebGL indisponível). As vistas frontal, lateral e planta baixa funcionam normalmente.'));
    vista = 'planta';
    btnPlanta.hidden = true;
    btnAndar.hidden = true;
    btnDirigir.hidden = true;
    btnApresentar.hidden = true;
    btnMontagem.hidden = true;
    btnMedir.hidden = true;
    btnGalpao.hidden = true;
    btnSimular.hidden = true;
    btnGiro.hidden = true;
  }

  // ---------- aparência: tema claro/escuro e efeito vidro (preferência do navegador, não do projeto)
  const aparencia = { claro: false, vidro: false, grande: false };
  try {
    Object.assign(aparencia, JSON.parse(localStorage.getItem(CHAVE_APARENCIA) ?? '{}'));
  } catch {
    /* sem preferência salva */
  }
  function definirAparencia(mudanca: Partial<typeof aparencia>): void {
    Object.assign(aparencia, mudanca);
    aparencia.claro = !!aparencia.claro;
    aparencia.vidro = !!aparencia.vidro;
    aparencia.grande = !!aparencia.grande;
    app.classList.toggle('rc-grande', aparencia.grande);
    btnLetras.setAttribute('aria-pressed', String(aparencia.grande));
    btnLetras.classList.toggle('ligado', aparencia.grande);
    app.classList.toggle('tema-claro', aparencia.claro);
    app.classList.toggle('rc-vidro', aparencia.vidro);
    btnTema.replaceChildren(aparencia.claro ? '🌙' : '☀', h('span', { class: 'rc-rotulo-largo' }, aparencia.claro ? ' Escuro' : ' Claro'));
    btnTema.title = aparencia.claro ? 'Mudar para o tema escuro' : 'Mudar para o tema claro';
    btnVidro.setAttribute('aria-pressed', String(aparencia.vidro));
    btnVidro.classList.toggle('ligado', aparencia.vidro);
    cena?.definirTema(aparencia.claro);
    try {
      localStorage.setItem(CHAVE_APARENCIA, JSON.stringify(aparencia));
    } catch {
      /* sem armazenamento */
    }
  }
  definirAparencia({});

  let temporizadorAviso = 0;
  function avisar(texto: string): void {
    // "Desfazer (Ctrl+Z)…" no texto: vira um botão (no celular não há Ctrl+Z)
    const comDesfazer = /Desfazer \(Ctrl\+Z\)/.test(texto) && passado.length > 0;
    elAviso.replaceChildren(texto.replace(/\s*Desfazer \(Ctrl\+Z\)[^.]*\./, ''));
    if (comDesfazer)
      elAviso.append(
        h('button', { type: 'button', class: 'rc-btn rc-btn-mini rc-toast-acao', onclick: () => { desfazer(); elAviso.hidden = true; } }, '↶ Desfazer'),
      );
    elAviso.hidden = false;
    clearTimeout(temporizadorAviso);
    temporizadorAviso = window.setTimeout(() => (elAviso.hidden = true), comDesfazer ? 8000 : 4500);
  }

  // ------------------------------------------------------------ histórico
  /** Guarda o estado atual antes de uma alteração. Alterações em sequência rápida (digitação) viram um passo só. */
  function registrar(forcar = false): void {
    const agora = Date.now();
    if (forcar || agora - ultimoRegistro > 700) {
      passado.push(JSON.stringify(cfg));
      if (passado.length > MAX_HISTORICO) passado.shift();
    }
    futuro = [];
    ultimoRegistro = agora;
    guardarHistorico();
  }

  function restaurar(json: string): void {
    ultimoRegistro = 0;
    aplicar(JSON.parse(json));
  }

  function desfazer(): void {
    const anterior = passado.pop();
    if (!anterior) return;
    futuro.push(JSON.stringify(cfg));
    restaurar(anterior);
    guardarHistorico();
  }

  function refazer(): void {
    const proximo = futuro.pop();
    if (!proximo) return;
    passado.push(JSON.stringify(cfg));
    restaurar(proximo);
    guardarHistorico();
  }

  const aoTeclar = (ev: KeyboardEvent) => {
    if (!app.isConnected || !(ev.ctrlKey || ev.metaKey) || ev.altKey) return;
    // Ctrl+S salva em qualquer lugar do configurador (inclusive com o foco num campo)
    if (ev.key.toLowerCase() === 's' && !app.querySelector('dialog[open]')) {
      ev.preventDefault();
      salvarNaLista();
      return;
    }
    // dentro de um campo vale o desfazer do próprio campo; fora do configurador não interfere
    const foco = document.activeElement;
    if (foco instanceof HTMLInputElement || foco instanceof HTMLTextAreaElement || foco instanceof HTMLSelectElement) return;
    if (foco && foco !== document.body && !app.contains(foco)) return;
    if (app.querySelector('dialog[open]')) return;
    const tecla = ev.key.toLowerCase();
    if (tecla === 'z' && !ev.shiftKey) desfazer();
    else if (tecla === 'y' || (tecla === 'z' && ev.shiftKey)) refazer();
    else return;
    ev.preventDefault();
  };
  window.addEventListener('keydown', aoTeclar);

  const aoClicarFora = (ev: PointerEvent) => {
    for (const m of app.querySelectorAll<HTMLDetailsElement>('details.rc-menu[open]')) if (!(ev.target instanceof Node) || !m.contains(ev.target)) m.open = false;
  };
  document.addEventListener('pointerdown', aoClicarFora);

  /** Tamanho do galpão do último enquadramento da etapa Galpão */
  let ultimoGalpao = '';
  const chaveGalpao = (): string => {
    if (!cfg.cenario.galpao) return 'sem';
    const m = cenario(cfg).medidas;
    return `${m.x}x${m.z}`;
  };

  // ------------------------------------------------------------ contexto das etapas
  const ctx: Ctx = {
    avisar,
    get cfg() {
      return cfg;
    },
    get planoSelId() {
      return planoSelId;
    },
    alterar(fn, redesenhar = false) {
      registrar();
      fn(cfg);
      // exceções de módulos que deixaram de existir (bloco encurtado)
      for (const b of cfg.layout.blocos) b.especiais = b.especiais.filter((x) => x.indice < b.modulos);
      if (!cfg.conjuntos.some((k) => k.id === conjuntoEdicao)) conjuntoEdicao = null;
      if (!todosPlanos(cfg).some((p) => p.id === planoSelId)) planoSelId = planosEmEdicao()[0]?.id ?? null;
      // o menu de tipo fecha se o módulo dele deixou de existir ou o bloco mudou de posição
      if (modSel) {
        const b = cfg.layout.blocos[modSel.bloco];
        if (!b || b.id !== modSel.id || modSel.mod >= b.modulos) descartarMenuModulo();
      }
      salvar();
      if (redesenhar) renderPainel();
      else painelAtual?.atualizar?.();
      atualizarVistas();
      const id = etapaAtual().id;
      if (id === 'layout' || id === 'dimensoes') cena?.irPara(id);
      // na etapa do galpão, a câmera reenquadra quando o tamanho do prédio muda (ex.: modelo pronto)
      if (id === 'galpao') {
        const chave = chaveGalpao();
        if (chave !== ultimoGalpao) cena?.irPara('galpao');
        ultimoGalpao = chave;
      }
      opcoes.onChange?.(getConfig());
    },
    selecionarPlano(id) {
      if (planoSelId === id) return;
      planoSelId = id;
      painelAtual?.atualizar?.();
      atualizarCena();
      cena?.irPara('planos', id);
    },
    exportar,
    importar,
    gerarChecklist: docChecklist,
    gerarDimensionamento: docDimensionamento,
    imprimirRelatorio: relatorio,
    abrirCalculador: () => abrirCalculador(app, ctx),
    montagem3d: () => {
      if (vista !== '3d') mudarVista('3d');
      if (!cena?.montando) cena?.iniciarMontagem();
    },
    abrirCalculadorRapido: () => abrirCalculador(app, ctx, (c) => (c.rapido.objetivo = 'blocos')),
    abrirMenuModulo,
    get conjuntoEdicao() {
      return conjuntoEdicao;
    },
    editarConjunto(id) {
      conjuntoEdicao = cfg.conjuntos.some((k) => k.id === id) ? id : null;
      planoSelId = planosEmEdicao()[0]?.id ?? null;
      renderPainel();
      atualizarVistas();
      cena?.irPara('planos', planoSelId);
    },
    zerarEstrutura,
    reiniciar,
    miniaturasCarga: (tipos) => (cena ? miniaturasCarga(cfg, tipos) : new Map()),
    avancar: () => irParaEtapa(etapa + 1),
    irParaEtapaId: (id) => {
      const i = etapas().findIndex((e) => e.id === id);
      if (i >= 0) irParaEtapa(i);
      else avisar('Essa etapa não está no fluxo em uso: troque para o modo Completo para ajustar.');
    },
    simular: () => {
      if (cena && !cena.simulando) alternarSimulacao();
    },
    andar: () => {
      if (cena && !cena.andando) cena.alternarCaminhada();
    },
    abrirProposta: () => proposta(),
    dirigir: () => {
      if (cena && !cena.andando) cena.alternarCaminhada(true);
    },
    encaixarNoGalpao,
    get modo() {
      return modo;
    },
    mudarModo: (m) => mudarModo(m),
  };

  const planosEmEdicao = () => cfg.conjuntos.find((k) => k.id === conjuntoEdicao)?.planos ?? cfg.planos;

  // ------------------------------------------------------------ desenho
  function atualizarCena(): void {
    const id = etapaAtual().id;
    cena?.atualizar(cfg, { planoSelId, destacarPlano: id === 'planos', mostrarCotas: id === 'dimensoes', modSel, varios });
  }

  function atualizarVistas(): void {
    atualizarCena();
    if (cena?.focoDeTipo || !elFocoTipo.hidden) chipFocoTipo();
    legendaTipos();
    btnGalpao.classList.toggle('ligado', cfg.cenario.galpao);
    btnGalpao.setAttribute('aria-pressed', String(cfg.cenario.galpao));
    vistaBloco = Math.min(vistaBloco, cfg.layout.blocos.length - 1);
    app.classList.toggle('rc-produto-drivein', !baseadoEmPortaPaletes(cfg));
    app.classList.toggle('rc-produto-autoportante', cfg.produto === 'autoportante');
    chipFluxo(modo);
    if (!baseadoEmPortaPaletes(cfg)) {
      const di = cfg.produto === 'driveIn';
      const mz = cfg.produto === 'mezanino';
      if (vista !== '3d') el2d.innerHTML = vista === 'modulos' ? '' : di ? renderVistaDriveIn(vista, cfg) : mz ? renderVistaMezanino(vista, cfg) : renderVistaFluxo(vista, cfg);
      const v = di ? verificarDriveIn(cfg) : mz ? verificarMezanino(cfg) : verificarFluxo(cfg);
      const qd = di ? quantitativosDriveIn(cfg) : mz ? { posicoes: 0, cargaTotal: quantitativosMezanino(cfg).capacidade } : quantitativosFluxo(cfg);
      const erros = v.avisos.filter((a) => a.nivel === 'erro').length;
      const alertas = v.avisos.length - erros;
      elStatus.replaceChildren(
        h('span', {}, di ? `${cfg.driveIn.ruas} ruas` : mz ? `${geometriaMezanino(cfg).area.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} m²` : `${fluxoDe(cfg).modulos * fluxoDe(cfg).canais} canais`),
        h('span', {}, mz ? `${cfg.mezanino.carga} kg/m²` : `${qd.posicoes.toLocaleString('pt-BR')} posições-palete`),
        h('span', {}, `${(qd.cargaTotal / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} t`),
        h('span', { class: 'rc-espaco' }),
        h('span', { class: 'rc-versao', title: 'Versão do configurador' }, `v${VERSAO}`),
        h('button', { type: 'button', class: `rc-chip ${erros ? 'erro' : alertas > 1 ? 'alerta' : 'ok'}`, title: 'Abrir o resumo', onclick: () => irParaEtapa(etapas().length - 1) }, erros ? `✖ ${erros} reprovação(ões)` : '✔ Estrutura OK'),
      );
      elNome.textContent = cfg.projeto.nome + (cfg.projeto.cliente ? ` — ${cfg.projeto.cliente}` : '');
      btnDesfazer.disabled = !passado.length;
      btnRefazer.disabled = !futuro.length;
      renderAbas();
      return;
    }
    if (vista !== '3d') el2d.innerHTML = renderVista(vista, cfg, { bloco: vistaBloco, sel: modSel, varios, selecionando, tipo: vistaTipo, foco: cena?.focoDeTipo ?? null });
    const q = quantitativos(cfg);
    const v = verificar(cfg);
    const erros = v.avisos.filter((a) => a.nivel === 'erro').length;
    const alertas = v.avisos.length - erros;
    const chip = h(
      'button',
      { type: 'button', class: `rc-chip ${erros ? 'erro' : alertas ? 'alerta' : 'ok'}`, title: 'Abrir o resumo', onclick: () => irParaEtapa(etapas().length - 1) },
      erros ? `✖ ${erros} reprovação(ões)` : alertas ? `⚠ ${alertas} alerta(s)` : '✔ Estrutura OK',
    );
    elStatus.replaceChildren(
      h('span', {}, `${q.fileiras} fileiras`),
      h('span', {}, `${q.modulosTotal} módulos`),
      h('span', {}, `${q.posicoesPalete} posições-palete`),
      h('span', {}, `${(q.cargaTotal / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} t`),
      h('span', { class: 'rc-espaco' }),
      h('span', { class: 'rc-versao', title: 'Versão do configurador' }, `v${VERSAO}`),
      chip,
    );
    elNome.textContent = cfg.projeto.nome + (cfg.projeto.cliente ? ` — ${cfg.projeto.cliente}` : '');
    btnDesfazer.disabled = !passado.length;
    btnRefazer.disabled = !futuro.length;
  }

  function renderPainel(): void {
    const e = etapaAtual();
    elPassos.replaceChildren(
      ...etapas().map((x, i) =>
        h(
          'button',
          {
            type: 'button',
            class: i === etapa ? 'ativo' : i < etapa ? 'feito' : '',
            title: x.titulo,
            'aria-label': `Etapa ${i + 1}: ${x.titulo}`,
            'aria-current': i === etapa ? 'step' : null,
            onclick: () => {
              irParaEtapa(i);
              if (gaveta.estado === 'baixa') gaveta.definir('meia');
            },
          },
          String(i + 1),
        ),
      ),
    );
    elTitulo.textContent = e.titulo;
    elPergunta.textContent = e.pergunta;
    painelAtual = e.render(ctx);
    elEtapa.replaceChildren(painelAtual.el);
    btnVoltar.disabled = etapa === 0;
    btnAvancar.disabled = etapa === etapas().length - 1;
    elLegenda.replaceChildren(h('small', {}, `Etapa ${etapa + 1} de ${etapas().length}`), h('b', {}, e.pergunta));
  }

  // ---------- simulação da operação
  let relogioSim = 0;
  function mostrarIndicadores(): void {
    const ind = cena?.indicadoresSimulacao();
    if (!ind) return;
    const minutos = Math.floor(ind.tempo / 60) + 7 * 60;
    const hora = `${String(Math.floor(minutos / 60) % 24).padStart(2, '0')}:${String(minutos % 60).padStart(2, '0')}`;
    const item = (rotulo: string, valor: string) => h('span', {}, h('b', {}, valor), ' ', rotulo);
    elIndicadores.replaceChildren(
      item('', hora),
      item('mov./hora', String(ind.movimentosHora)),
      item('ocupação', `${Math.round(ind.ocupacao * 100)}%`),
      item('uso da frota', `${Math.round(ind.usoFrota * 100)}%`),
      ...(ind.docas ? [item('docas em uso', `${ind.docasEmUso}/${ind.docas}`), item('caminhões', String(ind.caminhoesAtendidos)), item('recebidos', String(ind.recebidos)), item('expedidos', String(ind.expedidos))] : [item('movimentos', String(ind.movimentos))]),
    );
    desenharGraficos();
  }
  function desenharGraficos(): void {
    if (elGraficos.hidden || !cena) return;
    const hist = cena.historicoSimulacao();
    const ind = cena.indicadoresSimulacao();
    if (!ind) return;
    const atual = { tempo: ind.tempo, movimentosHora: ind.movimentosHora, ocupacao: ind.ocupacao, docasEmUso: ind.docasEmUso, usoFrota: ind.usoFrota };
    const serie = [...hist, atual];
    const cartao = (titulo: string, valor: string, valores: number[], max: number, classe: string) => {
      const el = h('div', { class: 'rc-graf' }, h('span', {}, titulo), h('b', {}, valor));
      el.insertAdjacentHTML('beforeend', minigrafico(valores, { max, classe }));
      return el;
    };
    const horas = Math.max(0, ind.tempo / 3600);
    elGraficos.replaceChildren(
      cartao('Movimentos por hora', String(ind.movimentosHora), serie.map((a) => a.movimentosHora), 0, 'g-mov'),
      cartao('Ocupação do estoque', `${Math.round(ind.ocupacao * 100)}%`, serie.map((a) => a.ocupacao), 1, 'g-ocup'),
      cartao('Uso das empilhadeiras', `${Math.round(ind.usoFrota * 100)}%`, serie.map((a) => a.usoFrota), 1, 'g-frota'),
      ...(ind.docas ? [cartao('Docas em uso', `${ind.docasEmUso}/${ind.docas}`, serie.map((a) => a.docasEmUso), ind.docas, 'g-docas')] : []),
      h('small', { class: 'rc-graf-nota' }, serie.length < 3 ? 'Os gráficos se formam a cada 2 minutos simulados: acelere para 20×.' : `Últimas ${horas.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} h simuladas · uma amostra a cada 2 min`),
    );
  }

  function alternarSimulacao(): void {
    if (!cena) return;
    if (cena.simulando) {
      cena.pararSimulacao();
      clearInterval(relogioSim);
    } else {
      if (vista !== '3d') mudarVista('3d');
      cena.velocidadeSimulacao = 1;
      cena.simulacaoPausada = false;
      cena.iniciarSimulacao();
      velocidadeSimulacao(1);
      btnPausa.textContent = '⏸';
      mostrarIndicadores();
      relogioSim = window.setInterval(mostrarIndicadores, 500);
      if (!cfg.cenario.galpao) avisar('Sem o galpão, as empilhadeiras só reorganizam o estoque. Ligue o galpão para ver caminhões e docas.');
    }
    const ligada = cena.simulando;
    elSim.hidden = !ligada;
    btnSimular.textContent = ligada ? '⏹ Parar' : '▶ Simular';
    btnSimular.classList.toggle('primario', ligada);
    app.classList.toggle('rc-simulando', ligada);
  }
  function alternarCalor(): void {
    if (!cena) return;
    cena.mostrarCalor = !cena.mostrarCalor;
    btnCalor.classList.toggle('ligado', cena.mostrarCalor);
    btnCalor.setAttribute('aria-pressed', String(cena.mostrarCalor));
    if (cena.mostrarCalor) avisar('Mapa de calor: quanto mais vermelho, mais circulação. Acelere para 20× para ver os gargalos aparecerem.');
  }
  function alternarApresentacao(): void {
    if (!cena) return;
    if (cena.apresentando) return cena.pararApresentacao();
    if (vista !== '3d') mudarVista('3d');
    if (!cena.simulando && cfg.cenario.galpao) alternarSimulacao();
    cena.iniciarApresentacao();
    avisar('Apresentação: a câmera passeia sozinha. Toque ou role na vista (ou aperte uma tecla) para parar. Dica: use também a Tela cheia.');
  }

  function pausarSimulacao(): void {
    if (!cena) return;
    cena.simulacaoPausada = !cena.simulacaoPausada;
    btnPausa.textContent = cena.simulacaoPausada ? '▶' : '⏸';
  }
  function velocidadeSimulacao(v: number): void {
    if (!cena) return;
    cena.velocidadeSimulacao = v;
    botoesVelocidade.forEach((b) => b.classList.toggle('ligado', b.textContent === `${v}×`));
  }

  // ---------- giroscópio (celular): botão próprio; a tela cheia também liga
  /** O giroscópio foi ligado pela tela cheia (e desliga junto com ela) */
  let giroPelaTelaCheia = false;
  async function alternarGiroscopio(): Promise<void> {
    if (!cena) return;
    if (cena.giroscopioAtivo) {
      cena.desativarGiroscopio();
      avisar('Giroscópio desligado: use os dedos para girar.');
      return;
    }
    if (vista !== '3d') mudarVista('3d');
    const ligou = await cena.ativarGiroscopio();
    giroPelaTelaCheia = false;
    avisar(ligou ? 'Mova o celular para olhar em volta da estrutura. Arraste com o dedo para reposicionar.' : 'Giroscópio indisponível ou sem permissão neste aparelho.');
  }

  // ---------- tela cheia (no celular, com a câmera seguindo o giroscópio)
  let telaCheia = false;
  async function alternarTelaCheia(): Promise<void> {
    telaCheia = !telaCheia;
    app.classList.toggle('rc-cheia', telaCheia);
    btnCheia.textContent = telaCheia ? '✕ Sair da tela cheia' : '⛶ Tela cheia';
    if (!telaCheia) {
      // só desliga o giroscópio se foi a tela cheia que ligou (ligado pelo botão, continua)
      if (giroPelaTelaCheia) cena?.desativarGiroscopio();
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
      return;
    }
    if (vista !== '3d' && cena) mudarVista('3d');
    // esconder a barra do navegador é um extra: o iPhone não permite, e a área já ocupa a janela toda
    void elArea.requestFullscreen?.().catch(() => {});
    if (cena && window.matchMedia('(pointer: coarse)').matches && !cena.giroscopioAtivo) {
      const ligou = await cena.ativarGiroscopio();
      giroPelaTelaCheia = ligou;
      avisar(ligou ? 'Mova o celular para olhar em volta da estrutura. Arraste com o dedo para reposicionar.' : 'Giroscópio indisponível ou sem permissão: use os dedos para girar.');
    }
  }
  const aoSairDaTelaCheia = () => {
    if (!document.fullscreenElement && telaCheia && document.fullscreenEnabled) void alternarTelaCheia();
  };
  document.addEventListener('fullscreenchange', aoSairDaTelaCheia);

  // ---------- menu de tipo do módulo (túnel / especial)
  function descartarMenuModulo(): void {
    elMenu?.remove();
    elMenu = null;
    modSel = null;
    varios = [];
  }

  /** Marca ou desmarca um módulo na seleção de vários e mostra o menu deles. */
  function alternarSelecao(bloco: number, mod: number): void {
    const b = cfg.layout.blocos[bloco];
    if (!b || mod >= b.modulos) return;
    if (!varios.length && modSel) varios = [{ bloco: modSel.bloco, mod: modSel.mod }];
    const i = varios.findIndex((x) => x.bloco === bloco && x.mod === mod);
    if (i >= 0) varios.splice(i, 1);
    else varios.push({ bloco, mod });
    definirSelecao(varios);
  }

  /** Troca a seleção de vários módulos inteira (retângulo na planta, atalhos do menu). */
  function definirSelecao(nova: ModuloSelecionado[]): void {
    const lista = nova.filter((x) => cfg.layout.blocos[x.bloco] && x.mod < cfg.layout.blocos[x.bloco].modulos);
    if (lista.length === 1 && !selecionando) {
      abrirMenuModulo(lista[0].bloco, lista[0].mod);
      return;
    }
    elMenu?.remove();
    elMenu = null;
    modSel = null;
    varios = lista;
    if (varios.length) {
      elMenu = criarMenuVarios(ctx, () => varios, fecharMenuModulo, fecharMenuModulo, definirSelecao);
      elArea.append(elMenu);
    }
    atualizarVistas();
  }

  function fecharMenuModulo(): void {
    if (!elMenu) return;
    descartarMenuModulo();
    atualizarVistas();
  }

  function abrirMenuModulo(bloco: number, mod: number, nivel: string | null = null): void {
    const b = cfg.layout.blocos[bloco];
    if (!b || mod >= b.modulos) return;
    elMenu?.remove();
    varios = [];
    modSel = { bloco, mod, id: b.id, nivel };
    elMenu = criarMenuModulo(ctx, bloco, mod, fecharMenuModulo, {
      nivel,
      aoMudarNivel: (n) => {
        if (!modSel) return;
        modSel.nivel = n;
        atualizarVistas();
      },
      miniaturas: (tipos) => (cena ? miniaturasCarga(cfg, tipos) : new Map()),
      selecionar: definirSelecao,
    });
    elArea.append(elMenu);
    atualizarVistas();
  }

  /** Aviso na vista 3D com o tipo em foco (destacado ou sozinho), para trocar ou desligar */
  function chipFocoTipo(): void {
    const f = cena?.focoDeTipo ?? null;
    if (!elFocoTipo.isConnected) elArea.append(elFocoTipo);
    elFocoTipo.hidden = !f || vista !== '3d';
    if (!f) return;
    elFocoTipo.replaceChildren(
      h('span', {}, h('b', {}, f.codigos.join(', ')), f.isolar ? ' sozinho(s)' : ' em destaque'),
      h('button', { type: 'button', class: 'rc-btn rc-btn-mini', onclick: () => (cena?.definirFocoTipo({ ...f, isolar: !f.isolar }), chipFocoTipo()) }, f.isolar ? 'Mostrar o resto' : 'Só eles'),
      h('button', { type: 'button', class: 'rc-btn rc-btn-mini', onclick: () => cena?.irParaTipo(f.codigos) }, 'Levar até eles'),
      h('button', { type: 'button', class: 'rc-icone neutro', 'aria-label': 'Desligar o destaque', onclick: () => (cena?.definirFocoTipo(null), chipFocoTipo()) }, '✕'),
    );
  }

  /** Menu de um tipo de módulo (clicado nos desenhos dos tipos) */
  function abrirMenuTipo(codigo: string): void {
    if (!codigo) return;
    elMenu?.remove();
    varios = [];
    modSel = null;
    elMenu = criarMenuTipo(ctx, codigo, {
      fechar: fecharMenuModulo,
      ver: (c) => {
        vistaTipo = c;
        if (vista !== 'frontal' && vista !== 'lateral') mudarVista('frontal');
        fecharMenuModulo();
      },
      selecionar: (lista) => {
        selecionando = false;
        definirSelecao(lista);
      },
      foco: cena
        ? {
            estado: () => cena?.focoDeTipo ?? null,
            definir: (codigos, isolar) => {
              if (vista !== '3d') mudarVista('3d');
              cena?.definirFocoTipo(codigos ? { codigos, isolar } : null);
              chipFocoTipo();
            },
            ir: (codigos, indice) => {
              if (vista !== '3d') mudarVista('3d');
              return cena?.irParaTipo(codigos, indice) ?? 0;
            },
          }
        : undefined,
    });
    elArea.append(elMenu);
    atualizarVistas();
  }

  function cliqueNaVista(alvo: EventTarget | null, ev?: MouseEvent | KeyboardEvent): boolean {
    if (!(alvo instanceof Element)) return false;
    if (alvo.closest('[data-selecionar-varios]')) {
      selecionando = !selecionando;
      if (!selecionando && varios.length) fecharMenuModulo();
      else atualizarVistas();
      avisar(selecionando ? 'Toque nos módulos para marcar vários; depois mude tipo, vão ou níveis de todos no menu.' : 'Seleção de vários desligada.');
      return true;
    }
    if (alvo.closest('[data-baixar-svg]') && vista !== '3d') {
      const svg = `<?xml version="1.0" encoding="UTF-8"?>\n${!baseadoEmPortaPaletes(cfg) && vista !== 'modulos' ? svgComEstilo(cfg.produto === 'driveIn' ? desenhoDriveIn(vista, cfg) : cfg.produto === 'mezanino' ? desenhoMezanino(vista, cfg) : desenhoFluxo(vista, cfg)) : svgAutonomo(vista, cfg, vistaBloco, vistaTipo)}`;
      const nome = (vista === 'frontal' || vista === 'lateral') && vistaTipo ? `${NOME_VISTA[vista]} ${nomeDaSelecaoTipo(vistaTipo)}` : vista === 'frontal' ? `${NOME_VISTA.frontal} bloco ${vistaBloco + 1}` : NOME_VISTA[vista];
      baixar(new TextEncoder().encode(svg), nomeArquivo(cfg, nome, 'svg'), 'image/svg+xml');
      return true;
    }
    // aba Módulos: botões "No 3D" de cada tipo
    const botaoFoco = alvo.closest('[data-foco]');
    if (botaoFoco && cena) {
      const [lista, acao] = (botaoFoco.getAttribute('data-foco') ?? '').split(':');
      const codigos = lista.split(',').filter(Boolean);
      const f = cena.focoDeTipo;
      const ativo = !!f && [...f.codigos].sort().join(',') === [...codigos].sort().join(',');
      if (acao === 'destacar') cena.definirFocoTipo(ativo && !f!.isolar ? null : { codigos, isolar: false });
      else if (acao === 'isolar') cena.definirFocoTipo(ativo && f!.isolar ? null : { codigos, isolar: true });
      else if (!ativo) cena.definirFocoTipo({ codigos, isolar: false });
      mudarVista('3d');
      if (acao === 'ir' || cena.focoDeTipo) cena.irParaTipo(codigos);
      chipFocoTipo();
      return true;
    }
    const grupoTipo = alvo.closest('[data-tipo]');
    if (grupoTipo && !(ev?.shiftKey || ev?.ctrlKey || ev?.metaKey)) {
      abrirMenuTipo(grupoTipo.getAttribute('data-tipo') ?? '');
      return true;
    }
    const troca = alvo.closest('[data-ver-bloco]');
    if (troca) {
      vistaBloco = Number(troca.getAttribute('data-ver-bloco'));
      atualizarVistas();
      return true;
    }
    const modulo = alvo.closest('[data-mod]');
    if (modulo && (selecionando || ev?.shiftKey || ev?.ctrlKey || ev?.metaKey)) {
      alternarSelecao(Number(modulo.getAttribute('data-bloco')), Number(modulo.getAttribute('data-mod')));
      return true;
    }
    if (modulo) {
      abrirMenuModulo(Number(modulo.getAttribute('data-bloco')), Number(modulo.getAttribute('data-mod')), modulo.getAttribute('data-nivel'));
      return true;
    }
    return false;
  }
  // arrastar um retângulo (com Shift/Ctrl, ou no modo "Selecionar vários") marca os módulos dentro dele
  let arrasto: { x: number; y: number; el: HTMLElement; somar: boolean } | null = null;
  let ignorarClique = false;
  el2d.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0 || (vista !== 'planta' && vista !== 'frontal')) return;
    if (!(selecionando || ev.shiftKey || ev.ctrlKey || ev.metaKey)) return;
    if (!(ev.target instanceof Element) || !ev.target.closest('.rc-v2d-desenho')) return;
    arrasto = { x: ev.clientX, y: ev.clientY, el: h('div', { class: 'rc-ret-sel', hidden: true }), somar: ev.shiftKey || ev.ctrlKey || ev.metaKey || selecionando };
    document.body.append(arrasto.el);
  });
  window.addEventListener('pointermove', (ev) => {
    if (!arrasto) return;
    const x0 = Math.min(arrasto.x, ev.clientX);
    const y0 = Math.min(arrasto.y, ev.clientY);
    const w = Math.abs(ev.clientX - arrasto.x);
    const hh = Math.abs(ev.clientY - arrasto.y);
    if (w + hh < 8) return;
    ev.preventDefault();
    Object.assign(arrasto.el.style, { left: `${x0}px`, top: `${y0}px`, width: `${w}px`, height: `${hh}px` });
    arrasto.el.hidden = false;
  });
  window.addEventListener('pointerup', (ev) => {
    if (!arrasto) return;
    const a = arrasto;
    arrasto = null;
    a.el.remove();
    if (a.el.hidden) return;
    ignorarClique = true;
    setTimeout(() => (ignorarClique = false), 0);
    const r = { x0: Math.min(a.x, ev.clientX), x1: Math.max(a.x, ev.clientX), y0: Math.min(a.y, ev.clientY), y1: Math.max(a.y, ev.clientY) };
    const dentro: ModuloSelecionado[] = [];
    el2d.querySelectorAll('[data-mod]').forEach((m) => {
      const b = m.getBoundingClientRect();
      if (b.right < r.x0 || b.left > r.x1 || b.bottom < r.y0 || b.top > r.y1) return;
      const x = { bloco: Number(m.getAttribute('data-bloco')), mod: Number(m.getAttribute('data-mod')) };
      if (!dentro.some((y) => y.bloco === x.bloco && y.mod === x.mod)) dentro.push(x);
    });
    if (!dentro.length) return;
    const base = varios.length ? varios : modSel ? [{ bloco: modSel.bloco, mod: modSel.mod }] : [];
    const todos = [...base];
    for (const x of dentro) if (!todos.some((y) => y.bloco === x.bloco && y.mod === x.mod)) todos.push(x);
    definirSelecao(todos);
  });
  el2d.addEventListener('click', (ev) => {
    if (ignorarClique) return;
    void cliqueNaVista(ev.target, ev);
  });
  // "Mostrar": bloco, estrutura ou um tipo de módulo sozinho (frontal / lateral)
  el2d.addEventListener('change', (ev) => {
    const sel = ev.target instanceof HTMLSelectElement && ev.target.matches('[data-ver-sel]') ? ev.target : null;
    if (!sel) return;
    const [tipo, valor] = [sel.value.slice(0, 1), sel.value.slice(2)];
    if (tipo === 't') vistaTipo = valor;
    else {
      vistaTipo = null;
      if (valor) vistaBloco = Number(valor);
    }
    atualizarVistas();
    el2d.querySelector<HTMLSelectElement>('[data-ver-sel]')?.focus();
  });
  el2d.addEventListener('keydown', (ev) => {
    if (ev.target instanceof Element && ev.target.closest('button')) return; // botões já tratam Enter/Espaço
    if ((ev.key === 'Enter' || ev.key === ' ') && cliqueNaVista(ev.target, ev)) ev.preventDefault();
  });
  app.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && elMenu) fecharMenuModulo();
  });
  // montagem em 3D: espaço pausa/continua, setas trocam de etapa, Esc sai
  window.addEventListener('keydown', (ev) => {
    if (!cena?.montando || !estadoMontagem || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const foco = document.activeElement;
    if (foco instanceof HTMLInputElement || foco instanceof HTMLTextAreaElement || foco instanceof HTMLSelectElement || app.querySelector('dialog[open]')) return;
    if (ev.key === ' ' && !(foco instanceof HTMLButtonElement)) cena.tocarMontagem();
    else if (ev.key === 'ArrowRight') cena.etapaMontagem(estadoMontagem.etapa + 1);
    else if (ev.key === 'ArrowLeft') cena.etapaMontagemAnterior();
    else if (ev.key === 'Escape') cena.pararMontagem();
    else return;
    ev.preventDefault();
  });

  function renderAbas(): void {
    elAbas.replaceChildren(
      ...VISTAS.filter(([id]) => baseadoEmPortaPaletes(cfg) || id !== 'modulos').map(([id, nome]) =>
        h('button', { type: 'button', role: 'tab', class: id === vista ? 'ativo' : '', 'aria-selected': id === vista ? 'true' : 'false', onclick: () => mudarVista(id) }, nome),
      ),
      btnVista,
    );
  }

  // ---------- celular: recolher a vista para o formulário ocupar a tela
  let vistaRecolhida = false;
  function alternarVistaRecolhida(recolher = !vistaRecolhida): void {
    vistaRecolhida = recolher;
    app.classList.toggle('rc-sem-vista', vistaRecolhida);
    btnVista.textContent = vistaRecolhida ? '▾ Mostrar vista' : '▴ Recolher';
    btnVista.setAttribute('aria-expanded', String(!vistaRecolhida));
  }
  alternarVistaRecolhida(false);
  const noCelular = () => window.matchMedia('(max-width: 860px)').matches;

  function mudarVista(nova: Vista): void {
    if (vistaRecolhida) alternarVistaRecolhida(false);
    vista = nova;
    const tresD = vista === '3d';
    el3d.hidden = !tresD;
    el2d.hidden = tresD;
    app.classList.toggle('vista-2d', !tresD);
    renderAbas();
    atualizarVistas();
  }

  // painel oculto: preferência do navegador
  const CHAVE_PAINEL = 'rack-configurator:painel-oculto';
  function alternarPainel(ocultar: boolean): void {
    app.classList.toggle('rc-sem-painel', ocultar);
    btnMostrarPainel.hidden = !ocultar;
    try {
      localStorage.setItem(CHAVE_PAINEL, ocultar ? '1' : '0');
    } catch {
      /* sem armazenamento */
    }
  }

  // ---------- tour guiado (abre sozinho no primeiro acesso; depois pelo "?" ou pelo menu Projeto)
  const CHAVE_TOUR = 'rack-configurator:tour-visto';
  let encerrarTour: (() => void) | null = null;
  function abrirTour(): void {
    encerrarTour?.();
    const noCel = window.matchMedia('(max-width: 860px)').matches;
    // outros produtos: um tour curto da tela deles (a demonstração é do porta-paletes)
    if (!baseadoEmPortaPaletes(cfg)) {
      const nome = resumoProduto(cfg)?.nome ?? 'produto';
      const passosProduto: PassoTour[] = [
        { alvo: () => null, titulo: `${nome}`, texto: `Você está dimensionando um ${nome.toLowerCase()}. As etapas à esquerda são só deste produto; o 3D e os desenhos mudam na hora.` },
        { alvo: () => elPassos, titulo: 'Etapas', texto: 'Medidas, níveis, perfis e o resumo com a verificação. Toque num número para ir direto.', antes: () => noCel && gaveta.definir('meia') },
        { alvo: () => el3d, titulo: 'Vista 3D', texto: noCel ? 'Um dedo gira, dois aproximam e movem.' : 'Arraste para girar, roda para aproximar, botão direito para mover.', antes: () => noCel && gaveta.definir('baixa') },
        { alvo: () => elAbas, titulo: 'Desenhos', texto: 'Frontal, lateral e planta baixa com cotas; baixe em SVG ou o conjunto em DXF (Documentos).' },
        { alvo: () => app.querySelector('details.rc-menu'), titulo: 'Documentos', texto: 'Relatório, proposta comercial (PDF ou Word), manual técnico e os desenhos para CAD.' },
        { alvo: () => elStatus.querySelector('.rc-chip'), titulo: 'Situação da estrutura', texto: 'Mostra se o pré-dimensionamento atende. Toque para ver os avisos no resumo.' },
        { alvo: () => btnInicio, titulo: 'Trocar de produto', texto: 'No Início você escolhe outro produto, abre um projeto salvo ou começa um novo.' },
      { alvo: () => btnAprender, titulo: 'Aprender', texto: 'Produtos, peças com desenhos e capacidade, manuais, glossário e um teste rápido, num lugar só.' },
      ];
      encerrarTour = iniciarTour(passosProduto, () => (encerrarTour = null), app);
      return;
    }
    // a demonstração troca o projeto por um exemplo que cresce passo a passo; no fim, o do usuário volta.
    // Uma cópia fica guardada: se a página fechar no meio do tour, ele volta ao abrir de novo.
    const original = getConfig();
    const idOriginal = idProjeto;
    const modoOriginal = modo;
    const vistaOriginal = vista;
    let ficar = false;
    let emDemo = false;
    if (opcoes.persistir)
      try {
        localStorage.setItem(CHAVE_ANTES_DEMO, JSON.stringify({ cfg: original, id: idOriginal, modo: modoOriginal }));
      } catch {
        /* sem armazenamento */
      }
    const pararTudo = () => {
      if (cena?.apresentando) cena.pararApresentacao();
      if (cena?.simulando) alternarSimulacao();
    };
    const irEtapa = (id: string) => {
      const i = etapas().findIndex((e) => e.id === id);
      if (i >= 0) irParaEtapa(i);
    };
    /** Aplica a etapa da demonstração e leva o painel à etapa que mostra os campos dela. */
    const demo = (e: EtapaDemo, etapaId: string, depois?: () => void) => () => {
      if (!emDemo) {
        emDemo = true;
        vincularProjeto(null); // o exemplo não pode sobrescrever um projeto salvo
      }
      pararTudo();
      if (modo !== 'completo') mudarModo('completo');
      if (vista !== '3d') mudarVista('3d');
      if (noCel) gaveta.definir('meia');
      aplicar(projetoDemo(e));
      irEtapa(etapaId);
      cena?.irPara(etapaAtual().id, planoSelId);
      depois?.();
    };
    const sairDaDemo = () => {
      pararTudo();
      if (cena?.andando) cena.alternarCaminhada();
    };
    const passos: PassoTour[] = [
      { alvo: () => null, titulo: 'Bem-vindo!', texto: 'Vamos montar um armazém juntos, do zero: começa com um módulo só e termina com o galpão funcionando. Seu projeto fica guardado e volta no fim do tour.' },
      // ---------- demonstração: cresce em impressão
      { alvo: () => el3d, titulo: '1. Tudo começa com um módulo', texto: 'Dois quadros (as colunas com o travamento), as longarinas e os paletes. Cada medida vem do palete e da carga.', antes: demo('modulo', 'dimensoes'), leve: true },
      { alvo: () => elEtapa, titulo: 'Os campos do módulo', texto: 'Aqui você define o vão, a profundidade e a altura das colunas. O 3D muda na hora.', antes: demo('modulo', 'dimensoes'), leve: true },
      { alvo: () => el3d, titulo: '2. Níveis de carga', texto: 'Mais níveis até perto do topo. A ferramenta confere se cada longarina e cada coluna aguentam a carga (NBR 15524).', antes: demo('niveis', 'planos'), leve: true },
      { alvo: () => elEtapa, titulo: 'Altura e carga de cada nível', texto: 'Cada nível tem a sua altura, carga e longarina. O medidor mostra o aproveitamento: verde atende, vermelho não.', antes: demo('niveis', 'planos'), leve: true },
      { alvo: () => el3d, titulo: '3. O módulo vira um bloco', texto: 'Oito módulos lado a lado: os vizinhos aproveitam o mesmo quadro, então só o primeiro leva dois.', antes: demo('bloco', 'layout'), leve: true },
      { alvo: () => app.querySelector('.rc-bloco .rc-seg') ?? elEtapa, titulo: '4. Simples ou duplo', texto: 'Um clique e o bloco vira duplo: duas fileiras costas com costas, com espaçador entre elas.', antes: demo('duplo', 'layout'), leve: true },
      { alvo: () => el3d, titulo: '5. Cargas diferentes', texto: 'Tambores no piso, sacaria num módulo, bobinas num nível... Clique em qualquer módulo para trocar a carga de uma posição, do módulo, do nível ou do bloco.', antes: demo('cargas', 'paletes'), leve: true },
      { alvo: () => app.querySelector('.rc-planos') ?? elEtapa, titulo: '6. Novos blocos', texto: 'Cadastre quantos blocos quiser, simples ou duplos, cada um com o seu corredor. Clicando num módulo ele vira túnel ou especial, e Shift + clique edita vários de uma vez.', antes: demo('blocos', 'layout'), leve: true },
      { alvo: () => el3d, titulo: '7. Agora, o galpão', texto: 'Um centro de distribuição de 120 × 70 m: paredes, pilares, 10 docas, recebimento, expedição e picking. A estrutura se encaixa sozinha no espaço que sobra: são milhares de posições-palete.', antes: demo('galpao', 'galpao'), leve: true },
      {
        alvo: () => el3d,
        titulo: '8. A operação funcionando',
        texto: 'Caminhões encostam nas docas, empilhadeiras guardam e separam os paletes, pessoas trabalham no picking. Os indicadores embaixo mostram movimentos por hora, ocupação e docas.',
        antes: demo('galpao', 'galpao', () => {
          if (!cena?.simulando) alternarSimulacao();
          velocidadeSimulacao(5);
        }),
        leve: true,
      },
      {
        alvo: () => el3d,
        titulo: '9. Para mostrar ao cliente',
        texto: 'Em "Apresentar", a câmera passeia sozinha pelo armazém com a operação rodando. Ótimo para reunião, em tela cheia.',
        antes: () => {
          if (!emDemo) demo('galpao', 'galpao')();
          if (!cena?.simulando) alternarSimulacao();
          if (cena && !cena.apresentando) cena.iniciarApresentacao();
        },
        leve: true,
      },
      // ---------- a interface
      { alvo: () => app.querySelectorAll('.rc-ferr-grupo')[0] ?? elFerr3d, titulo: 'Ver', texto: 'Liga e desliga o galpão, vê de cima como planta e abre em tela cheia.', antes: () => cena?.apresentando && cena.pararApresentacao() },
      { alvo: () => app.querySelectorAll('.rc-ferr-grupo')[1] ?? elFerr3d, titulo: 'Explorar', texto: noCel ? 'Ande pelo galpão em primeira pessoa ou dirija uma empilhadeira retrátil pelos corredores, com os analógicos.' : 'Ande pelo galpão (W A S D) ou dirija uma empilhadeira retrátil pelos corredores e veja se a máquina passa.' },
      { alvo: () => app.querySelectorAll('.rc-ferr-grupo')[2] ?? elFerr3d, titulo: 'Operação', texto: 'Simule a operação (com mapa de calor e gráficos), faça a apresentação automática ou veja a estrutura se montar etapa por etapa (Montagem).' },
      { alvo: () => app.querySelector('.rc-cubo'), titulo: 'Cubo de vistas', texto: 'Clique numa face para ver de frente, de lado ou de cima. O ⌂ volta para a perspectiva.' },
      { alvo: () => elAbas, titulo: 'Desenhos técnicos', texto: 'Frontal, lateral e planta baixa com cotas. Em "Módulos", cada variação vira um tipo (A01, B01...) com a vista só dele.', antes: sairDaDemo },
      { alvo: () => btnInicio, titulo: 'Início', texto: 'Escolha o que fazer: projeto rápido, levantamento e checklist, dimensionar a estrutura, ou reabrir um projeto salvo.' },
      { alvo: () => elModo, titulo: 'Rápido ou completo', texto: 'No rápido são 4 perguntas e o armazém se monta sozinho. No completo você ajusta cada detalhe técnico.' },
      { alvo: () => elPassos, titulo: 'Etapas', texto: 'Siga com Avançar ou toque num número para ir direto.', antes: () => noCel && gaveta.definir('meia') },
      { alvo: () => elAlca, titulo: 'Painel em gaveta', texto: 'Arraste esta alça para subir ou descer o painel.' },
      { alvo: () => btnLetras, titulo: 'Letras grandes', texto: 'Aumenta textos e botões de toda a interface. Bom para ler de longe ou sem óculos.' },
      { alvo: () => app.querySelector('details.rc-menu'), titulo: 'Documentos', texto: 'Proposta comercial (PDF ou Word), checklist, relatório, manual de montagem, etiquetas de endereço e a planta para CAD.' },
      { alvo: () => elStatus.querySelector('.rc-chip'), titulo: 'Situação da estrutura', texto: 'Mostra se a estrutura atende as cargas. Toque para ver o resumo e os avisos.' },
      { alvo: () => btnAprender, titulo: 'Aprender', texto: 'A central de aprendizado: os produtos, o banco de produtos com desenhos, peso e capacidade de cada peça, o catálogo, os manuais, o glossário e um teste rápido. Bom para quem está chegando.' },
      {
        alvo: () => btnAjuda,
        titulo: 'Pronto!',
        texto: 'Seu projeto volta agora ao concluir. Se preferir continuar a partir do exemplo do tour, escolha "Ficar com o exemplo". Para rever o tour, é só tocar aqui.',
        acao: { rotulo: 'Ficar com o exemplo', fn: () => (ficar = true) },
      },
    ];
    encerrarTour = iniciarTour(passos, () => {
      encerrarTour = null;
      sairDaDemo();
      if (emDemo) {
        if (ficar) {
          const exemplo = getConfig();
          aplicar(original);
          vincularProjeto(idOriginal);
          definir(exemplo); // dá para desfazer e voltar ao projeto de antes
          avisar('Você ficou com o exemplo do tour. Desfazer (Ctrl+Z) traz o seu projeto de volta.');
        } else {
          aplicar(original);
          vincularProjeto(idOriginal);
        }
        mudarModo(modoOriginal);
        if (vista !== vistaOriginal) mudarVista(vistaOriginal);
      }
      try {
        localStorage.removeItem(CHAVE_ANTES_DEMO);
        localStorage.setItem(CHAVE_TOUR, '1');
      } catch {
        /* sem armazenamento */
      }
    }, app);
  }

  function mudarModo(m: ModoAssistente): void {
    try {
      localStorage.setItem(CHAVE_MODO, m);
    } catch {
      /* sem armazenamento: vale só nesta visita */
    }
    chipFluxo(m);
    btnRapido.classList.toggle('ativo', m === 'rapido');
    btnCompleto.classList.toggle('ativo', m === 'completo');
    btnRapido.setAttribute('aria-pressed', String(m === 'rapido'));
    btnCompleto.setAttribute('aria-pressed', String(m === 'completo'));
    if (m === modo && painelAtual) return;
    modo = m;
    etapa = -1;
    painelAtual = null;
    irParaEtapa(0);
  }

  function irParaEtapa(i: number): void {
    const novo = Math.max(0, Math.min(etapas().length - 1, i));
    if (novo === etapa && painelAtual) return;
    // seguindo adiante, cada etapa deixada para trás pode agir (o modo rápido monta o armazém)
    for (let k = Math.max(0, etapa); k < novo; k++) etapas()[k]?.aoAvancar?.(ctx);
    etapa = novo;
    renderPainel();
    elEtapa.scrollTop = 0;
    atualizarVistas();
    cena?.irPara(etapaAtual().id, planoSelId);
    ultimoGalpao = chaveGalpao();
  }

  // ------------------------------------------------------------ projeto: abrir, salvar, compartilhar
  function getConfig(): RackConfig {
    return JSON.parse(JSON.stringify(cfg));
  }

  /** Troca o projeto inteiro, sem mexer no histórico. */
  function aplicar(novo: unknown): void {
    cfg = normalizar(novo);
    conjuntoEdicao = null;
    descartarMenuModulo();
    planoSelId = cfg.planos[0]?.id ?? null;
    salvar();
    renderPainel();
    atualizarVistas();
    cena?.irPara(etapaAtual().id, planoSelId);
    ultimoGalpao = chaveGalpao();
    opcoes.onChange?.(getConfig());
  }

  /** Troca o projeto inteiro (importar, novo, API); dá para desfazer. */
  function definir(novo: unknown): void {
    registrar(true);
    aplicar(novo);
  }

  function projetosSalvos(): void {
    abrirProjetos(app, {
      atual: getConfig,
      idAtual: () => idProjeto,
      vincular: vincularProjeto,
      avisar,
      abrir(novo, id) {
        vincularProjeto(null); // o projeto que estava aberto não deve ser sobrescrito pelo que vai abrir
        definir(novo);
        vincularProjeto(id);
        avisar(`Projeto "${cfg.projeto.nome}" aberto.`);
      },
    });
  }

  /** Abre um projeto salvo neste navegador, pelo id. */
  function abrirSalvo(id: string): void {
    const p = listarProjetos().find((x) => x.id === id);
    if (!p) return avisar('Projeto não encontrado.');
    vincularProjeto(null);
    definir(p.cfg);
    vincularProjeto(id);
    if (modo === 'rapido') mudarModo('completo');
    mudarVista('planta');
    avisar(`Projeto "${cfg.projeto.nome}" aberto. Clique num módulo da planta para editar; as etapas ficam à esquerda.`);
  }

  function inicio(aoFechar?: () => void): void {
    abrirInicio(app, {
      projetoAtual: cfg.projeto.nome || 'projeto atual',
      persistir: !!opcoes.persistir,
      produto: cfg.produto,
      escolherProduto: (p) => mudarProduto(p),
      fluxo(m, novo) {
        if (novo) reiniciar();
        if (cfg.produto !== 'portaPaletes') mudarProduto('portaPaletes'); // os fluxos são do porta-paletes
        mudarModo(m);
        irParaEtapa(0);
      },
      abrirSalvo,
      verTodos: projetosSalvos,
      importar,
      comparar: solucoes,
      aoFechar,
      vitrine: cena ? (p) => cena?.capturarVitrine(comProduto(configPadrao(), p)) : undefined,
      versao: VERSAO,
      aprender: {
        central: () => central(),
        banco: () => bancoProdutos(),
        catalogo: () => catalogoPecas(),
        manual: () => manualPecas([cfg.produto]),
      },
    });
  }

  function reiniciar(): void {
    vincularProjeto(null);
    definir(configPadrao());
    avisar('Projeto novo criado. Desfazer (Ctrl+Z) traz o anterior de volta.');
  }

  /** Estrutura de volta ao ponto de partida (um bloco simples, medidas e perfis padrão); o resto do projeto fica. */
  function zerarEstrutura(): void {
    const p = configPadrao();
    // produtos que não são porta-paletes: volta só a parte deles ao padrão
    if (!baseadoEmPortaPaletes(cfg)) {
      const atual = getConfig();
      const chave = cfg.produto as 'driveIn' | 'dinamico' | 'pushBack' | 'mezanino';
      definir({ ...atual, [chave]: p[chave] });
      avisar('Estrutura deste produto voltou ao padrão. Desfazer (Ctrl+Z) traz a anterior de volta.');
      return;
    }
    definir({
      ...getConfig(),
      layout: { ...p.layout, blocos: [{ id: '', tipo: 'simples', modulos: 4, especiais: [] }] },
      dimensoes: p.dimensoes,
      coluna: p.coluna,
      estrutura: p.estrutura,
      longarinaAcoId: p.longarinaAcoId,
      planos: p.planos,
      conjuntos: [],
      palete: p.palete,
      // o modo rápido passa a usar os blocos montados à mão (não refaz o arranjo pelo galpão)
      rapido: { ...getConfig().rapido, objetivo: 'blocos' },
    });
    avisar('Estrutura zerada. Nome, cliente, checklist e cores foram mantidos. Desfazer (Ctrl+Z) traz a anterior de volta.');
  }

  function exportar(): void {
    baixar(new TextEncoder().encode(JSON.stringify(cfg, null, 2)), nomeArquivo(cfg, 'Projeto', 'json'), 'application/json');
  }

  function docChecklist(): void {
    if (!cfg.projeto.cliente.trim() && !confirm('O nome do cliente está em branco. Gerar o checklist assim mesmo?')) return;
    baixar(gerarChecklist(cfg), nomeArquivo(cfg, 'Check List', 'docx'), MIME_DOCX);
  }

  async function imagem3d(): Promise<void> {
    if (!cena) return avisar('A vista 3D não está disponível neste navegador.');
    if (vista !== '3d') mudarVista('3d');
    const titulo = [cfg.projeto.nome, cfg.projeto.cliente].filter((x) => x.trim()).join(' · ') || 'Porta-paletes';
    const png = await cena.capturarImagem(titulo);
    if (!png) return avisar('Não foi possível gerar a imagem.');
    baixar(png, nomeArquivo(cfg, 'Vista 3D', 'png'), 'image/png');
    avisar('Imagem baixada no mesmo ângulo da tela. Dica: ajuste a vista antes (Galpão, Planta, cubo).');
  }

  /** BIM: cada peça como elemento IFC 4, com perfil, aço, massa e etapa de montagem */
  function docBim(): void {
    const pecas = pecasDoProjeto(cfg);
    baixar(new TextEncoder().encode(gerarIfc(cfg, pecas)), nomeArquivo(cfg, 'Modelo BIM', 'ifc'), 'application/x-step');
    avisar(`Modelo BIM baixado: ${pecas.length.toLocaleString('pt-BR')} peças em IFC 4, com perfil, aço, massa e etapa de montagem. Abre no Revit, ArchiCAD, Navisworks ou num visualizador IFC gratuito.`);
  }

  function docDxf(): void {
    const prod = resumoProduto(cfg);
    if (prod) {
      const titulo = [cfg.projeto.nome, cfg.projeto.cliente].filter((x) => x.trim()).join(' · ') || prod.nome;
      const dxf = dxfDeDesenhos(
        [
          { titulo: 'PLANTA BAIXA', svg: prod.desenho('planta') },
          { titulo: 'VISTA FRONTAL', svg: prod.desenho('frontal') },
          { titulo: 'VISTA LATERAL', svg: prod.desenho('lateral') },
        ],
        `${titulo} - ${prod.nome}`,
      );
      baixar(new TextEncoder().encode(dxf), nomeArquivo(cfg, 'Desenhos', 'dxf'), 'application/dxf');
      avisar(`Desenhos do ${prod.nome.toLowerCase()} em DXF (planta, frontal e lateral, em milímetros, com camadas): abre no AutoCAD.`);
      return;
    }
    baixar(new TextEncoder().encode(gerarDxf(cfg)), nomeArquivo(cfg, 'Planta', 'dxf'), 'application/dxf');
    avisar('Planta em DXF baixada (milímetros), com camadas de paredes, estrutura, colunas, áreas e textos: abre no AutoCAD.');
  }

  function docEtiquetas(): void {
    abrirEtiquetas(app, cfg);
  }

  /** Imagens da montagem em 3D (uma por etapa) para os manuais; vazio sem 3D */
  function etapas3d(largura = 1200, altura = 800): { titulo: string; texto: string; imagem: string }[] {
    return cena?.capturarMontagem(largura, altura) ?? [];
  }

  async function manualTecnicoWord(): Promise<void> {
    avisar('Gerando o manual técnico em Word (os desenhos viram imagens)…');
    try {
      const bytes = await gerarManualTecnicoDocx(cfg, cena?.capturar() ?? null, lerEmpresa(), etapas3d(900, 600));
      baixar(bytes, nomeArquivo(cfg, 'Manual tecnico', 'docx'), MIME_DOCX);
      avisar('Manual técnico em Word baixado: abre no Word para editar e completar.');
    } catch {
      avisar('Não foi possível gerar o Word do manual técnico.');
    }
  }

  function abrirAtalhos(): void {
    const linhas: [string, string][] = [
      ['Ctrl+Z / Ctrl+Y', 'Desfazer / refazer'],
      ['Ctrl+S', 'Salvar em Projetos salvos'],
      ['Shift (ou Ctrl) + clique', 'Marcar vários módulos (planta, frontal e 3D)'],
      ['Shift + arrastar', 'Marcar vários módulos com um retângulo (planta e frontal)'],
      ['Arrastar / botão direito / roda', '3D: girar / mover / aproximar'],
      ['Duplo clique', '3D: girar em volta do ponto clicado'],
      ['W A S D ou setas', 'Andar e Dirigir'],
      ['R / F', 'Dirigir: sobe / desce o garfo'],
      ['E', 'Dirigir: pega ou deixa o palete'],
      ['Esc', 'Fecha menus e janelas; sai de Andar, Dirigir, da apresentação e da montagem'],
      ['← / →', 'Tour: passo anterior / próximo'],
      ['Espaço · ← / → · Esc', 'Montagem 3D: pausa ou continua · etapa anterior / próxima · sai'],
      ['← / → · PgUp / PgDn · Home / End', 'Banco de produtos: página anterior / próxima · primeira / última'],
      ['Enter (na busca)', 'Banco de produtos: vai à primeira peça encontrada'],
    ];
    const dlg = h(
      'dialog',
      { class: 'rc-dialogo rc-dialogo-medio rc-atalhos' },
      h(
        'div',
        { class: 'rc-calc' },
        h('header', {}, h('h2', {}, 'Atalhos de teclado'), h('span', { class: 'rc-espaco' }), h('button', { type: 'button', class: 'rc-icone neutro', 'aria-label': 'Fechar', onclick: () => dlg.close() }, '✕')),
        h('div', { class: 'rc-rev-corpo' }, h('table', { class: 'rc-tabela' }, h('tbody', {}, ...linhas.map(([k, v]) => h('tr', {}, h('td', {}, h('kbd', {}, k)), h('td', {}, v)))))),
      ),
    );
    dlg.addEventListener('close', () => dlg.remove());
    app.append(dlg);
    dlg.showModal();
  }

  function revisoes(): void {
    abrirRevisoes(app, {
      atual: getConfig,
      ler: (p) => normalizar(p),
      salvar: (descricao) => ctx.alterar((c) => void salvarRevisao(c, descricao), true),
      voltar: (r) =>
        ctx.alterar((c) => {
          const lista = c.revisoes;
          Object.assign(c, normalizar(r.projeto));
          c.revisoes = lista;
          c.projeto.revisao = String(r.numero);
        }, true),
      avisar,
    });
  }

  /** Classes de peça do produto na ordem do catálogo (de baixo para cima, como se monta) */
  const ordemPecas = (p: RackConfig['produto']) => fichasDoProduto(p).map((f) => f.classe).filter((c): c is NonNullable<typeof c> => !!c);

  /** Imagens do manual didático de um produto: as peças em destaque e as etapas da montagem */
  function imagensProduto(p: RackConfig['produto']): ImagensProduto {
    const base = paraImagens(comProduto(cfg, p));
    const classes = fichasDoProduto(p)
      .map((f) => f.classe)
      .filter((c): c is NonNullable<typeof c> => !!c);
    return { pecas: cena?.capturarPecas(base, classes, 640, 420, classes) ?? new Map(), etapas: cena?.capturarMontagem(1000, 640, base) ?? [] };
  }

  function manualPecas(produtos: RackConfig['produto'][]): void {
    if (produtos.length > 1) avisar('Montando o catálogo completo com as imagens de todos os produtos…');
    setTimeout(() => imprimirManualPecas(cfg, produtos, new Map(produtos.map((p) => [p, imagensProduto(p)]))), 30);
  }

  async function manualPecasWord(produtos: RackConfig['produto'][]): Promise<void> {
    avisar('Gerando o manual didático em Word…');
    try {
      const el = montarManualPecas(cfg, produtos, new Map(produtos.map((p) => [p, imagensProduto(p)])));
      const bytes = await docxDeDocumento(el, cfg, lerEmpresa());
      baixar(bytes, nomeArquivo(cfg, 'Manual didatico das pecas', 'docx'), MIME_DOCX);
      avisar('Manual didático das peças em Word baixado.');
    } catch {
      avisar('Não foi possível gerar o Word do manual didático.');
    }
  }

  /** Central de aprendizado: junta produtos, banco, catálogo, manuais, montagem, glossário e segurança */
  function central(): void {
    abrirCentral(app, {
      atual: getConfig,
      imagem3d: (c, classe, p) => cena?.capturarPecas(paraImagens(comProduto(c, p)), [classe], 720, 420).get(classe),
      banco: (inicio) => bancoProdutos(inicio),
      catalogo: (p) => catalogoPecas(p),
      manualDidatico: (ps) => manualPecas(ps),
      manualDidaticoWord: (ps) => void manualPecasWord(ps),
      manualMontagem: () => (baseadoEmPortaPaletes(cfg) ? imprimirManual(cfg, etapas3d()) : imprimirManualTecnico(cfg, cena?.capturar() ?? null, lerEmpresa(), etapas3d())),
      manualTecnico: () => imprimirManualTecnico(cfg, cena?.capturar() ?? null, lerEmpresa(), etapas3d()),
      manualTecnicoWord: () => void manualTecnicoWord(),
      planilhaBanco: () => baixar(new TextEncoder().encode(bancoPecasCsv(cfg)), nomeArquivo(cfg, 'Banco de pecas', 'csv'), 'text/csv;charset=utf-8'),
      montagem3d: () => {
        if (vista !== '3d') mudarVista('3d');
        if (!cena?.montando) cena?.iniciarMontagem();
      },
      tour: () => abrirTour(),
      solucoes: () => solucoes(),
    });
  }

  /** Banco de produtos (livro), com as imagens 3D das peças em destaque */
  function bancoProdutos(inicio?: string): void {
    abrirBancoProdutos(
      app,
      {
        atual: getConfig,
        imagem3d: (c, classe, p) => {
          if (!cena) return undefined;
          const extras = new Map<typeof classe, VistasExtras>();
          const seq = cena.capturarPecas(paraImagens(comProduto(c, p)), [classe], 960, 520, ordemPecas(p), extras);
          return { sequencia: seq.get(classe), ...extras.get(classe) };
        },
      },
      inicio,
    );
  }

  function catalogoPecas(inicio?: RackConfig['produto'] | 'todas'): void {
    abrirCatalogoPecas(app, {
      atual: getConfig,
      imagens: (c, classes) => cena?.capturarPecas(c, classes, 640, 420, classes) ?? new Map(),
      vistas: cena
        ? (c, classes) => {
            const extras = new Map<NonNullable<ReturnType<typeof ordemPecas>[number]>, VistasExtras>();
            const seq = cena!.capturarPecas(c, classes, 640, 420, classes, extras);
            return new Map(classes.map((k) => [k, { sequencia: seq.get(k), ...extras.get(k) }] as const));
          }
        : undefined,
      banco: (f) => bancoProdutos(idPaginaDaFicha(f)),
      manual: (p) => manualPecas([p]),
    }, inicio);
  }

  function solucoes(): void {
    abrirSolucoes(app, {
      atual: getConfig,
      usar(novo) {
        etapa = 0; // o produto pode ter mudado: as etapas também
        definir(novo);
        etapa = -1;
        painelAtual = null;
        irParaEtapa(0);
        if (vista === 'modulos' && !baseadoEmPortaPaletes(cfg)) mudarVista('3d');
        else atualizarVistas();
        avisar('Solução aplicada ao projeto. Ajuste nas etapas; Ctrl+Z volta ao que era.');
      },
    });
  }

  function docListaPecas(): void {
    baixar(new TextEncoder().encode(listaPecasCsv(cfg)), nomeArquivo(cfg, 'Lista de pecas', 'csv'), 'text/csv;charset=utf-8');
    avisar('Lista de peças baixada: item, especificação, quantidade, peso e preço (abre no Excel).');
  }

  function docPecasEtapa(): void {
    baixar(new TextEncoder().encode(pecasPorEtapaCsv(cfg)), nomeArquivo(cfg, 'Pecas por etapa', 'csv'), 'text/csv;charset=utf-8');
    avisar('Peças por etapa da montagem baixadas: o que separar para cada etapa, com uma coluna para marcar (abre no Excel).');
  }

  function docPecasTipo(): void {
    baixar(new TextEncoder().encode(pecasPorTipoCsv(cfg)), nomeArquivo(cfg, 'Pecas por tipo', 'csv'), 'text/csv;charset=utf-8');
    avisar('Lista de peças por tipo baixada (A01, A02…): quadros, colunas, longarinas e acessórios de cada módulo, com os totais (abre no Excel).');
  }

  function docEnderecos(): void {
    baixar(new TextEncoder().encode(enderecosCsv(cfg)), nomeArquivo(cfg, 'Enderecos', 'csv'), 'text/csv;charset=utf-8');
    avisar('Lista de endereços baixada: Rua-Prédio-Nível-Apartamento de cada posição de palete (abre no Excel).');
  }

  function docDimensionamento(): void {
    baixar(gerarDimensionamento(cfg), nomeArquivo(cfg, 'Dimensionamento', 'xlsx'), MIME_XLSX);
  }

  function proposta(): void {
    abrirProposta(app, ctx, { capturar3d: () => cena?.capturarVistas() ?? {}, avisar });
  }

  function relatorio(): void {
    if (!baseadoEmPortaPaletes(cfg)) imprimirRelatorioProduto(cfg, cena?.capturar() ?? null);
    else imprimirRelatorio(cfg, cena?.capturar() ?? null);
  }

  /** Documento que por enquanto só existe para o porta-paletes */
  function soPortaPaletes(fn: () => void): () => void {
    return () => (baseadoEmPortaPaletes(cfg) ? fn() : avisar('Este documento é do porta-paletes. Para este produto há o relatório, a proposta, o manual técnico e o DXF.'));
  }

  /** Faixa acima do título da etapa: o produto (fora do porta-paletes) ou o fluxo em uso */
  function chipFluxo(m: ModoAssistente): void {
    const fluxo = m === 'checklist' || m === 'dimensionar';
    elFluxo.hidden = !(cfg.produto !== 'portaPaletes' || fluxo);
    if (cfg.produto !== 'portaPaletes') {
      const nome = cfg.produto === 'driveIn' ? (cfg.driveIn.tipo === 'driveIn' ? 'Drive-in' : 'Drive-through') : cfg.produto === 'autoportante' ? 'Autoportante' : cfg.produto === 'mezanino' ? 'Mezanino' : NOME_SISTEMA[sistemaDe(cfg)];
      elFluxo.replaceChildren(h('span', {}, `Produto: ${nome}`), h('button', { type: 'button', class: 'rc-link', onclick: () => inicio() }, 'trocar de produto'));
    }
    else if (fluxo) elFluxo.replaceChildren(h('span', {}, `Fluxo: ${NOME_FLUXO[m]}`), h('button', { type: 'button', class: 'rc-link', title: 'Mostra todas as etapas', onclick: () => mudarModo('completo') }, 'ver todas as etapas'));
  }

  /** Troca o produto do projeto (as etapas, o 3D e as vistas seguem o produto) */
  function mudarProduto(p: RackConfig['produto']): void {
    etapa = 0; // as etapas mudam com o produto
    if (cfg.produto !== p)
      ctx.alterar((c) => {
        c.produto = p;
        // drive-in: rua e níveis acompanham o palete do projeto, se o padrão não servir
        if (!baseadoEmPortaPaletes(c)) {
          const mudou = p === 'driveIn' ? ajustarDriveInAoPalete(c, novoId) : p === 'mezanino' ? [] : ajustarFluxoAoPalete(c, novoId);
          if (mudou.length) setTimeout(() => avisar(`Ajustado ao palete do projeto: ${mudou.join(' e ')}.`), 0);
        }
      });
    if (cena?.montando) cena.etapaMontagem(0);
    etapa = -1;
    painelAtual = null;
    irParaEtapa(0);
    if (vista === 'modulos') mudarVista('3d');
    else atualizarVistas();
    cena?.irPara(etapas()[0].id, planoSelId);
    renderAbas(); // a aba Módulos é só do porta-paletes
  }

  async function copiarLink(): Promise<void> {
    const link = linkDoProjeto(cfg, location.href);
    try {
      await navigator.clipboard.writeText(link);
      avisar('Link do projeto copiado. Quem abrir recebe uma cópia deste projeto.');
    } catch {
      // sem permissão de área de transferência (ex.: página sem HTTPS): mostra o link para copiar à mão
      prompt('Copie o link do projeto:', link);
    }
  }

  function importar(): void {
    entradaArquivo.value = '';
    entradaArquivo.click();
  }
  entradaArquivo.addEventListener('change', async () => {
    const arq = entradaArquivo.files?.[0];
    if (!arq) return;
    try {
      definir(JSON.parse(await arq.text()));
      avisar(`Projeto "${cfg.projeto.nome}" importado.`);
    } catch {
      alert('Não foi possível ler o arquivo: o conteúdo não é um JSON válido.');
    }
  });

  // ------------------------------------------------------------ início
  if (doLink) {
    // o projeto do link substitui o que estava salvo aqui; o anterior fica a um "desfazer" de distância
    if (salvoLocal) passado.push(JSON.stringify(normalizar(salvoLocal)));
    history.replaceState(null, '', location.pathname + location.search);
    salvar();
  }
  // documentos que só existem para o porta-paletes / autoportante: somem do menu nos outros produtos
  for (const b of app.querySelectorAll<HTMLElement>('.rc-menu-itens button'))
    if (/^(Checklist|Dimensionamento \(|Endereços|Peças por tipo|Etiquetas)/.test(b.textContent ?? '')) b.setAttribute('data-so-pp', '');
  renderAbas();
  mudarModo(modo);
  let painelOculto = false;
  try {
    painelOculto = localStorage.getItem(CHAVE_PAINEL) === '1';
  } catch {
    /* sem preferência */
  }
  alternarPainel(painelOculto);
  // primeiro acesso: o tour abre sozinho, depois que a tela se assenta
  let tourVisto = true;
  try {
    tourVisto = localStorage.getItem(CHAVE_TOUR) === '1';
  } catch {
    /* sem armazenamento: não insiste */
  }
  // tela de início ao abrir (dá para desligar nela); no primeiro acesso o tour vem depois dela
  let temporizadorTour = 0;
  if (opcoes.persistir && !doLink && (mostrarInicioAoAbrir() || !tourVisto)) inicio(() => {
    if (!tourVisto) {
      tourVisto = true;
      temporizadorTour = window.setTimeout(abrirTour, 600);
    }
  });
  else if (!tourVisto && opcoes.persistir) temporizadorTour = window.setTimeout(abrirTour, 1400);
  if (vista !== '3d') mudarVista(vista);
  else atualizarVistas();
  cena?.irPara('layout', null, true);
  if (doLink) avisar(salvoLocal ? 'Projeto aberto pelo link. Desfazer (Ctrl+Z) volta ao que estava salvo neste navegador.' : 'Projeto aberto pelo link.');

  return {
    getConfig,
    setConfig: definir,
    irParaEtapa,
    desfazer,
    refazer,
    destruir() {
      clearInterval(relogioSim);
      clearTimeout(temporizadorTour);
      encerrarTour?.();
      gaveta.destruir();
      window.removeEventListener('keydown', aoTeclar);
      document.removeEventListener('pointerdown', aoClicarFora);
      document.removeEventListener('fullscreenchange', aoSairDaTelaCheia);
      clearTimeout(temporizadorAviso);
      cena?.destruir();
      raiz.replaceChildren();
    },
  };
}
