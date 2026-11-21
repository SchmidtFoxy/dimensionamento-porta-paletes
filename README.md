# Dimensionamento de Porta-Paletes

Configurador 3D de estruturas de armazenagem — porta-paletes seletivo, drive-in/drive-through,
dinâmico, push back, autoportante e mezanino — com assistente por etapas (câmera guiada), vistas
frontal, lateral e planta baixa, pré-dimensionamento, quantitativos, comparação de soluções para um
espaço, modelo BIM (IFC 4), montagem em 3D etapa por etapa, manuais (montagem e técnico, PDF e
Word), proposta comercial e os documentos de projeto (checklist, ficha Excel, DXF, listas em CSV).
Para treinamento, tem a Central de aprendizado (produtos, banco de produtos, catálogo de peças,
manuais didáticos, glossário e segurança).

## Aprender e consultar

- **Central de aprendizado** (botão **Aprender** no topo, ou na tela de início) — trilha para quem está
  chegando, os seis produtos com imagem 3D, atalhos para o banco de produtos, o catálogo e os manuais,
  glossário dos outros nomes das peças (montante, garra, parabolt…) e regras de segurança.
- **Banco de produtos** (Projeto → Banco de produtos) — livro com uma página por perfil de coluna e de
  longarina e uma por peça: desenhos cotados (seção e vistas), três vistas 3D (a peça sozinha, na sequência
  da montagem e no produto inteiro), peso e capacidade calculados passo a passo, tabela de todas as chapas
  e a ficha didática. Busca, sumário, perfis do projeto marcados e impressão do livro inteiro.
- **Catálogo de peças** (Projeto → Catálogo de peças) — as peças de cada produto com as mesmas três vistas
  3D, onde vão, quanto o projeto aberto usa, busca pelos outros nomes e planilha CSV do banco de peças.
- **Tipos de módulo** (aba Módulos e Mostrar → Tipos lado a lado) — cada tipo (A01, B01…) desenhado,
  com Destacar, Só eles e Levar até eles na vista 3D, selecionar todos e trocar um módulo de tipo.

O modo rápido aceita **Eu monto os blocos** (passo 3): a estrutura fica com os blocos definidos à mão
(simples ou duplo, módulos, corredor), sem ser refeita pelo galpão do passo 1. O calculador de módulos
(medidas em metros, planta em imagem ou DXF, obstáculos) abre tanto no modo rápido quanto no completo.

## Usar

- **Local:** abra `dist/index.html` com duplo clique. É um arquivo único (JS e CSS embutidos),
  sem servidor e sem internet; basta copiar o arquivo para outra máquina.
- **Servidor:** publique o conteúdo de `dist/` como site estático (veja "Publicar em uma VPS").

## Desenvolver

Precisa do **Node 24 ou mais novo**. A única dependência é o TypeScript (Microsoft), que checa os tipos.

```bash
npm install        # instala só o typescript
npm run dev        # servidor local em http://localhost:5173; recarrega sozinho a cada alteração
npm test           # testes da lógica (node:test, nativo do Node)
npm run build      # checa tipos, roda os testes e gera dist/ (index.html + arquivos de public/)
npm run preview    # serve a pasta dist/ em http://localhost:4173, para conferir o build
npm run build:lib  # gera dist-lib/rack-configurator.iife.js, .es.js e .css (para embutir em outra aplicação)
```

## Dependências

Por regra do projeto, **não há bibliotecas nem frameworks de terceiros não homologados**, nem no site
nem nas ferramentas. O site publicado é 100% código deste projeto e usa só recursos nativos do
navegador (WebGL2, canvas, TextEncoder). Para desenvolver, bastam o Node e o TypeScript.

| Necessidade | Solução própria | No lugar de |
| --- | --- | --- |
| Vista 3D | `src/motor/` (WebGL2: instâncias, sombras, câmera orbital) | three.js |
| ZIP do .docx/.xlsx e link compactado | `src/compactacao.ts` (DEFLATE e ZIP) | fflate |
| Arquivo único para publicar | `ferramentas/empacotar.mjs` | Vite |
| Servidor local com recarga | `ferramentas/servidor.mjs` | Vite |
| Testes | `node:test` + `testes/teste.ts` (expect) | Vitest |

