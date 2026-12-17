# Quadro com fórmulas

Um quadro branco de desenho à mão livre, no estilo do Excalidraw, com um recurso a mais: **fórmulas em LaTeX** como elemento do quadro.

## Como rodar

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # testes
npm run build    # versão de produção em dist/
```

Requer Node 20 ou mais novo.

## O que tem

- Ferramentas: selecionar, mover o quadro, retângulo, losango, elipse, seta, linha, **seta em ângulo** (no menu ⋮ da barra, tecla `C`; segue em ângulos retos e muda de direção, e dá para arrastar a bolinha do meio para mover a dobra), **seta curva** (menu ⋮, tecla `U`; arraste a bolinha do meio para curvar para um lado ou para o outro), lápis, texto, **fórmula** e borracha.
- Traço à mão (roughjs), com estilos reto, à mão e rabisco; cores de traço e de fundo; espessura; opacidade.
- Selecionar vários, mover, redimensionar, duplicar, copiar e colar, ordem das camadas, desfazer e refazer.
- Zoom e movimento do quadro (roda do mouse, Ctrl + roda, Espaço + arrastar), grade e tema escuro.
- Exportar PNG e SVG, salvar e abrir arquivo `.json`; o quadro também é lembrado no navegador.

## Atalhos

Cada ferramenta mostra a sua tecla no próprio botão (V, H, R, D, O, A, L, P, T, F, E), e as ações da seleção listam os seus atalhos. Tecle `?` para ver todos.

## Montar diagramas (formas, setas, texto, imagens e ícones)

Tudo isto está no painel **Propriedades** (aparece ao selecionar algo ou escolher uma ferramenta):

- **Tipo de traço**: sólido, tracejado ou pontilhado (formas e setas; a ponta da seta continua sólida).
- **Cantos**: retângulos retos ou arredondados.
- **Pontas** da seta: no fim, no início, nas duas pontas ou nenhuma. **Tipo de seta**: reta, em ângulo ou curva.
- **Texto dentro de formas e sobre setas**: duplo clique (ou `Enter` com a forma/seta selecionada). `Ctrl+Enter` ou `Esc` confirma. Em setas o texto fica no meio do traço, com um halo da cor do fundo para a linha não cortá-lo.
- **Fonte**: manuscrita ou normal (sem serifa), e **Tamanho**, para textos e para o texto das formas.
- **Imagem**: Menu › **Inserir imagem…**, ou arraste/cole uma imagem (PNG, JPG, WebP ou GIF; redimensionada para no máximo 1600 px e guardada dentro do quadro). SVG não é aceito, porque pode carregar scripts.
- **Moldura** (menu ⋮, tecla `M`): contêiner tracejado e arredondado com título (duplo clique na borda, ou `Enter`), sempre atrás do resto; ao arrastar a moldura pela borda, o que está inteiro dentro dela vai junto. **Cilindro** (tecla `B`): banco de dados, com texto e setas que grudam. **Numeração** (menu ⋮): bolinha numerada 1, 2, 3… para marcar passos.
- **Setas grudam em qualquer ponto do lado** da forma, não só no meio: solte a ponta onde quiser (perto do meio ela encaixa no centro) e arraste a ponta de uma seta já ligada para deslizá-la ao longo do lado.
- **Seta a partir da forma**: ao passar o mouse sobre qualquer elemento (forma, texto, fórmula, imagem, ícone; só a moldura não) ou ao selecioná-lo, aparecem quatro bolinhas fora dos lados; arrastar de uma delas desenha uma seta presa àquele lado.
- **Ícones**: botão **Ícones** da barra: 12 desenhos em contorno (banco de dados, nuvem, pessoa, servidor, computador, celular, engrenagem, cadeado, documento, chip, globo, e-mail) e logotipos de ferramentas (Docker, Jira, GitHub, Git, Redis, MongoDB, Nginx, InfluxDB, Node.js, Python, Google Cloud; caminhos do projeto Simple Icons, domínio público, e as marcas pertencem aos seus donos). Seguem a cor do traço e mudam de tamanho mantendo a proporção.
- **Cores**: além das cinco de cada linha, uma caixa seletora (“Outra cor”) para qualquer cor de traço e fundo, e **Cor do texto** separada para o texto de formas e setas (por exemplo, texto escuro numa forma de mesma cor do contorno). **Posição do texto** da seta: deslizador de 10% a 90% do comprimento.

Imagens grandes ocupam o armazenamento do navegador; se não couberem, o app avisa e o quadro deve ser guardado com **Salvar em arquivo**.

## Importar imagem (diagrama → formas editáveis)

> **Desligado em produção.** Enquanto o reconhecimento está sendo afinado, a importação só existe ao desenvolver (`npm run dev`) e nos testes. A versão de produção (`npm run build`) não mostra o menu, não aceita arrastar/colar imagem e nem inclui os arquivos do OCR. Para gerar um build com ela ligada: `VITE_IMAGE_IMPORT=on npm run build`.

Menu › **Importar imagem…**, ou **arraste a imagem para a tela**, ou **cole com `Ctrl+V`** (um print, por exemplo; sem imagem na área de transferência, `Ctrl+V` cola os elementos copiados como sempre). PNG, JPG, WebP, GIF ou BMP, até 20 MB. A imagem entra como **fundo de referência** (opacidade ajustável, pode ser escondida ou removida, uma por workspace, guardada no IndexedDB do navegador) e o app procura nela, **só no seu navegador, sem enviar nada**:

- **formas fechadas** (retângulo, elipse, losango) com cor de traço e de fundo;
- **painéis de cor sem contorno**, como as faixas e cartões de infográficos (regiões de cor uniforme grandes), e o texto que está sobre eles, mesmo claro sobre escuro;
- **linhas e setas**, com a ponta no lugar certo, cotovelos de ângulo reto e tracejados, já **coladas nas formas** que tocam;
- **texto**, lido por OCR (tesseract.js, português e inglês). Textos com símbolos de matemática oferecem "Fórmula" como alternativa.

O resultado são **sugestões**, não desenho pronto: aparecem fantasmas sobre o quadro e numa lista no painel, cada uma com a confiança e o motivo. Aponte para uma e a região de origem é marcada na imagem. Dá para corrigir o texto, trocar o tipo da forma, aceitar uma, aceitar todas acima de uma confiança mínima ou descartar. **Cada aceitação é um único passo de desfazer.** "Reconhecer de novo" repete a análise com outra sensibilidade.

O OCR (~5 MB de motor e dados) só é baixado ao importar a primeira imagem, de arquivos próprios em `public/ocr` (copiados por `scripts/copy-ocr.mjs`, como o MathJax). Sem ele o app ainda reconhece formas e setas e avisa.

**O que funciona bem:** diagramas de linhas escuras sobre fundo claro, como fluxogramas e esquemas de blocos. **O que não funciona bem:** ícones (formas pequenas sobre painéis, traços curtos soltos e tracejados irregulares **não são descartados**: entram como sugestões fracas, escondidas pelo filtro de confiança, e você os vê baixando o filtro), títulos grandes, degradês e fotos. Caixas com **cantos arredondados** mantêm o arredondamento (o editor desenha, salva e exporta retângulos arredondados). Para comparar com o original, o botão **Mover a extração para o lado** coloca o que foi extraído à direita da imagem (e enquadra os dois na tela); **Voltar a extração sobre a imagem** desfaz. Setas e linhas em **arco suave** viram setas curvas; curvas em S ou muito assimétricas ficam de fora. Nesses casos use a imagem como guia e desenhe por cima.

## Vários itens de uma vez

Com dois ou mais itens selecionados, o painel mostra **Alinhar** (esquerda, centro, direita, topo, meio e base, usando a caixa em volta do grupo) e **Distribuir** (mesmo espaço entre itens, com 3 ou mais, mantendo o primeiro e o último no lugar). Itens girados são alinhados pela área que ocupam de fato, e as setas coladas acompanham. O grupo também tem alças nas bordas para esticar tudo de uma vez; com texto, fórmula ou item girado no grupo, a proporção é mantida (e com `Shift` sempre).

## Teclado e leitores de tela

O quadro é uma área com nome ("Quadro de desenho") que recebe foco. Com o foco nele, `Tab` e `Shift+Tab` percorrem os elementos na ordem em que foram desenhados (passando do último ou do primeiro, o foco sai do quadro), as setas movem o elemento, `Enter` edita texto e fórmula, `Esc` limpa a seleção e, de novo, sai do quadro. Cada elemento selecionado é anunciado ("Seta de Retângulo para Texto “IV”, 3 de 5"). Os menus abrem com o foco no primeiro item e usam setas, `Home`, `End` e `Esc`; as abas (Quadro/Links e os grupos de fórmulas) seguem o padrão ARIA, com setas, `Home` e `End`.

## Toque e telas pequenas

Com dois dedos você faz zoom (pinça) e move o quadro; o segundo dedo cancela o que o primeiro tinha começado, sem entrar no desfazer. Um toque duplo edita texto e fórmulas. Em telas de toque, os botões têm pelo menos 44px, e as alças e os traços finos são mais fáceis de acertar com o dedo. Em telas pequenas, o botão de workspace fica na linha do menu, a barra de ferramentas vai para baixo dela e o painel de propriedades começa dobrado (botão "Propriedades"). Não há suporte a caneta com pressão.

## Barra de ferramentas

No estilo do Excalidraw: cadeado (`Q`, mantém a ferramenta ativa depois de desenhar), mão, seleção, formas, seta, linha, lápis, texto, fórmula, borracha e o menu ⋮ com a seta em ângulo. A letra pequena em cada botão é o atalho.

## Workspaces e links de estudo

O botão **Links (n)**, no canto inferior direito do quadro, abre um painel ao lado: cole um endereço e tecle `Enter` (o título é o nome do site), busque por título, site ou anotação, e remova sem sair do desenho. A aba **Links** continua para editar título e anotação, com a mesma busca.

Cada **workspace** é um quadro separado com a sua própria lista de links (por exemplo, um para os modos de operação do AES: ECB, CBC, CTR, GCM). O botão no canto superior direito troca, cria, renomeia e apaga workspaces. Em cada um há duas abas: **Quadro** (o desenho) e **Links** (endereços de estudo complementar, com título e anotação opcionais; só aceita http e https). Tudo é salvo no navegador, e quem tinha um quadro salvo antes o encontra no workspace "Meu quadro". O arquivo de "Salvar em arquivo" guarda só o quadro aberto, sem os links.

## Rotação

Formas, textos e fórmulas têm uma bolinha acima da seleção: arraste para girar (com `Shift` o giro vai de 15° em 15°). O botão **Girar 90°** (`Alt+R`) gira a seleção, e vários itens giram juntos em volta do centro do grupo. Redimensionar um item girado estica ao longo dos lados dele, e as setas coladas seguem o lado que você vê.

## Setas que grudam

As pontas de uma seta (reta ou em ângulo) grudam no meio de um lado de qualquer forma, texto ou fórmula: comece ou termine a seta perto da forma, e ela se destaca e encaixa. Ao mover, redimensionar ou usar as setas do teclado na forma, a seta acompanha (e a seta em ângulo refaz o trajeto). Arraste a bolinha de uma ponta para reencaixar em outra forma ou soltar. Mover só a seta a solta; copiar a seta junto com as formas mantém o vínculo nas cópias; apagar a forma deixa a seta onde estava.

## Fórmulas

Com a ferramenta **Fórmula** (tecla `F`), clique no quadro e escreva em LaTeX. O diálogo mostra a pré-visualização na hora e tem atalhos em quatro grupos: Básico (fração, raiz, somatório, integral, matriz…), **Lógica** (XOR, AND, OR, NOT, NAND, NOR, XNOR, implicação…), Conjuntos e Símbolos. Ele e avisa quando a fórmula não é válida. Dê duplo clique numa fórmula para editá-la. Ela se comporta como qualquer elemento: muda de cor, de tamanho, move, duplica e vai para o PNG e o SVG.

A renderização usa o MathJax (SVG, sem fontes externas), copiado de `node_modules` para `public/` automaticamente.

## Testes

- `npm test`: testes de unidade (Vitest, jsdom).
- `npm run test:e2e`: testes no navegador real (Playwright/Chromium) contra o build de produção, com a política de segurança (CSP) ativa. Na primeira vez: `npx playwright install chromium`.

## Estrutura

- `src/core`: modelo, geometria, câmera, histórico, gestos e persistência. Não depende de React nem do navegador, e é testado sozinho.
- `src/core/recognition`: visão computacional em JS puro (tinta, formas, linhas, texto) para a importação de imagens; testada com imagens sintéticas.
- `src/render`: desenho dos elementos em SVG (o mesmo código serve à tela e à exportação) e as fórmulas.
- `src/ui`: componentes React.

## Limites conhecidos

- Molduras: mover (mouse ou setas do teclado), copiar e duplicar levam o que está inteiro dentro; apagar a moldura mantém o conteúdo, e redimensionar muda só a moldura. O texto de setas não quebra linha sozinho (o das formas quebra e a forma cresce para caber).

- Importar imagem: reconhecimento por heurística (sem aprendizado de máquina). Degradês, setas em S ou muito assimétricas, texto manuscrito e tracejados que passam junto de texto ou de ícones colados na ponta da seta nem sempre são reconhecidos (tracejados retos e curvos soltos, com vãos de até ~48 px, são ligados traço a traço e pela ponta); setas ligadas passam a sair do meio de um lado da forma.

- Sem rotação de linhas, setas e desenhos livres (só o botão Girar 90°, que muda os pontos), sem colaboração em tempo real e sem rotas de seta com mais de uma dobra.
