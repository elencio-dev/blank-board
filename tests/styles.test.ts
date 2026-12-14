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

function mediaBlock(query: string): string {
  const start = css.indexOf(`@media ${query}`);
  expect(start, `@media ${query} must exist`).toBeGreaterThanOrEqual(0);
  let depth = 0;
  for (let i = css.indexOf('{', start); i < css.length; i++) {
    if (css[i] === '{') depth++;
    if (css[i] === '}' && --depth === 0) return css.slice(css.indexOf('{', start) + 1, i);
  }
  throw new Error('unclosed media block');
}

function rule(block: string, selector: string): string {
  const escaped = selector.replace(/[.[\]()]/g, '\\$&');
  const m = block.match(new RegExp(`(?:^|\\n|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`));
  expect(m, `${selector} must have a rule`).not.toBeNull();
  return m![1]!;
}

describe('touch screens', () => {
  const coarse = mediaBlock('(pointer: coarse)');
  const size = (decl: string, prop: string) => Number(decl.match(new RegExp(`${prop}:\\s*(\\d+)px`))?.[1] ?? 0);

  for (const selector of ['.tool', '.icon-btn', '.bottom-left .icon-btn', '.zoom', '.help-btn', '.swatch']) {
    it(`${selector} is at least 44x44px`, () => {
      const decl = rule(coarse, selector);
      expect(Math.max(size(decl, 'width'), size(decl, 'min-width'))).toBeGreaterThanOrEqual(44);
      expect(Math.max(size(decl, 'height'), size(decl, 'min-height'))).toBeGreaterThanOrEqual(44);
    });
  }

  for (const selector of ['.choice', '.menu button', '.snippets button', '.link-actions button', '.workspace-tabs button', '.workspace-btn', '.tab', '.action-row']) {
    it(`${selector} is at least 44px tall`, () => {
      expect(size(rule(coarse, selector), 'min-height')).toBeGreaterThanOrEqual(44);
    });
  }
});

describe('small screens', () => {
  const small = mediaBlock('(max-width: 760px)');

  it('the workspace bar shares the top row with the menu button; the toolbar goes below both', () => {
    const bar = rule(small, '.workspace-bar');
    const toolbar = rule(small, '.toolbar');
    expect(bar).toMatch(/top:\s*12px/);
    expect(bar).toMatch(/left:\s*(5\d|6\d)px/); // to the right of the 40px menu button at left 12
    expect(Number(toolbar.match(/top:\s*(\d+)px/)![1])).toBeGreaterThanOrEqual(60);
  });

  it('the properties panel can be folded away so it does not cover the board', () => {
    expect(small).toMatch(/\.panel\.collapsed/);
  });

  it('nothing lets the page scroll sideways or bounce', () => {
    expect(css).toMatch(/overscroll-behavior:\s*none/);
  });
});
