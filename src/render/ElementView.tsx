import { memo, useSyncExternalStore } from 'react';
import type { FormulaElement, SceneElement } from '../core/types';
import { isMathReady, onMathReady, renderLatex } from './formula';
import { elementPaths, freehandPath } from './shapes';
import { FONT_FAMILY, LINE_HEIGHT } from './text';

/** One element as SVG. Used by the board and by the SVG/PNG export, so they always match. */
export const ElementView = memo(function ElementView({ el }: { el: SceneElement }) {
  const angle = el.type === 'line' || el.type === 'arrow' || el.type === 'freedraw' ? 0 : (el.angle ?? 0);
  if (!angle) return <Plain el={el} />;
  const degrees = (angle * 180) / Math.PI;
  return (
    <g transform={`rotate(${degrees} ${el.x + el.width / 2} ${el.y + el.height / 2})`}>
      <Plain el={el} />
    </g>
  );
});

function Plain({ el }: { el: SceneElement }) {
  const opacity = el.opacity / 100;
  switch (el.type) {
    case 'freedraw':
      return (
        <path
          d={freehandPath(el.points.map((p): [number, number] => [el.x + p[0], el.y + p[1]]))}
          fill="none"
          stroke={el.strokeColor}
          strokeWidth={el.strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={opacity}
        />
      );
    case 'text': {
      const lines = el.text.split('\n');
      return (
        <text
          x={el.x}
          y={el.y + el.fontSize}
          fontSize={el.fontSize}
          fontFamily={FONT_FAMILY}
          fill={el.strokeColor}
          opacity={opacity}
          style={{ whiteSpace: 'pre' }}
        >
          {lines.map((line, i) => (
            <tspan key={i} x={el.x} dy={i === 0 ? 0 : el.fontSize * LINE_HEIGHT}>
              {line === '' ? ' ' : line}
            </tspan>
          ))}
        </text>
      );
    }
    case 'formula':
      return <FormulaView el={el} />;
    default:
      return (
        <g opacity={opacity} strokeLinecap="round" strokeLinejoin="round">
          {elementPaths(el).map((p, i) => (
            <path key={i} d={p.d} stroke={p.stroke} strokeWidth={p.strokeWidth} fill={p.fill} />
          ))}
        </g>
      );
  }
}

/**
 * A formula. It watches MathJax loading by itself: on a page reload the board is drawn before
 * MathJax arrives, and the (memoized) element does not change when it does.
 */
function FormulaView({ el }: { el: FormulaElement }) {
  const ready = useSyncExternalStore(onMathReady, isMathReady, isMathReady);
  const opacity = el.opacity / 100;
  const glyphs = ready ? renderLatex(el.latex) : null;
  if (!glyphs) {
    // Loading looks calm and grey; only a LaTeX that really does not render looks like an error.
    const loading = !ready;
    return (
      <g opacity={opacity} data-formula-state={loading ? 'loading' : 'invalid'}>
        <rect x={el.x} y={el.y} width={el.width} height={el.height} fill="none" stroke={loading ? '#9a9aa5' : el.strokeColor} strokeDasharray="4 3" />
        {!loading && (
          <text x={el.x + 4} y={el.y + el.height / 2} fontSize={14} fill={el.strokeColor} fontFamily="monospace">
            {el.latex}
          </text>
        )}
      </g>
    );
  }
  return (
    <svg
      x={el.x}
      y={el.y}
      width={el.width}
      height={el.height}
      viewBox={glyphs.viewBox.join(' ')}
      overflow="visible"
      opacity={opacity}
      style={{ color: el.strokeColor }}
      dangerouslySetInnerHTML={{ __html: glyphs.inner }}
    />
  );
}
