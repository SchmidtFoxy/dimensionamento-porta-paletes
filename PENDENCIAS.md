# Rodada de melhorias — andamento

Pedido do usuário (12/11/2026): aplicar as melhorias 1 a 10 abaixo e, ao concluir, publicar em
https://paletes.lsvdel.com. Este arquivo é atualizado a cada item concluído, para o trabalho poder
ser retomado de onde parou.

Regra para cada item: só marcar como feito depois de `npm run build` passar (tipos + testes) e de
conferir no navegador.

| # | Melhoria | Situação |
| --- | --- | --- |
| 9 | Dimensionamento automático (coluna e longarinas mais leves que atendem) | feito e conferido na tela |
| 10 | Propriedades reais de seção no catálogo (área, inércia, módulo) | feito e conferido na tela |
| 3 | Corredores com larguras diferentes | feito e conferido na tela |
| 6 | Acessórios no 3D e nos quantitativos (protetor, guard rail, tela, limitador, trav. superior) | feito e conferido na tela |
| 7 | Orçamento (preços por item, total no resumo e no relatório) | feito e conferido na tela |
| 8 | Relatório com a identidade da empresa (logo, cabeçalho, rodapé) | feito e conferido na tela |
| 12 | Tela cheia no celular com giroscópio (pedido extra do usuário) | feito; testado só em simulação — conferir em celular de verdade |
| 13 | Tirar a logo e o rodapé da Águia do relatório (pedido extra) | feito |
| 14 | Interface em estilo vidro (glass) com tema claro e escuro alternável (pedido extra) | feito e conferido na tela |
| 1 | Vários projetos salvos no navegador | feito e conferido na tela |
| 2 | Níveis diferentes por bloco | feito e conferido na tela |
| 5 | Obstáculos / área não retangular no calculador | feito e conferido na tela (só retângulos; área em L = marcar o canto que falta) |
| 4 | Planta do cliente em DXF e PDF no calculador | DXF feito (linhas, polilinhas, círculos, arcos; não lê blocos). PDF NÃO feito: exige embutir o pdf.js (~1 MB a mais no arquivo); decidir com o usuário |
| 11 | Login e projetos no servidor | fora desta rodada (decidir com o usuário; depende de backend / ABP) |

## Publicação

Depois de tudo: `npm run build` e enviar `dist/index.html` e `dist/catalogo.exemplo.json` para
`/var/www/porta-paletes/` na VPS (ver README, "Publicar em uma VPS"). Não apagar o `catalogo.json`
do servidor, se existir.

## Rodada 19/11/2026 — sem dependências de terceiros

