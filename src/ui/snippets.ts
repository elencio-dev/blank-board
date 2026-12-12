export interface Snippet {
  /** What is written on the button. */
  label: string;
  /** Also the accessible name and the tooltip. Unique across all groups. */
  title: string;
  latex: string;
}

export interface SnippetGroup {
  name: string;
  items: Snippet[];
}

export const SNIPPET_GROUPS: SnippetGroup[] = [
  {
    name: 'Básico',
    items: [
      { label: 'a/b', title: 'Fração', latex: '\\frac{a}{b}' },
      { label: 'x²', title: 'Potência', latex: 'x^{2}' },
      { label: 'xₙ', title: 'Índice', latex: 'x_{n}' },
      { label: '√', title: 'Raiz quadrada', latex: '\\sqrt{x}' },
      { label: 'ⁿ√', title: 'Raiz n-ésima', latex: '\\sqrt[n]{x}' },
      { label: '∑', title: 'Somatório', latex: '\\sum_{i=1}^{n} i' },
      { label: '∏', title: 'Produtório', latex: '\\prod_{i=1}^{n} i' },
      { label: '∫', title: 'Integral', latex: '\\int_{a}^{b} f(x)\\,dx' },
      { label: 'lim', title: 'Limite', latex: '\\lim_{x \\to \\infty} f(x)' },
      { label: '[ ]', title: 'Matriz', latex: '\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}' },
      { label: '( )', title: 'Parênteses grandes', latex: '\\left( \\frac{a}{b} \\right)' },
      { label: '|x|', title: 'Valor absoluto', latex: '\\left| x \\right|' },
    ],
  },
  {
    name: 'Lógica',
    items: [
      { label: '⊕', title: 'XOR (ou exclusivo)', latex: 'a \\oplus b' },
      { label: '∧', title: 'E (AND)', latex: 'a \\land b' },
      { label: '∨', title: 'OU (OR)', latex: 'a \\lor b' },
      { label: '¬', title: 'NÃO (NOT)', latex: '\\lnot a' },
      { label: 'NAND', title: 'NAND', latex: '\\overline{a \\land b}' },
      { label: 'NOR', title: 'NOR', latex: '\\overline{a \\lor b}' },
      { label: '⊙', title: 'XNOR', latex: 'a \\odot b' },
      { label: '⇒', title: 'Implica', latex: 'a \\Rightarrow b' },
      { label: '⇔', title: 'Se e somente se', latex: 'a \\Leftrightarrow b' },
      { label: '∀', title: 'Para todo', latex: '\\forall x \\in A' },
      { label: '∃', title: 'Existe', latex: '\\exists x : P(x)' },
      { label: '⊢', title: 'Prova', latex: 'A \\vdash B' },
      { label: '⊤ ⊥', title: 'Verdadeiro e falso', latex: '\\top \\quad \\bot' },
    ],
  },
  {
    name: 'Conjuntos',
    items: [
      { label: '∈', title: 'Pertence', latex: 'x \\in A' },
      { label: '∉', title: 'Não pertence', latex: 'x \\notin A' },
      { label: '⊂', title: 'Contido', latex: 'A \\subset B' },
      { label: '⊆', title: 'Contido ou igual', latex: 'A \\subseteq B' },
      { label: '∪', title: 'União', latex: 'A \\cup B' },
      { label: '∩', title: 'Interseção', latex: 'A \\cap B' },
      { label: '∖', title: 'Diferença', latex: 'A \\setminus B' },
      { label: 'Δ', title: 'Diferença simétrica', latex: 'A \\triangle B' },
      { label: '∅', title: 'Conjunto vazio', latex: '\\emptyset' },
      { label: 'ℕ ℤ ℝ', title: 'Conjuntos numéricos', latex: '\\mathbb{N} \\subset \\mathbb{Z} \\subset \\mathbb{R}' },
      { label: '{ }', title: 'Conjunto por compreensão', latex: '\\{ x \\in \\mathbb{R} \\mid x > 0 \\}' },
    ],
  },
  {
    name: 'Símbolos',
    items: [
      { label: 'α β', title: 'Letras gregas', latex: '\\alpha + \\beta' },
      { label: 'π θ', title: 'Pi e theta', latex: '\\pi r^{2} \\quad \\sin\\theta' },
      { label: '≤ ≥', title: 'Menor ou igual, maior ou igual', latex: 'a \\leq b \\leq c' },
      { label: '≠ ≈', title: 'Diferente e aproximado', latex: 'a \\neq b \\approx c' },
      { label: '≡', title: 'Congruente', latex: 'a \\equiv b \\pmod{n}' },
      { label: '± ×', title: 'Mais ou menos, vezes', latex: 'a \\pm b \\times c' },
      { label: '÷ ·', title: 'Dividido, ponto', latex: 'a \\div b \\cdot c' },
      { label: '∞', title: 'Infinito', latex: '\\infty' },
      { label: '→', title: 'Seta', latex: 'A \\to B' },
      { label: '∂', title: 'Derivada parcial', latex: '\\frac{\\partial f}{\\partial x}' },
      { label: '∇', title: 'Gradiente', latex: '\\nabla f' },
      { label: 'x̄', title: 'Barra e chapéu', latex: '\\bar{x} \\quad \\hat{y} \\quad \\vec{v}' },
    ],
  },
];
