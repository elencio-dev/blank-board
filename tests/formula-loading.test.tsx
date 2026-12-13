import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from '../src/core/elements';
import type { FormulaElement } from '../src/core/types';

// MathJax that finishes loading only when the test says so.
const math = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  return {
    ready: false,
    listeners,
    finish() {
      this.ready = true;
      listeners.forEach((l) => l());
    },
  };
});

vi.mock('../src/render/formula', () => ({
  isMathReady: () => math.ready,
  onMathReady: (l: () => void) => {
    math.listeners.add(l);
    return () => math.listeners.delete(l);
  },
  renderLatex: () => (math.ready ? { viewBox: [0, -1000, 500, 2000], inner: '<g data-fake="1"/>' } : null),
  measureFormula: () => ({ width: 10, height: 10 }),
  loadMathJax: () => Promise.resolve(),
}));

import { ElementView } from '../src/render/ElementView';

const formula: FormulaElement = { ...createElement('formula', 0, 0), type: 'formula', latex: 'a \\oplus b', fontSize: 28, width: 80, height: 40 } as FormulaElement;

afterEach(() => {
  cleanup();
  math.ready = false;
  math.listeners.clear();
});

describe('formulas drawn before MathJax has loaded (a page reload)', () => {
  it('draw the real formula as soon as MathJax is ready, without the element changing', () => {
    const { container } = render(
      <svg>
        <ElementView el={formula} />
      </svg>,
    );
    expect(container.querySelector('[data-fake]')).toBeNull();
    act(() => math.finish());
    expect(container.querySelector('[data-fake]')).not.toBeNull();
  });

  it('do not look like an error while MathJax is still loading', () => {
    const { container } = render(
      <svg>
        <ElementView el={formula} />
      </svg>,
    );
    expect(container.querySelector('[data-formula-state="loading"]')).not.toBeNull();
    expect(container.querySelector('[data-formula-state="invalid"]')).toBeNull();
  });
});