Pedido do usuário: nenhum framework/biblioteca não homologado (TypeScript pode). Feito:
three.js → `src/motor/` (WebGL2 próprio), fflate → `src/compactacao.ts`, Vite → `ferramentas/empacotar.mjs`
e `ferramentas/servidor.mjs`, Vitest → `node:test`. 43 testes passando; links antigos (#p=) continuam
abrindo; site caiu de 761 KB para 351 KB. Conferido no navegador (3D, sombras, clique em módulo, cotas,
tema claro). **Ainda não publicado** (o site no ar segue na 0.3.4 com three.js).

Próximo (plano combinado com o usuário):
1. Fase 1 — FEITA (19/11): palete de tábuas e 7 tipos de carga com ocupação (`src/cargas.ts`); etapa "Galpão"
   com modelos prontos, paredes cortadas automaticamente, pilares, docas, picking, telhado (`src/cenario.ts`);
   botão Planta e afastar a câmera vira planta; modo Andar (`src/motor/caminhada.ts`). Tela cheia corrigida
   (só a área 3D; com Vidro ficava presa no painel). Conferido no navegador; joystick do celular não testado
   em aparelho de verdade. Extra (pedido do usuário): clicar no módulo/nível troca a carga com cartões
   ilustrados (miniaturas feitas pelo motor) e alcance posição/módulo/nível do bloco/bloco/projeto
   (`palete.trocas` em modelo.ts; a troca mais específica vence). Ideia pendente: botão "calcular estrutura para este galpão" descontando picking e docas.
2. Fase 2 — FEITA (19/11): `src/simulacao.ts` (pura, testada): caminhões chegam/dão ré/encostam/saem,
   contrabalançadas descarregam e carregam (porta→fundo), retráteis guardam/separam pelos corredores
   (sem galpão: reorganizam o estoque), separadores com carrinho no picking e conferente. Modelos em
   `src/modelos3d.ts`. Botão "Simular" + barra com pausa, 1×/5×/20×, parar e indicadores (relógio,
   mov./hora, ocupação, docas, caminhões, recebidos, expedidos). 1120 posições a 20×: ~165 fps.
   Extra: cubo de vistas no canto (Frente/Trás/Esquerda/Direita/Topo + ⌂ 3/4), `src/cuboVista.ts`.
   Não feito: colisão entre veículos (podem se cruzar), estudo de capacidade de verdade.
2b. Pedido do usuário para o futuro: subir a planta do cliente e gerar o galpão 3D dela. DWG é fechado
   (exigiria biblioteca de terceiros); caminho proposto: o cliente exporta DXF, reconhecer paredes,
   pilares e portas pelas camadas e montar o cenário a partir disso, com o calculador encaixando a estrutura.
3. Fase 3 — FEITA (19/11, v0.5.0): Documentos → "Proposta comercial…" (`src/propostaTela.ts`): dados da
   empresa no navegador (`src/empresa.ts`, logo e cor), condições comerciais no projeto (`cfg.proposta`),
   conteúdo único (`src/proposta.ts`) que vira PDF (impressão) e Word (`src/docxProposta.ts`, testado
   abrindo no Word da máquina: 5 páginas, tabelas e imagens ok). Imagens: 3D do galpão e vista de cima
   (`cena.capturarVistas`) + planta 2D. Preços vêm do Orçamento (etapa Resumo).
4. Interface mais intuitiva (pedido de 19/11). FEITO (v0.6.0): modo Rápido (4 perguntas, padrão no
   primeiro acesso; `src/etapasRapidas.ts` + montagem automática `src/montagem.ts`) e modo Completo
   (as 9 etapas), alternados no topo; painel das etapas pode ser ocultado ("⟨" / "☰ Etapas");
   navegação: sem a câmera deitar ao afastar, zoom em direção ao cursor com inércia, duplo clique centra
   o giro, cubo de vistas pode ser arrastado; celular com a vista 3D menos apertada.
   FEITO (v0.7.0): gaveta no celular (`src/gaveta.ts`, 3 alturas, arrastar/tocar a alça; topo numa linha),
   tour guiado (`src/tour.ts`; abre sozinho no 1º acesso, "?" no topo e "Tour guiado" no menu Projeto),
   modo andar atravessa módulos túnel, segundo analógico (direita) para olhar no celular.
   Não testado em celular de verdade: gaveta, analógicos, duplo toque, arraste do cubo.
   v0.7.1: pisca/travadas no celular — redesenho imediato ao mudar o tamanho da vista (gaveta, barra do
   navegador), desenho só quando algo muda (parado: 4 q/s), resolução 1,5× no toque e baixando sozinha se
   ficar abaixo de ~40 q/s, sombra 2048 no celular, sem desfoque do vidro no celular. Analógico de olhar
   estava espelhado (corrigido).
5. Rodada livre ("vai melhorando", 19/11):
   - v0.8.0: trânsito na simulação (espera quem está à frente, contorna quem está parado, ocioso abre
     caminho, separadores andam pela mão direita; sobreposições caíram ~70%, teste no CD);
     endereçamento WMS Rua-Prédio-Nível-Apto (`src/enderecos.ts`): placas RUA no 3D, endereço no menu
     do módulo, Documentos → "Endereços do armazém (.csv)".
   - v0.8.1: mapa de calor do trânsito (botão 🔥 Calor na barra da simulação); dica ao passar o mouse
     com o endereço; Documentos → "Imagem da vista 3D (.png)"; modo Rápido remonta a estrutura a cada
     resposta (picking ligado tira módulos em vez de aumentar o galpão — pedido do usuário).
   - v0.8.2: modo Completo, etapa Galpão: aviso quando a estrutura não cabe + botão "Encaixar a
     estrutura no galpão" (`encaixarNoGalpao` em montagem.ts, via Ctx: importar montagem no painel
     cria dependência circular que o empacotador recusa).
   - v0.9.0: modo Dirigir (empilhadeira retrátil em terceira pessoa, `Caminhada.veiculo`); modo Rápido,
     passo 1: planta do galpão ao vivo (`src/plantaGalpao.ts`) e cartões de arranjo das fileiras
     (o que couber mais / comprimento / largura, `cfg.rapido.arranjo`) + fileiras simples nas paredes —
     pedido do usuário. `encaixarNoGalpao` agora respeita a orientação (auto testa as duas).
   - v0.9.1: planta de implantação no galpão na proposta (PDF e Word, chave 'implantacao') e no resumo
     do modo Rápido; ação "Dirigir" no resumo e no tour.
   - v0.9.2: comparar projetos salvos lado a lado (`compararProjetos` em projetos.ts; melhor de cada linha
     em destaque).
   - v0.9.3: dirigindo, E (ou botão "Pegar / deixar" no celular) pega o palete à frente do garfo na
     altura dele e guarda em posição vazia (`acaoGarfo` em cena3d.ts; desliga com a simulação rodando).
   - v0.9.4 (pedidos do usuário): passo 1 do modo Rápido com "Áreas do galpão" (profundidade da área
     das docas, largura do picking, divisão recebimento/expedição) e "✏ Marcar a área dos
     porta-paletes" (arrastar retângulo na planta → `definirAreaEstrutura` em montagem.ts, que vira
     areaDocas/larguraPicking e as folgas `cenario.folgaFundo/Esquerda/Direita`); "Ocupar todo o
     espaço" zera as folgas; divisão também no modo Completo. Botão ⌂ do cubo passou para o lado do
     cubo (ficava coberto pelas faces).
   - v0.9.5: gráficos da operação na simulação (📈; `historico` e `usoFrota` em simulacao.ts,
     `src/graficos.ts`); etiquetas de endereço com Code 128-B próprio (`src/etiquetas.ts`, folha A4 24 ×
     70×37 mm; tabela conferida por soma/unicidade e à mão — pedir para o usuário testar com leitor).
   - v0.9.6: minimapa nos modos Andar e Dirigir.
   - v0.9.7: modo Apresentação 🎬 (câmera passeia sozinha: geral, docas, corredor, planta, outro lado;
     para com toque/rolagem/tecla na vista).
   - v0.9.8: barra de botões do 3D numa linha só (rolando) no celular.
   - v0.9.9: régua 📏 no 3D (dois cliques medem; total, horizontal e altura; Esc sai).
   - v0.10.0: placa de capacidade "MÁX. X kg/nível" sob as placas de rua (NBR 15524).
   - v0.10.1: Documentos → "Planta para CAD (.dxf)" (`src/dxfExporta.ts`, DXF R12 em mm, camadas;
     lido de volta pelo próprio `lerDxf` no teste). Não testado no AutoCAD de verdade.
   - v0.10.2: modo Rápido, passo 1: "📐 Medidas pela planta do cliente (DXF)" (contorno do desenho →
     comprimento e largura). Corrigido bug do calculador: área estreita (galpão pequeno + área de docas
     grande) dava conta negativa e "Invalid array length", travando a remontagem.
   - v0.11.0 (pedidos do usuário, 20/11): tipos de módulo A01/A02/B01 (`src/tiposModulo.ts`; letra = vão/tipo/
     paletes, número = variação de níveis; inicial × continuação), aba "Módulos" com frontal + lateral de cada
     tipo, código de cada módulo na planta baixa e na frontal, seção no relatório. Módulo especial com níveis
     próprios (menu do módulo → "Níveis só deste módulo": altura, carga e longarina só dele; vira um conjunto
     "Módulo Bx·My" verificado em separado). Documentos → "Manual de montagem" (`src/manualMontagem.ts`:
     segurança, conferência das peças, ferramentas, marcação com eixos dos quadros, sequência, tipos com cotas,
     tolerâncias, inspeção e assinaturas). Tela de início "O que você quer fazer?" (`src/inicio.ts`) com fluxos
     (rápido, levantamento e checklist, dimensionar, completo) e reabrir projetos salvos; botão ⌂ Início.
   Próximo: outros produtos (dinâmico, push back, drive-in, autoportante, mezanino) depois do porta-paletes.
   - v0.11.1: fluxo "Levantamento e checklist" começa pela etapa enxuta "Projeto" (`etapaProjeto` em painel.ts:
     só nome, cliente, data, revisão); seleção de vários módulos na planta/frontal (Shift/Ctrl + clique ou botão
     "Selecionar vários" para toque) com menu que aplica tipo, vão, vão livre e níveis próprios a todos
     (`criarMenuVarios` em menuModulo.ts).
   - v0.11.2: Shift/Ctrl + arrastar um retângulo na planta/frontal marca vários; Shift/Ctrl + clique no 3D
     também; atalhos "o bloco inteiro" e "esta posição em todos os blocos" nos menus do módulo. Acessibilidade
     (pedido do usuário, usa óculos): barra do 3D em grupos com nome (Ver / Explorar / Operação), botões
     maiores e com contraste, fixa no topo da vista (a altura dela vai para `--alt-ferr` e empurra legenda,
     cubo e menu do módulo); botões do topo maiores. Janela de início sem espaço vazio.
   - v0.11.3: botão "AA" no topo = letras grandes (`aparencia.grande`, classe `rc-grande`: zoom no painel,
     menus, janelas, barras; o 3D não muda; Claro/Vidro/Início viram só ícone abaixo de 1280 px). Vistas 2D:
     cabeçalho maior e com contraste; "Mostrar" (select) troca bloco/estrutura por um tipo de módulo sozinho
     (frontal ou lateral só do A01, A02…; `OpcoesVista.tipo`, `desenhoTipo(cfg, código, parte)`).
   - v0.12.0 (pedido do usuário): tour em demonstração (`src/demo.ts`, `projetoDemo(etapa)`): o exemplo cresce
     de um módulo → níveis → bloco → duplo → cargas → vários blocos → galpão → simulação → apresentação,
     passando pelos campos de cada etapa; depois a interface (grupos do 3D, desenhos, Início, modos, letras
     grandes, documentos). O projeto do usuário fica em 'rack-configurador:antes-demo' e volta no fim (ou ao
     reabrir a página, se ela fechar no meio); "Ficar com o exemplo" aplica com desfazer. Régua 📏 saiu da barra
     (pedido do usuário; o código da medição ficou em cena3d.ts, sem botão).
   - v0.12.1: tour termina num centro de distribuição (milhares de posições); peças por tipo de módulo
     (`pecasDoTipo`: quadros, colunas, sapatas, chumbadores e longarinas, inicial × continuação, total e kg de
     um módulo) na aba Módulos e no manual; vista frontal: clicar num nível abre o menu do módulo nele
     (alvo por nível, `data-nivel`) para trocar a carga só dele (pedido do usuário). Tema claro + vidro conferido.
   - v0.12.2: frontal 2D desenha a carga de cada posição pelo tipo (caixas, bloco, sacaria, tambores, IBC,
     bobinas; vazio sem palete; misto alterna), igual ao 3D (`desenharCarga` em vistas2d.ts).
   Próximo passo do DXF do cliente: reconhecer pilares e paredes internas pelas camadas.
   Ideias ainda não feitas: gráfico dos indicadores da simulação ao longo do tempo; colisão da
   empilhadeira dirigida com os veículos da simulação; galpão a partir do DXF do cliente.

