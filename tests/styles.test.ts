import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync('src/styles.css', 'utf8');

function vars(block: string): Record<string, string> {
  return Object.fromEntries([...block.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]));
}
const light = vars(css.match(/:root\s*\{([^}]*)\}/)![1]!);
const dark = { ...light, ...vars(css.match(/:root\[data-theme='dark'\]\s*\{([^}]*)\}/)![1]!) };

function lum(hex: string): number {
  const h = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function ratio(a: string, b: string): number {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

// Text colours that sit on a surface, and where they are used.
const PAIRS: Array<[string, string, string]> = [
  ['--text', '--bg', 'text on the board background'],
  ['--text', '--panel', 'text on panels'],
  ['--muted', '--panel', 'hints and labels on panels (also the 11px key letters)'],
  ['--muted', '--bg', 'hints on the links page'],
  ['--accent-text', '--panel', 'links and the active tab on panels'],
  ['--accent-text', '--accent-soft', 'active tool, active choice, selected tab'],
  ['--muted-on-soft', '--accent-soft', 'kbd shortcuts'],
  ['--danger', '--panel', 'errors'],
];

describe('colour contrast (WCAG AA, 4.5:1 for text)', () => {
  for (const [name, theme] of [['light', light], ['dark', dark]] as const) {
    for (const [fg, bg, use] of PAIRS) {
      it(`${name}: ${use}`, () => {
        expect(theme[fg], `${fg} must be defined`).toBeDefined();
        expect(theme[bg], `${bg} must be defined`).toBeDefined();
        expect(ratio(theme[fg]!, theme[bg]!)).toBeGreaterThanOrEqual(4.5);
      });
    }
  }

  it('the shortcut letters on the toolbar are not made fainter with opacity', () => {
    const rule = css.match(/\.tool \.key \{([^}]*)\}/)![1]!;
    expect(rule).not.toMatch(/opacity/);
  });

  it('the key letters are at least 11px', () => {
    const size = Number(css.match(/\.tool \.key \{[^}]*font-size:\s*(\d+)px/)![1]);
    expect(size).toBeGreaterThanOrEqual(11);
  });
});

describe('one class, one meaning', () => {
  it('the dialog tabs (.tabs) and the workspace tabs (.workspace-tabs) do not share rules', () => {
    expect(css.match(/^\.tabs\s*\{/gm)).toHaveLength(1);
    expect(css).not.toMatch(/\.tabs button/);
    expect(css).toMatch(/\.workspace-tabs\s*\{/);
  });

  it('the markup uses the matching classes', () => {
    expect(readFileSync('src/ui/WorkspaceBar.tsx', 'utf8')).toContain('className="workspace-tabs"');
    expect(readFileSync('src/ui/FormulaDialog.tsx', 'utf8')).toContain('className="tabs"');
  });
});
