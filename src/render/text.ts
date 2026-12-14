export const FONT_FAMILY = "'Segoe Print', 'Bradley Hand', 'Comic Sans MS', 'Chalkboard SE', cursive";
export const SANS_FAMILY = "Arial, 'Helvetica Neue', Helvetica, sans-serif";
export const LINE_HEIGHT = 1.25;
export const DEFAULT_LABEL_SIZE = 20;

let context: CanvasRenderingContext2D | null | undefined;

function ctx(): CanvasRenderingContext2D | null {
  if (context === undefined) {
    try {
      context = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
    } catch {
      context = null;
    }
  }
  return context;
}

/** Width and height of (possibly multi-line) text, measured with the real font when possible. */
/** The font family an element's text is drawn in. */
export function fontFamilyOf(el: { font?: string }): string {
  return el.font === 'sans' ? SANS_FAMILY : FONT_FAMILY;
}

export function measureText(text: string, fontSize: number, font?: string): { width: number; height: number } {
  const lines = text.split('\n');
  const c = ctx();
  let widest: number;
  if (c) {
    c.font = `${fontSize}px ${font === 'sans' ? SANS_FAMILY : FONT_FAMILY}`;
    widest = Math.max(...lines.map((l) => c.measureText(l).width));
  } else {
    widest = Math.max(...lines.map((l) => l.length)) * fontSize * 0.6;
  }
  if (!Number.isFinite(widest) || widest === 0) widest = Math.max(...lines.map((l) => l.length)) * fontSize * 0.6;
  return { width: Math.ceil(widest) + 2, height: Math.ceil(lines.length * fontSize * LINE_HEIGHT) };
}