## Anotações de retomada

- 13/11/2026: itens 1, 2, 3, 5, 6, 7, 8, 9, 10, 12, 13, 14 e o DXF do item 4 concluídos; 42 testes passando; build em dist/.
- Falta: PDF no calculador (item 4), item 11 (backend) e conferir o giroscópio em um celular de verdade.
- Publicação: ver se o envio ao servidor já foi feito (comparar a versão no rodapé do site).

## Rodada 20/11/2026 — ajustes por módulo (clientes exigentes)

- v0.13.0: menu do módulo (2D ou 3D, um ou vários) ganhou "Estrutura e acessórios": altura das colunas só
  do módulo (vira um tipo novo, ex. A02; o quadro compartilhado fica com a maior das duas alturas; módulo
  mais baixo perde os níveis acima do topo), travamento em X no fundo, travamento superior e protetor de
  coluna (sim/não/como no projeto), tela de fundo (nylon/metálica) e piso dos níveis (bandeja aramada,
  bandeja metálica, OSB). Modelo: `cfg.ajustes` (`AjusteModulo`, `ajustarModulo` em modelo.ts); geometria
  com `VaoGeo.altura/ajuste` e `Fileira.alturasQuadros`; acessórios, quantitativos (quadros por altura,
  diagonais por altura, itens novos com preço: travX, bandejaAramada, bandejaMetalica, osbM2), verificação
  da coluna na altura maior e pé-direito; 3D e frontal desenham tudo.
  Ainda não: vista lateral por módulo com altura diferente (usa a do projeto); "remover o travamento do
  quadro" (diagonais) — entendido como travamento em X / superior; confirmar com o usuário.
- v0.13.1 (esclarecido pelo usuário: "tirar o travamento" = travamento superior só em algumas posições):
  regra da empresa na etapa Colunas — "só com colunas a partir de X mm" (padrão 8000) e "um a cada N
  quadros" (padrão 3; as pontas do bloco sempre levam); o ajuste por módulo continua forçando sim/não
  (`travSuperiorAlturaMin`, `travSuperiorACada` em `estrutura`).
