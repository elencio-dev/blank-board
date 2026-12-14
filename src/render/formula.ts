/** LaTeX → SVG with MathJax (self-contained paths, no external fonts), loaded on demand. */
export interface FormulaGlyphs {
  /** MathJax's viewBox; 1000 units = 1em. */
  viewBox: [number, number, number, number];
  /** The inside of MathJax's <svg>, drawn with `currentColor`. */
  inner: string;
}

interface MathJaxApi {
  startup: { promise: Promise<void> };
  tex2svg: (latex: string, options?: { display?: boolean }) => HTMLElement;
}

declare global {
  interface Window {
    MathJax?: unknown;
  }
}

let loading: Promise<void> | null = null;
let ready = false;
const cache = new Map<string, FormulaGlyphs | null>();
const listeners = new Set<() => void>();

const api = (): MathJaxApi => window.MathJax as MathJaxApi;

export function isMathReady(): boolean {
  return ready;
}

/** Called once MathJax becomes available, so views can redraw formulas. */
export function onMathReady(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function loadMathJax(src = `${import.meta.env.BASE_URL}mathjax-tex-svg.js`): Promise<void> {
  if (loading) return loading;
  loading = new Promise<void>((resolve, reject) => {
    window.MathJax = {
      startup: { typeset: false },
      svg: { fontCache: 'none' },
      options: { enableMenu: false },
      tex: {
        // noundefined: unknown commands must be errors, not red text, so the dialog can say the formula is wrong.
        // autoload and require: never fetch extensions while rendering. Several of them (html: \\href,
        // \\class, \\style) make links and styles, and what a formula can do must not depend on which
        // files happen to be served next to the app.
        packages: { '[-]': ['noundefined', 'autoload', 'require'] },
      },
    };
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => {
      api()
        .startup.promise.then(() => {
          ready = true;
          listeners.forEach((l) => l());
          resolve();
        })
        .catch(reject);
    };
    script.onerror = () => {
      loading = null;
      reject(new Error('Não foi possível carregar o renderizador de fórmulas.'));
    };
    document.head.appendChild(script);
  });
  return loading;
}

/** Renders LaTeX, or returns `null` when it is invalid or MathJax is not loaded yet. */
export function renderLatex(latex: string): FormulaGlyphs | null {
  if (!ready) return null;
  const hit = cache.get(latex);
  if (hit !== undefined) return hit;
  let glyphs: FormulaGlyphs | null = null;
  try {
    const container = api().tex2svg(latex, { display: false });
    const svg = container.querySelector('svg');
    const broken = container.querySelector('[data-mml-node="merror"]');
    const box = svg?.getAttribute('viewBox')?.split(/\s+/).map(Number);
    if (svg && !broken && box && box.length === 4 && box.every(Number.isFinite)) {
      glyphs = { viewBox: box as FormulaGlyphs['viewBox'], inner: svg.innerHTML };
    }
  } catch {
    glyphs = null;
  }
  cache.set(latex, glyphs);
  return glyphs;
}

/** Size on the board for a given font size (1em = fontSize). */
export function measureFormula(latex: string, fontSize: number): { width: number; height: number } | null {
  const glyphs = renderLatex(latex);
  if (!glyphs) return null;
  const scale = fontSize / 1000;
  return { width: glyphs.viewBox[2] * scale, height: glyphs.viewBox[3] * scale };
}
