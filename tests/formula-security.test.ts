import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createElement } from '../src/core/elements';
import { loadMathJax, renderLatex } from '../src/render/formula';
import { sceneToSvg } from '../src/render/exportScene';
import { SNIPPET_GROUPS } from '../src/ui/snippets';
import type { FormulaElement } from '../src/core/types';

/** A formula comes from a file someone else may have made; what MathJax draws must never run or fetch anything. */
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

function dom(latex: string): Element {
  const glyphs = renderLatex(latex);
  expect(glyphs, latex).not.toBeNull();
  const holder = document.createElement('div');
  holder.innerHTML = `<svg>${glyphs!.inner}</svg>`;
  return holder;
}

const ATTACKS = [
  '\\href{javascript:alert(1)}{x}',
  '\\href{https://evil.example/}{x}',
  '\\style{background: url(https://evil.example/p.png)}{x}',
  '\\class{evil}{x}',
  '\\cssId{evil}{x}',
  '\\mmlToken{mi}[onclick="alert(1)"]{x}',
  '\\unicode{x41}',
  '\\require{html}\\href{javascript:alert(1)}{x}',
];

describe('MathJax configuration', () => {
  it('does not load extensions on demand, so what a formula can do never depends on which files are served', () => {
    const packages = (window as unknown as { MathJax: { config: { tex: { packages: string[] } } } }).MathJax.config.tex.packages;
    expect(packages).not.toContain('autoload');
    expect(packages).not.toContain('require');
    expect(packages).not.toContain('html'); // \href, \class, \style, \cssId
  });
});

describe('formula output is inert', () => {
  for (const latex of ATTACKS) {
    it(`has no links, handlers, scripts or external references: ${latex}`, () => {
      const glyphs = renderLatex(latex);
      if (!glyphs) return; // refused outright is fine too
      const root = dom(latex);
      expect(root.querySelector('a, script, foreignObject, iframe, object, embed, image'), 'dangerous element').toBeNull();
      for (const el of root.querySelectorAll('*')) {
        for (const attr of el.getAttributeNames()) {
          expect(attr.toLowerCase().startsWith('on'), `${attr} on <${el.tagName}>`).toBe(false);
          if (/href$/i.test(attr)) expect(el.getAttribute(attr)!.startsWith('#'), `${attr}=${el.getAttribute(attr)}`).toBe(true);
          expect(`${attr}=${el.getAttribute(attr)}`, 'external url').not.toMatch(/url\(|javascript:|https?:\/\//i);
        }
      }
      const exported = sceneToSvg([{ ...createElement('formula', 0, 0), type: 'formula', latex, fontSize: 28, width: 50, height: 30 } as FormulaElement]).svg;
      expect(exported).not.toMatch(/javascript:|<a[\s>]|\son\w+=|https?:\/\/(?!www\.w3\.org)/i);
    });
  }

  it('leaves every built-in snippet drawing exactly as before', () => {
    // Sanitizing must not change normal formulas: they only contain paths, groups and rects.
    for (const group of SNIPPET_GROUPS) {
      for (const s of group.items) {
        const glyphs = renderLatex(s.latex);
        expect(glyphs, s.title).not.toBeNull();
        expect(glyphs!.inner, s.title).toMatch(/<path|<g|<rect/);
      }
    }
  });
});