- v0.14.0: acessórios no estilo das cargas — menu do módulo com cartões (piso dos níveis: sem piso, bandeja
  aramada, bandeja metálica, OSB, com "Níveis: todos / nível N"; do módulo: travamento em X, trav. superior e
  protetor em 3 estados, tela de nylon / metálica) e "Aplicar em: este módulo / bloco inteiro / esta posição
  em todos os blocos / projeto"; com vários selecionados, vale para a seleção. Piso virou troca por posição
  (`cfg.pisosNivel`, `trocarPiso`, `pisoDaPosicao`; projetos da v0.13 convertidos). Qualquer acessório
  diferente gera variação de tipo; códigos numerados pela quantidade (o mais comum é o 01). Frontal do bloco
  mostra pisos, tela, X, protetores e travamento superior; a frontal do tipo também.
- v0.14.1: bandeja/OSB mais visível na frontal (70 mm); vista lateral usa a altura do quadro mais alto de
  cada fileira; Documentos → "Peças por tipo de módulo (.csv)" (`pecasPorTipoCsv`).
- v0.15.0: botão "🎨 Tipos" (grupo Ver do 3D): longarinas e faixa no piso com a cor do tipo de cada módulo,
  cargas escondidas (só a estrutura; com a simulação rodando ficam) e legenda com código e quantidade
  (`CORES_TIPO`, `corDoTipo` em tiposModulo.ts; `definirCorPorTipo` na cena). A dica do mouse mostra o tipo.
- v0.15.1: proposta (PDF e Word) com "Composição dos módulos" (tipo, descrição com os acessórios, quantidade
  e total) e os acessórios novos (travamento em X, bandejas, OSB, telas de módulo) no escopo.
- v0.16.0 (pedido do usuário): Documentos → "Manual técnico completo" (`src/manualTecnico.ts`): capa com
  logo da empresa e sumário; 1. detalhamento (o relatório: dados, verificação, quantitativos, desenhos,
  tipos); 2. especificação das peças (coluna, quadro, longarinas com seção, aço, kg/m, capacidade do par,
  acessórios); 3. peças por tipo de módulo; 4. manual de montagem; 5. uso, inspeção e manutenção (NBR
  15524-2). Subseções numeradas (1.1…, 4.1…). Só PDF (impressão); Word ainda não.
- v0.16.1: Documentos → "Manual técnico completo (Word)" (`src/manualTecnicoWord.ts`): converte o mesmo
  documento do PDF em blocos do gerador de Word (novos blocos `subtitulo`, `lista`, tabelas com
  `larguras`, imagens com qualquer nome); desenhos SVG → PNG. Conferido no navegador: .docx de ~4 MB, XML
  válido, 31 tabelas, 16 imagens, as 5 seções. Não aberto no Word de verdade (o arquivo não sai do navegador
  de teste); o gerador é o mesmo da proposta, que já foi aberta no Word.
- v0.17.0: Planta para CAD (.dxf) com o código de cada módulo (camada TIPOS) e, à direita da planta, a
  frontal + lateral de cada tipo (ELEVACAO, LONGARINAS, ACESSORIOS, COTAS). Revisões do projeto (Projeto →
  "Revisões do projeto…", `src/revisoes.ts`): salvar Rev. 0, 1, 2… com descrição (cópia dentro do projeto,
  até 20; não vão no link), comparar com o atual (`diferencas`: layout, medidas, perfis, níveis, tipos e
  peças) e voltar a uma revisão (com desfazer); histórico de revisões na capa do manual técnico.
  Próximo: outros produtos (dinâmico, push back, drive-in, autoportante, mezanino), quando o usuário validar.

## Outros produtos (pedido do usuário, 21/11/2026)

Plano: 1) base de produtos + drive-in; 2) dinâmico e push back (reaproveitam a "rua profunda"); 3) autoportante
e mezanino (estruturas diferentes).
- v0.18.0: `cfg.produto` ('portaPaletes' | 'driveIn') e `cfg.driveIn` (modelo.ts; `PRODUTOS`, `TRILHOS_DRIVEIN`
  de exemplo). Escolha do produto na tela de início (os outros aparecem "em breve"). Drive-in / drive-through
  (`src/driveIn.ts`): geometria (ruas, paletes em profundidade, quadros a cada passo, níveis de trilhos),
  verificação simplificada (trilho por palete corrigido pelo passo; coluna interna reaproveitando
  `verificarColuna`; apoio do palete no trilho e folga; alturas; pé-direito), quantitativos, vistas 2D
  (frontal, lateral, planta) e relatório (`src/relatorioDriveIn.ts`); 3D (`reconstruirDriveIn` em cena3d);
  etapas próprias (`src/etapasDriveIn.ts`); ao trocar para drive-in, rua e níveis se ajustam ao palete do
  projeto se o padrão não servir (`ajustarDriveInAoPalete`). Documentos que ainda são só do porta-paletes
  avisam. Ainda não: proposta, manuais, DXF, simulação e galpão para o drive-in.
- v0.19.0: dinâmico e push back (`src/fluxo.ts`, `src/etapasFluxo.ts`; `cfg.dinamico` / `cfg.pushBack` do tipo
  `ConfigFluxo`): módulos × canais × paletes por canal, inclinação (queda calculada), quadros enfileirados,
  longarina em cada linha de quadros; verificação simplificada (longarina interna com a carga do nível
  repartida pelas linhas de quadros; coluna interna; inclinação usual 3–5% / 2–4%; níveis que cabem; primeiro
  nível acima do piso na saída; push back até 5 paletes); quantitativos (dinâmico: pistas de roletes, freios,
  separador, guia; push back: trilhos, carrinhos, batente); vistas 2D com as pistas inclinadas; 3D com pistas e
  paletes inclinados; relatório (`montarRelatorioFluxo`); ajuste automático dos níveis ao palete do projeto.
  Próximo: autoportante e mezanino; documentos (proposta, manuais, DXF) para os produtos novos.
- v0.20.0: autoportante (`produto: 'autoportante'`, `cfg.autoportante`): é o porta-paletes (tudo dele vale —
  tipos, acessórios, documentos) com a etapa "Cobertura e fechamento" (`src/etapaAutoportante.ts`) no lugar
  da etapa Galpão; `baseadoEmPortaPaletes(cfg)` decide os caminhos do porta-paletes. `coberturaGeo` (calculo.ts):
  duas águas / uma água, beiral, cumeeira, áreas, terças, carga do telhado por coluna; a verificação soma a
  carga do telhado na coluna e avisa o vento (NBR 6123 no executivo); quantitativos com telha, terças,
  contraventamento da cobertura e fechamentos (preços `telhaM2` e `terca`); 3D com cobertura e fechamento
  translúcidos e terças; o galpão (cenário) fica desligado.
