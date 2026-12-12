import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { isMathReady, loadMathJax, measureFormula, renderLatex } from '../src/render/formula';
import { sceneToSvg } from '../src/render/exportScene';
import { createElement } from '../src/core/elements';

/**
 * Runs the real MathJax bundle (the same file the app serves) inside jsdom, to check that LaTeX
 * becomes self-contained SVG and that invalid LaTeX is detected.
 */
beforeAll(async () => {
  const code = readFileSync('public/mathjax-tex-svg.js', 'utf8');
  const append = document.head.appendChild.bind(document.head);
  vi.spyOn(document.head, 'appendChild').mockImplementation(((node: Node) => {
    if (node instanceof HTMLScriptElement && node.src.includes('mathjax')) {
      (0, eval)(code);
      queueMicrotask(() => node.onload?.(new Event('load')));
      return node;
    }
    return append(node);
  }) as typeof document.head.appendChild);
  await loadMathJax();
}, 60_000);

describe('real MathJax', () => {
  it('becomes ready', () => {
    expect(isMathReady()).toBe(true);
  });

  it('renders LaTeX to SVG paths using currentColor, with a usable viewBox', () => {
    const glyphs = renderLatex('\\frac{a}{b} + \\sqrt{x^2}');
    expect(glyphs).not.toBeNull();
    expect(glyphs!.viewBox[2]).toBeGreaterThan(0);
    expect(glyphs!.viewBox[3]).toBeGreaterThan(0);
    expect(glyphs!.inner).toContain('currentColor');
    expect(glyphs!.inner).toContain('<path');
    expect(glyphs!.inner).not.toContain('xlink:href="#'); // no shared defs: each formula stands alone
  });

  it('measures proportionally to the font size', () => {
    const small = measureFormula('x^2', 20)!;
    const big = measureFormula('x^2', 40)!;
    expect(big.width).toBeCloseTo(small.width * 2, 5);
    expect(big.height).toBeCloseTo(small.height * 2, 5);
  });

  it('rejects broken LaTeX', () => {
    expect(renderLatex('\\frac{a}{')).toBeNull();
    expect(renderLatex('\\notacommand{x}')).toBeNull();
    expect(measureFormula('\\frac{a}{', 28)).toBeNull();
  });

  it('renders matrices, integrals and Greek letters', () => {
    for (const latex of ['\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}', '\\int_0^1 x\\,dx', '\\alpha + \\beta \\leq \\gamma']) {
      expect(renderLatex(latex), latex).not.toBeNull();
    }
  });

  it('a formula survives SVG export, drawn with its colour', () => {
    const size = measureFormula('E=mc^2', 28)!;
    const f = { ...createElement('formula', 10, 10), latex: 'E=mc^2', ...size, strokeColor: '#e03131' };
    const { svg } = sceneToSvg([f]);
    expect(svg).toContain('<svg');
    expect(svg).toContain('color:#e03131');
    expect(svg).toContain('<path');
  });
});
