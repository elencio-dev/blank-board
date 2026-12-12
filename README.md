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

- Ferramentas: selecionar, mover o quadro, retângulo, losango, elipse, seta, linha, **seta em ângulo** (tecla `C`; segue em ângulos retos e muda de direção, e dá para arrastar a bolinha do meio para mover a dobra), lápis, texto, **fórmula** e borracha.
- Traço à mão (roughjs), com estilos reto, à mão e rabisco; cores de traço e de fundo; espessura; opacidade.
- Selecionar vários, mover, redimensionar, duplicar, copiar e colar, ordem das camadas, desfazer e refazer.
- Zoom e movimento do quadro (roda do mouse, Ctrl + roda, Espaço + arrastar), grade e tema escuro.
- Exportar PNG e SVG, salvar e abrir arquivo `.json`; o quadro também é lembrado no navegador.

## Atalhos

Cada ferramenta mostra a sua tecla no próprio botão (V, H, R, D, O, A, L, P, T, F, E), e as ações da seleção listam os seus atalhos. Tecle `?` para ver todos.

## Setas que grudam

As pontas de uma seta (reta ou em ângulo) grudam no meio de um lado de qualquer forma, texto ou fórmula: comece ou termine a seta perto da forma, e ela se destaca e encaixa. Ao mover, redimensionar ou usar as setas do teclado na forma, a seta acompanha (e a seta em ângulo refaz o trajeto). Arraste a bolinha de uma ponta para reencaixar em outra forma ou soltar. Mover só a seta a solta; copiar a seta junto com as formas mantém o vínculo nas cópias; apagar a forma deixa a seta onde estava.

## Fórmulas

Com a ferramenta **Fórmula** (tecla `F`), clique no quadro e escreva em LaTeX. O diálogo mostra a pré-visualização na hora e tem atalhos em quatro grupos: Básico (fração, raiz, somatório, integral, matriz…), **Lógica** (XOR, AND, OR, NOT, NAND, NOR, XNOR, implicação…), Conjuntos e Símbolos. Ele e avisa quando a fórmula não é válida. Dê duplo clique numa fórmula para editá-la. Ela se comporta como qualquer elemento: muda de cor, de tamanho, move, duplica e vai para o PNG e o SVG.

A renderização usa o MathJax (SVG, sem fontes externas), copiado de `node_modules` para `public/` automaticamente.

## Estrutura

- `src/core`: modelo, geometria, câmera, histórico, gestos e persistência. Não depende de React nem do navegador, e é testado sozinho.
- `src/render`: desenho dos elementos em SVG (o mesmo código serve à tela e à exportação) e as fórmulas.
- `src/ui`: componentes React.

## Limites conhecidos

Sem rotação de elementos, sem colaboração em tempo real e sem rotas de seta com mais de uma dobra.