- v0.21.0: mezanino (`src/mezanino.ts`, `src/etapasMezanino.ts`, `cfg.mezanino`): grade de pilares pelos vãos
  máximos, vigas principais (em Z, sobre os pilares) e secundárias (em X, espaçadas), piso (chapa xadrez,
  grade, OSB, madeira; vão máximo de cada um), escadas, guarda-corpo com rodapé e portões de palete;
  verificação simplificada (secundária e principal por tensão e flecha L/300, pilar por flambagem; altura livre;
  escada e guarda-corpo obrigatórios); catálogo de perfis de EXEMPLO (tubos, Ue, W) com propriedades
  calculadas; quantitativos; vistas 2D, 3D e relatório. Os 6 produtos da tela de início estão disponíveis.
  Próximo: documentos (proposta, manuais, DXF) para drive-in, dinâmico, push back e mezanino; catálogos reais
  dos produtos novos (trilhos, roletes, carrinhos, perfis do mezanino).
- v0.22.0: documentos dos produtos novos (drive-in, dinâmico, push back, mezanino). `src/produtos.ts`
  (`resumoProduto`: nome, escopo, itens, verificação, desenhos, montagem, inspeção e uso de cada produto).
  Proposta (PDF e Word) com o escopo do produto, investimento com todos os itens (`orcamentoDe(..., comSemPreco)`)
  e a planta do produto. DXF a partir dos desenhos 2D (`src/dxfDeSvg.ts`: rect/line/circle/text com os
  <g transform>, camadas por classe) — planta, frontal e lateral lado a lado. Manual técnico (PDF e Word):
  capa, detalhamento (o relatório do produto), lista de peças, montagem própria, inspeção final com
  assinaturas, uso e manutenção. Checklist (.docx), planilha de dimensionamento, endereços, etiquetas e peças
  por tipo continuam só do porta-paletes/autoportante.

## Scan de 21/11/2026 (pedido do usuário: usabilidade + "passar um scan")
- Corrigido: trocar de produto estando numa etapa além do fim do produto novo (ex.: etapa 9 do porta-paletes →
  drive-in com 4) dava erro e deixava o painel com as etapas antigas (`etapaAtual()` limita o índice).
- Documentos só do porta-paletes (checklist, planilha, endereços, peças por tipo, etiquetas) somem do menu nos
  outros produtos. Rápido/Completo escondido no autoportante; os fluxos da tela de início levam ao porta-paletes.
- Revisões e "comparar projetos" usam os números de cada produto (`numerosProduto`, `diferencasProduto`).
- "Zerar estrutura" zera a estrutura do produto aberto.
- Conferido no scan: 6 produtos × todas as etapas × todas as vistas × todos os documentos, sem erros de script;
  no tamanho de celular, nenhuma etapa transborda a largura.
- v0.23.0 (usabilidade): avisos que oferecem "Desfazer (Ctrl+Z)" ganham o botão "↶ Desfazer" (bom no celular);
  Ctrl+S (e Projeto → "Salvar projeto") guarda em Projetos salvos, com a marca "○ salvar / ● salvo" ao lado do
  nome; Projeto → "Atalhos de teclado"; o tour dos outros produtos é curto e da tela deles (a demonstração
  continua do porta-paletes).
- v0.24.0: orçamento (preços unitários + total) no resumo do drive-in, dinâmico, push back e mezanino
  (`secaoOrcamento(ctx, itensDe)` mostra só os preços que o produto usa); preços novos para braço, guia de piso,
  pista de roletes, freio, separador, guia de entrada, trilho e carrinho do push back, batente, piso do mezanino,
  escada e portão; Documentos → "Lista de peças (.csv)" para todos os produtos (`listaPecasCsv`).
- v0.24.1: projetos salvos com miniatura do 3D (gravada no Ctrl+S / "Salvar projeto", `cena.miniatura()`; as
  gravações automáticas mantêm a última) e, na tela de início, o produto e as posições de cada um.
- v0.25.0: "Encaixar no espaço disponível" na 1ª etapa do drive-in, dinâmico e push back (largura × profundidade
  livres → ruas/módulos e paletes em profundidade; `encaixarDriveIn`, `encaixarFluxo`, `secaoEncaixe` no painel).
- v0.25.1: avisos do resumo (todos os produtos) com "ir para a etapa →" (`etapaDoAviso`, `listaAvisos`,
  `ctx.irParaEtapaId`); texto do aviso do trilho sem "Trilho" repetido.
- v0.26.0: "Comparar soluções para um espaço" (menu Projeto e tela de início): comprimento × largura ×
  pé-direito → posições, acesso direto e regra de saída de porta-paletes, drive-in, dinâmico e push back
  (`src/solucoes.ts`, `src/solucoesTela.ts`). Cada solução é montada já aprovada (longarina e coluna mais
  leves que passam; sem coluna que passe, tira níveis de cima). "Usar" abre a solução como projeto (Ctrl+Z volta).
- v0.26.1: "Imprimir comparação (PDF)" na janela de comparar soluções: espaço, palete, tabela e a planta de cada
  solução (`imprimirComparacao`).
- v0.27.0: Modelo BIM (.ifc, IFC 4) em Documentos: cada peça do porta-paletes/autoportante (sapata, coluna em
  perfil C, travessa, diagonal, longarina caixão, distanciador, travamentos, pisos, telas, protetores, guard
  rails, limitadores) como elemento IFC com material e Pset_Configurador (perfil, espessura, aço, comprimento,
  massa, etapa de montagem); marca B1-Q05 / B1-M05. Lista de peças em `src/bim.ts` (bate com os quantitativos;
  teste confere a geometria do IFC contra a do 3D). Sem conferir ainda num Revit/visualizador de verdade.
  Drive-in, fluxo e mezanino: ainda sem BIM.