Para manter a regra, não acrescente pacotes ao `package.json`. O empacotador recusa `import` de
pacote externo e para o build com erro. Regras do código-fonte para o empacotador: imports relativos
com extensão (`./calculo.ts`), só exportações nomeadas, sem import dinâmico e sem dependência circular.

## Estrutura

| Arquivo | Papel |
| --- | --- |
| `src/modelo.ts` | Contrato de dados `RackConfig` (JSON, mm e kg), valores padrão e saneamento |
| `src/catalogo.ts` | Perfis de coluna/longarina, aços, sapatas e travessas; troca por `catalogo.json` |
| `src/calculo.ts` | Geometria, pré-dimensionamento e quantitativos (funções puras, sem DOM) |
| `src/calculador.ts` | Calculador de módulos a partir da área do cliente ou de uma planta em imagem |
| `src/documentos.ts` | Geração do checklist (.docx) e da ficha de dimensionamento (.xlsx) |
| `src/relatorio.ts` | Relatório para impressão / PDF |
| `src/link.ts` | Link compartilhável (projeto compactado no endereço) |
| `src/cena3d.ts` | Cena 3D do porta-paletes, enquadramentos de câmera por etapa e clique nos módulos |
| `src/motor/` | Motor 3D próprio (WebGL2): matemática, geometrias, renderizador com sombras, câmera orbital e modo andar |
| `src/cenario.ts` | Galpão em volta da estrutura: zonas, docas, pilares, picking, faixas do piso (sem DOM) |
| `src/cargas.ts` | Peças do palete e dos tipos de carga mostrados no 3D, posições de palete (sem DOM) |
| `src/simulacao.ts` | Simulação da operação: caminhões, empilhadeiras e pessoas (sem DOM) |
| `src/modelos3d.ts` | Modelos 3D de empilhadeiras, caminhão, pessoa e carrinho (sem DOM) |
| `src/cuboVista.ts` | Cubo de vistas do canto da vista 3D (Frente, Topo...) |
| `src/montagem.ts` | Montagem automática do modo rápido e encaixe da estrutura no galpão (sem DOM) |
| `src/plantaGalpao.ts` | Planta do galpão em SVG (paredes, docas, áreas, fileiras) para o modo rápido e a proposta |
| `src/enderecos.ts` | Endereçamento WMS Rua-Prédio-Nível-Apartamento e a lista em CSV (sem DOM) |
| `src/proposta.ts`, `src/docxProposta.ts`, `src/propostaTela.ts` | Proposta comercial (conteúdo, Word e tela/PDF) |
| `src/projetos.ts` | Projetos salvos no navegador e comparação lado a lado |
| `src/etapasRapidas.ts`, `src/gaveta.ts`, `src/tour.ts` | Modo rápido, gaveta do celular e tour guiado |
| `src/compactacao.ts` | DEFLATE e ZIP próprios (documentos Word/Excel e link do projeto) |
| `src/vistas2d.ts` | Vistas frontal, lateral e planta em SVG, com cotas e módulos clicáveis |
| `src/painel.ts`, `src/menuModulo.ts` | Etapas do assistente, formulários e menu de tipo do módulo |
| `src/driveIn.ts`, `src/fluxo.ts`, `src/mezanino.ts` | Drive-in, dinâmico/push back e mezanino: geometria, verificação, quantitativos e vistas (sem DOM) |
| `src/etapasDriveIn.ts`, `src/etapasFluxo.ts`, `src/etapasMezanino.ts`, `src/etapaAutoportante.ts` | Etapas do assistente de cada produto |
| `src/produtos.ts`, `src/relatorioDriveIn.ts` | Resumo comum dos produtos (para proposta, DXF, manual) e relatórios deles |
| `src/bim.ts`, `src/bimProdutos.ts` | Peças uma a uma (posição, perfil, peso, etapa de montagem) — a mesma lista alimenta o 3D, o BIM, a montagem 3D, as peças por etapa e o prazo de montagem |
| `src/ifc.ts` | Modelo BIM em IFC 4 (STEP), com seções reais, materiais, propriedades e conjuntos montados |
| `src/solucoes.ts`, `src/solucoesTela.ts` | Comparar soluções para um espaço (posições, acesso, aço, prazo) |
| `src/manualMontagem.ts`, `src/manualTecnico.ts`, `src/manualTecnicoWord.ts` | Manuais (imprimir/PDF e Word), com imagens 3D por etapa, peças por etapa e cronograma |
| `src/tiposModulo.ts`, `src/revisoes.ts`, `src/inicio.ts`, `src/dxfDeSvg.ts` | Tipos de módulo (A01…), revisões do projeto, tela de início e DXF dos desenhos |
| `src/trocaTipo.ts` | Trocar o tipo de módulos (o B01 vira A03), copiando tipo, vão, altura, acessórios e pisos (sem DOM) |
| `src/bancoPecas.ts`, `src/catalogoPecasTela.ts`, `src/manualPecas.ts` | Fichas didáticas das peças, catálogo de peças (três vistas 3D) e manual didático por produto |
| `src/bancoProdutos.ts`, `src/bancoProdutosTela.ts` | Banco de produtos: páginas, contas de peso e capacidade passo a passo (sem DOM) e o livro com desenhos SVG |
| `src/centralTela.ts`, `src/icones.ts` | Central de aprendizado e os ícones de traço (SVG próprios) |
| `src/app.ts` | `mount()` — ponto de entrada, independente de framework |
| `testes/` | Testes automatizados (node:test) |
| `ferramentas/` | Empacotador, servidor local e geradores do modelo Word do checklist e dos ícones |
| `implantacao/` | Exemplo de configuração do nginx |

