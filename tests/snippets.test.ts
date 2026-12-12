import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { loadMathJax, renderLatex } from '../src/render/formula';
import { SNIPPET_GROUPS } from '../src/ui/snippets';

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

describe('formula shortcuts', () => {
  it('offers logic operators, including XOR', () => {
    const logic = SNIPPET_GROUPS.find((g) => g.name === 'Lógica')!;
    const titles = logic.items.map((i) => i.title);
    for (const wanted of ['XOR (ou exclusivo)', 'E (AND)', 'OU (OR)', 'NÃO (NOT)', 'NAND', 'NOR', 'XNOR']) {
      expect(titles).toContain(wanted);
    }
    expect(logic.items.find((i) => i.title === 'XOR (ou exclusivo)')!.latex).toContain('\\oplus');
  });

  it('every shortcut renders with the real MathJax', () => {
    const all = SNIPPET_GROUPS.flatMap((g) => g.items);
    expect(all.length).toBeGreaterThan(30);
    for (const item of all) expect(renderLatex(item.latex), `${item.title}: ${item.latex}`).not.toBeNull();
  });

  it('titles are unique, so the buttons can be told apart', () => {
    const titles = SNIPPET_GROUPS.flatMap((g) => g.items.map((i) => i.title));
    expect(new Set(titles).size).toBe(titles.length);
  });
});