- v0.28.0: Montagem em 3D (botão "🏗 Montagem" na barra do 3D, porta-paletes/autoportante): a estrutura se monta
  sozinha em 8 etapas (sapatas, quadros, longarinas do 1º nível vão a vão, demais níveis de baixo para cima,
  distanciadores, travamentos, pisos/telas, proteções), com as peças do BIM caindo no lugar grupo a grupo;
  barra com etapa, texto, ⏮ ⏯ ⏭ e sair. Etapas sem peças no projeto são puladas. Conferido no navegador
  (projeto grande ~12 mil peças, ~75 quadros/s). Próximos: BIM e montagem 3D de drive-in, fluxo e mezanino;
  montagem 3D dentro do manual técnico (imagens por etapa).
- v0.29.0: BIM (.ifc) e montagem em 3D em todos os produtos (`src/bimProdutos.ts`): drive-in/drive-through
  (6 etapas: sapatas, colunas e quadros, braços, trilhos, vigas de topo/contraventamento, guias/protetores),
  dinâmico e push back (5: sapatas, quadros, longarinas, pistas, protetores), mezanino (7: placas, pilares,
  vigas principais, secundárias, piso em painéis, escadas, guarda-corpo/portões) e a cobertura do autoportante
  (etapa extra: terças, telhas e fechamentos). IFC com seções reais (C, tubo, I; Ue do mezanino como C), laje
  (IfcSlab) e cobertura (IfcCovering). Testes: quantidades e peso batem com os quantitativos de cada produto e
  a geometria do IFC bate com a do 3D. Não modelados no BIM: chumbadores, freios/separadores/carrinhos/batentes.
- v0.30.0: imagens da montagem em 3D nos manuais (manual de montagem, manual técnico em PDF e em Word):
  uma por etapa, a estrutura como fica ao fim da etapa com as peças da etapa em laranja, tema claro, sem o
  galpão, enquadrando o canto da frente (até 12 × 12 m; sapatas de perto). `Cena3D.capturarMontagem`,
  `figurasMontagem`. Conferido no navegador (porta-paletes grande e mezanino; Word com as 8 fotos).
- v0.30.1: "Peças por etapa" nos manuais (o que separar antes de cada etapa: peça, especificação, comprimento,
  quantidade e peso; `pecasPorEtapa`); a barra da montagem mostra quantas peças entram na etapa; no celular a
  gaveta desce ao começar a montagem e a barra fica só com o título da etapa.
- v0.31.0: BIM com conjuntos montados (IfcElementAssembly): cada quadro do porta-paletes (colunas, travessas e
  diagonais), cada linha de colunas do drive-in/fluxo e cada escada do mezanino; as peças ficam agregadas ao
  conjunto (IfcRelAggregates) e o conjunto no pavimento. Montagem 3D pelo teclado (espaço, ← →, Esc), na
  janela de atalhos e no tour.
- v0.32.0: o 3D do drive-in, do dinâmico/push back e do mezanino é desenhado a partir das peças do BIM
  (`desenharPecas`): 3D, IFC, montagem e quantitativos usam a mesma lista (aparecem também protetores, guias de
  piso e as vigas de topo por rua). Piso, degraus e pistas com material neutro (a cor do tipo de piso aparece).
- v0.32.1: menu Documentos em grupos (Comercial, Manuais, Desenhos e modelos, Listas e planilhas).
- v0.33.0: botão "📋 Peças" na barra da montagem 3D: lista do que separar para a etapa atual (peça, perfil,
  comprimento, quantidade), atualizada a cada etapa.
- v0.33.1: Documentos → "Peças por etapa da montagem (.csv)", com coluna "Separado" para marcar no canteiro.
- v0.33.2: cobertura do autoportante no 3D desenhada das peças do BIM; correção: ao voltar para o porta-paletes
  a aba "Módulos" não reaparecia até clicar noutra aba. Varredura (6 produtos × vistas, montagem e BIM) sem erros.
- v0.34.0: prazo de montagem de referência (`MINUTOS_POR_PECA`, `prazoMontagem`; equipe de 4, 8 h/dia): horas ×
  pessoa por etapa nos manuais ("Peças por etapa" + prazo total), na lista de peças da barra da montagem, no CSV
  e, na proposta, "Prazo de montagem" nas condições quando a montagem não é do cliente. Valores médios de
  referência (ajustáveis no código); conferir com a produtividade real da equipe.
- v0.34.1: "Montadores na equipe" na janela da proposta (`proposta.equipeMontagem`, padrão 4): o prazo de montagem
  de referência (proposta, manuais, CSV) usa a equipe informada.
- v0.35.0: cronograma de referência da montagem nos manuais (`cronogramaMontagem`): barras por etapa em dias
  úteis, com a equipe da proposta.
- v0.35.1: "Montagem de referência: ≈ N dias úteis…" na seção Orçamento do resumo (todos os produtos).
- v0.36.0: "Comparar soluções" com aço estrutural (t e kg por posição) e prazo de montagem de referência de cada
  solução, na janela e na folha impressa. Aço do dinâmico/push back sem os roletes/trilhos das pistas.
- v0.36.1: "Produtividade da equipe" (%) na janela da proposta (`proposta.produtividadeMontagem`, 25–400%,
  padrão 100): divide as horas de referência (proposta, manuais, CSV, resumo, comparação).
- v0.37.0: "⏺ Vídeo" na barra da montagem 3D: grava a montagem inteira (do começo ao fim) num vídeo 1280×720
  (.webm; .mp4 onde só houver ele) com a faixa da etapa e do projeto, pelo MediaRecorder do navegador; a vista
  3D desenha no formato do vídeo enquanto grava. Sair da montagem ou "Parar vídeo" baixa o que já foi gravado.
  Conferido no Chrome (arquivo toca, 1280×720). Safari/celular: pode não gravar (aviso).