## Catálogo de perfis

O catálogo embutido é **de exemplo**: colunas A, B, C e D e longarinas caixão, com nomes e
dimensões de seção ilustrativos (só Sapata RD e CE#1,2 vieram da planilha de exemplos). Projetos
salvos com os perfis antigos (C80/C100/C120, H5) são convertidos para o equivalente atual.

Para usar o catálogo real **sem recompilar**, publique um `catalogo.json` na mesma pasta do
`index.html`. O formato está em `dist/catalogo.exemplo.json` (copie, renomeie e edite). Cada lista
(`acos`, `colunas`, `longarinas`, `sapatas`, `travessas`) é opcional; itens malformados são
ignorados. O resumo e o relatório mostram qual catálogo está em uso.

- Só é lido quando a página é servida por HTTP(S). Aberto direto do disco, vale o embutido.
- Projetos salvos que usem um perfil removido do catálogo passam a usar o primeiro perfil da lista.
- Em outra aplicação (build de biblioteca), chame `RackConfigurator.definirCatalogo(json)` antes do `mount`.

## Documentos gerados

- **Checklist (.docx)** — preenche o modelo Word original (logo, cabeçalho e rodapé preservados).
  O modelo embutido é gerado por `node ferramentas/gerar-modelo-checklist.mjs "caminho\Check List.docx"`;
  se o layout do Word mudar, ajuste a tabela `TROCAS` desse script e rode de novo.
- **Dimensionamento (.xlsx)** — ficha no layout da planilha de exemplos. A coluna "Altura" de cada
  nível é a distância até o nível de baixo (ou até o piso, no nível 1). Se houver módulos túnel ou
  especiais, entra uma seção "Módulos especiais" no fim.
- **Relatório** — abre a impressão do navegador; escolha a impressora ou "Salvar como PDF".
- **Vistas em SVG** — botão "Baixar SVG" em cada vista 2D.
- **Endereços do armazém (.csv)** — Rua-Prédio-Nível-Apartamento de cada posição (separador ;, abre no Excel).
- **Imagem da vista 3D (.png)** — o ângulo da tela em alta resolução, com o nome do projeto e a data.
- **Proposta comercial** — PDF (impressão) e Word, com 3D, implantação no galpão, planta, valores e
  prazo de montagem de referência (equipe informada na janela da proposta).
- **Manual de montagem e manual técnico** — PDF (impressão) e Word; trazem uma imagem 3D por etapa
  da montagem, as peças de cada etapa, o prazo e o cronograma de referência.
- **Planta para CAD (.dxf)** — planta e vistas em linhas, camadas por tipo de elemento.
- **Modelo BIM (.ifc)** — IFC 4: cada peça como elemento (coluna, viga, contraventamento, placa,
  laje, guarda-corpo, cobertura) com seção, material e `Pset_Configurador` (perfil, espessura,
  comprimento, massa, etapa de montagem); quadros, linhas de colunas e escadas como `IfcElementAssembly`.
  Não modela chumbadores, parafusos nem os acessórios das pistas.
- **Lista de peças, peças por tipo de módulo e peças por etapa da montagem (.csv)**.
- **Comparar soluções (Projeto → Comparar soluções…)** — tabela e folha impressa.

O prazo de montagem é uma **referência para planejamento** (minutos × pessoa por peça em
`MINUTOS_POR_PECA`, `src/bimProdutos.ts`); ajuste os valores à produtividade real da equipe.

## Publicar em uma VPS

O configurador é uma página estática: não há backend, banco de dados nem login.

1. Rode `npm run build` e envie o conteúdo de `dist/` para o servidor, por exemplo:
   ```bash
   scp -r dist/* usuario@servidor:/var/www/porta-paletes/
   ```
2. Configure o servidor web. Há um exemplo para nginx em `implantacao/nginx.exemplo.conf`
   (compactação, revalidação do `index.html` e do `catalogo.json`, senha opcional).
3. Use HTTPS (`certbot --nginx`). Sem HTTPS a página funciona, mas "Copiar link do projeto" mostra
   o link em uma caixa para copiar à mão, porque o navegador bloqueia a área de transferência.
4. Em atualizações, substitua só o `index.html` — **não apague o `catalogo.json`** do servidor.

O que saber antes de publicar:

- **Sem login.** Quem tiver o endereço usa a ferramenta. Para restringir, ative a senha (`auth_basic`)
  do exemplo de nginx ou coloque atrás de VPN.
- **Os projetos ficam no navegador de cada pessoa** (localStorage), não no servidor. Para passar um
  projeto adiante: "Exportar JSON" ou "Copiar link do projeto".
- **O link carrega o projeto inteiro no endereço** (inclusive nome do cliente). Nada é gravado no
  servidor, mas quem receber o link vê o projeto.
- A página pede aos buscadores para não ser indexada (`noindex`).

## Integração com ASP.NET / ABP

O configurador não depende de framework; monta-se em qualquer `<div>` (Razor, MVC, Angular, Blazor via JS interop):

```html
<link rel="stylesheet" href="~/libs/rack/rack-configurator.css" />
<script src="~/libs/rack/rack-configurator.iife.js"></script>
<div id="rack" style="height: 80vh"></div>
<script>
  RackConfigurator.definirCatalogo(catalogoVindoDaApi);   // opcional
  const inst = RackConfigurator.mount(document.getElementById('rack'), {
    config: jsonVindoDaApi,                 // RackConfig carregado do AppService
    onChange: (cfg) => { /* enviar para a API */ },
  });
  // inst.getConfig() · inst.setConfig(json) · inst.desfazer() · inst.refazer() · inst.destruir()
</script>
```

`RackConfig` é JSON puro e mapeia direto em um DTO C#. O catálogo e as verificações estão isolados
para serem substituídos por dados e cálculos do servidor.

## Aviso

O pré-dimensionamento é simplificado (viga biapoiada, flambagem global da coluna; a coluna dos
módulos túnel não é verificada). Não substitui o cálculo conforme NBR 15524 / NBR 14762 nem a
validação de um engenheiro responsável.