- v0.37.1: no vídeo da montagem a câmera gira devagar em volta da estrutura (`girarDevagar`).
- v0.38.0: câmera guiada na montagem 3D: em cada etapa, a câmera vai de perto no primeiro conjunto (um quadro,
  as longarinas de um vão, uma linha de pilares…), montado peça por peça na ordem (sapata, colunas, travessas,
  diagonais de baixo para cima…) e pintado em destaque; depois abre para a estrutura enquanto os outros
  conjuntos se repetem. Mexer na vista desliga; botão "🎥 Câmera" liga de novo. O vídeo usa a câmera guiada.
- v0.39.0: banco de peças (`src/bancoPecas.ts`): para cada peça de cada produto, o que é, outros nomes, para que
  serve, onde vai, como se monta e o que conferir (inclui chumbador, trava da longarina, freios/separador,
  carrinho do push back e placa de capacidade, que não aparecem no 3D). "Projeto → Catálogo de peças…": cartões
  por produto com imagem 3D (a peça de exemplo em destaque rosa na estrutura do projeto, enquadrada pelo
  tamanho dela) e quanto o projeto usa. Documentos → "Manual didático das peças" (PDF e Word) e "Catálogo completo
  de peças, todos os produtos": o que é o produto, as peças com imagens, como se juntam (etapas da montagem em
  3D), glossário dos outros nomes e segurança básica. Destaque das imagens passou de laranja para rosa (a
  longarina já é laranja). Textos genéricos de referência — conferir com a engenharia antes de usar no treinamento.
- v0.39.1: imagens do catálogo: peças altas (colunas, diagonais do drive-in/fluxo) enquadradas pelo trecho de
  baixo, caixa exata das peças giradas, e peça destacada fina desenhada com espessura mínima de 60 mm.
- v0.39.2: catálogo de peças com aba "Todas as peças" (onde cada peça é usada, com link para o produto), busca
  sem acento que vê os outros nomes (ex.: "montante" acha a coluna) e linha "Usada em" em cada cartão (também
  no manual). Imagens guardadas por produto enquanto a janela está aberta.
- v0.39.3: planilha do banco de peças (CSV, na aba "Todas as peças" do catálogo): cada peça com os outros
  nomes, onde é usada, os textos e quantas unidades o projeto aberto teria em cada produto.
- v0.39.4: menu do módulo com "Espalhar para outros módulos" (cartões: esta posição em todos os blocos, bloco
  inteiro, mesmo tipo, escolher os blocos com chips), dizendo quantos módulos cada um muda; dá para aplicar o
  tipo direto ou selecionar para editar junto (troca os links "Editar junto" e o "Repetir nos outros blocos").
  Túnel com opções: abrir até abaixo de um nível, o que fica e o que sai, passagem livre real, aviso sem
  longarinas e "proteção recomendada" (protetor + bandeja no primeiro nível por cima); também na seleção de vários.
- v0.40.0: Banco de produtos (Projeto → "Banco de produtos (livro das peças)…"): livro com 42 páginas, vale
  para qualquer produto. Sumário por capítulo, passa página com setas (tela e teclado) e animação. Colunas e
  longarinas com uma página por perfil: desenhos cotados (seção, vistas frontal, lateral/conector, superior,
  coluna na sapata), escolha da chapa, peso e capacidade passo a passo (as mesmas contas do pré-cálculo, agora
  em resistenciaColuna) e tabela de todas as espessuras. Demais peças com seção e vistas da peça de exemplo,
  medidas, peso e ficha didática; capítulo "Aço e cálculo". Imprime o livro inteiro (PDF).
- v0.40.1: vistas frontal e lateral com "Tipos lado a lado" no Mostrar: todos os tipos, ou todos de uma letra
  (todos os A, todos os B…), além de um tipo sozinho. Clicar num tipo abre o menu do tipo: ver só ele,
  selecionar todos os módulos dele (menu de vários) ou trocar todos para outro tipo. O menu do módulo (e o de
  vários) ganhou "Virar outro tipo": o B01 vira A03 copiando de um A03 o tipo, vão, altura, acessórios e pisos
  (src/trocaTipo.ts); avisa se o bloco tem outros níveis e o resultado fica só parecido.
- v0.40.2: busca no sumário do banco de produtos (sem acento, vê os outros nomes; Enter vai à primeira) e, no
  catálogo de peças, cada cartão com "📚 Desenhos, peso e capacidade no banco de produtos", que abre o livro
  direto na página da peça.
- v0.40.3: banco de produtos marca (●) no sumário os perfis de coluna e longarina que o projeto aberto usa; a
  página deles diz "Em uso" com as chapas e já abre na chapa do projeto.
- v0.41.0: Central de aprendizado (botão "🎓 Aprender" no topo e Projeto → Central de aprendizado): trilha para
  quem está chegando (progresso salvo no navegador), os 6 produtos com imagem 3D, peças e detalhes técnicos
  (banco de produtos, catálogo, catálogo completo, planilha, atalhos para cada capítulo do banco), montagem e
  manuais do projeto aberto, glossário com busca pelos outros nomes (abre a página no banco) e segurança.
  Todas as opções seguem nos menus. Banco de produtos com imagem 3D em cada página (a peça em destaque na
  estrutura), também no livro impresso.
- v0.41.1: tipo de módulo no 3D. Clicar num tipo (aba Módulos ou tipos lado a lado) abre o menu do tipo com
  "No 3D": ✨ Destacar (caixa translúcida e contorno nos módulos dele), 👁 Só eles (esconde o resto da
  estrutura, as cargas e os acessórios dos outros), 🎯 Levar até eles (câmera enquadra todos) e "um por um"
  (◀ 2/9 ▶, a câmera vai de módulo em módulo). Aviso no 3D com o tipo em foco para alternar ou desligar.
- v0.41.2: modo vidro com as listas dos menus Documentos e Projeto foscas (quase opacas: dentro do topo o
  desfoque não pega o fundo da página) e o menu do módulo um pouco mais opaco; a lista abre alinhada à esquerda
  quando o topo quebra em duas linhas (antes saía da tela). "Só eles" de um tipo no 3D mostra só as placas das
  ruas junto dos módulos que aparecem, em cima deles.
- v0.42.0: tela de início mais gráfica: faixa de abertura com o projeto aberto, passos numerados, produtos em
  cartões com desenho de cada estrutura, fluxos com ícone e cor próprios, e o bloco "🎓 Aprender sobre os
  produtos" (Central de aprendizado e atalhos para banco de produtos, catálogo de peças e manual didático).
- v0.42.1: tela de início mais sóbria: produtos com o 3D de verdade de cada um (gerado pelo motor a partir do
  projeto padrão, sem placas, guardado na sessão; capturarVitrine em cena3d.ts) e ícones de traço próprios
  (src/icones.ts) no lugar dos emojis, também no botão Aprender e na central de aprendizado.
- v0.42.2: catálogo de peças com três vistas por peça (abas Peça · Na montagem · No produto): a peça sozinha
  de perto; a sequência da montagem, num pedaço da estrutura (~6 m, a parte de baixo) com só as peças até ela,
  somando na ordem do catálogo; e o produto inteiro com um anel marcando onde ela fica. Manual didático e banco
  de produtos usam a imagem em sequência. "Usada em" virou chips e o link do banco virou botão com ícone; as
  imagens da tela de início ficaram mais afastadas.
- v0.42.3: banco de produtos com as mesmas três vistas 3D do catálogo (Peça · Na montagem · No produto), abrindo
  na sequência da montagem; no livro impresso sai a vista da sequência.
- v0.43.0: modo rápido com a opção "Eu monto os blocos" (passo 3): a pessoa define os blocos (simples/duplo,
  módulos, + e −) e a montagem mantém esses blocos, sem refazer o arranjo pelo galpão do passo 1 (antes, ao
  avançar, a última etapa sempre refazia pelo galpão). "Zerar estrutura" passa o rápido para essa opção. O
  calculador de módulos abre pelo modo rápido (e, ao aplicar, passa a usar os blocos calculados) e mostra as
  medidas em metros (área, recuo, corredor, sobras, cotas e escala da planta).
- v0.43.1: o histórico do desfazer/refazer fica também na sessão da aba (até 40 passos): recarregar a página
  (F5) não perde mais o Ctrl+Z. Some ao fechar a aba.
- v0.43.2: modo rápido com blocos à mão avisa (no passo 3 e no resumo final) quando os blocos não cabem no
  galpão do passo 1 com corredores, docas e picking, dizendo para quanto a planta ampliou o galpão.
- v0.43.3: modo rápido com o palete "Outro" (frente e fundo) em metros, como o resto do modo rápido.
- v0.43.4: modo rápido, "Eu monto os blocos": planta atualizada na hora logo abaixo dos blocos (com ou sem o
  galpão) e cada bloco em linhas (nome e −, simples/duplo, módulos), legível no painel estreito.
- v0.43.5: resumo do modo rápido ("Seu armazém") com ícones de traço no lugar dos emojis e a ação "Ver a
  montagem" (montagem em 3D, peça por peça).
- v0.43.6: sem emojis no banco de produtos (título com o ícone do livro, "Imprimir"), no menu do tipo de módulo
  e no aviso do tipo em foco no 3D.
- v0.43.7: "Eu monto os blocos" com o corredor entre os blocos editável (em metros).
- v0.43.8: telas novas no celular: início com o nome do produto e "projeto aberto" empilhados e o "Não sabe
  qual?" numa linha própria; central de aprendizado e banco de produtos sem o subtítulo apertando o título,
  seções da central em chips que rolam de lado e cartões em uma coluna.
- v0.43.9: aba Módulos com botões "No 3D" em cada tipo (Destacar, Só eles, Levar até eles): vão direto para a
  vista 3D com o tipo em foco, sem passar pelo menu do tipo; o botão ligado fica marcado ao voltar à aba.
- v0.44.0: vistas frontal e lateral mostrando tipos (um, todos de uma letra ou todos) com os botões "No 3D" no
  cabeçalho: Destacar, Só eles e Levar até eles valem para todos os tipos mostrados de uma vez.
- v0.44.1: central de aprendizado com "Teste o que aprendeu": perguntas de múltipla escolha geradas do banco
  de peças (pelo outro nome ou pela descrição, sem entregar o nome; src/quiz.ts), resposta explicada com link
  para o banco de produtos e placar salvo no navegador; novo passo na trilha.
- v0.44.2: teste da central com perguntas de imagem (uma em cada três, quando há 3D): a peça em destaque na
  estrutura de verdade, no produto do projeto quando ela é dele; imagens guardadas enquanto a central está aberta.
- v0.44.3: teste da central com "Peças para revisar" (as que errou, em chips que abrem o banco de produtos;
  saem quando acerta) e o passo "Teste o que aprendeu" da trilha marcado sozinho com 80% em 10 perguntas.
- v0.44.4: imagens 3D dos produtos da tela de início guardadas no navegador (por versão, ~270 KB): da segunda
  vez em diante a tela abre com as imagens na hora, sem refazer o 3D.
- v0.44.5: tour guiado (o completo e o de cada produto) com um passo apontando o botão Aprender.
- v0.44.6: atalhos de teclado com os do banco de produtos (setas, PgUp/PgDn, Home/End e Enter na busca).
- v0.44.7: catálogo de peças, aba "Todas as peças", com as três vistas 3D de cada peça (no produto do projeto
  quando ela é dele, senão no primeiro que a usa); abas das vistas com nomes curtos (Peça · Montagem · Produto)
  para caber sob a imagem.
- v0.44.8: imagens do catálogo, do banco de produtos, do manual didático e do teste feitas numa cópia do projeto
  com os acessórios opcionais ligados (limitador de fundo, piso no 1º módulo, tela no 2º; paraImagens): piso
  do nível, tela de fundo e limitador agora têm imagem. As quantidades seguem as do projeto.
- v0.44.9: abertura no celular com internet lenta: fundo escuro e "Carregando o configurador…" desde o primeiro
  byte (antes ficava branco até a página chegar inteira); a animação de abertura só sai depois que o configurador
  está montado (não sobra tela vazia); catalogo.json espera no máximo 2,5 s; o service worker abre a cópia
  guardada se a rede não responder em 3,5 s e atualiza por trás para a próxima vez.
