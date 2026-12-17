import { memo, useSyncExternalStore } from 'react';
import type { FormulaElement, SceneElement } from '../core/types';
import { rotateTransform } from '../core/rotation';
import { isMathReady, onMathReady, renderLatex } from './formula';
import { elementPaths, freehandPath } from './shapes';
import { anchorOf, labelWidth } from '../core/geometry';
import { wrapLabel } from '../core/wrap';
import { ICONS } from '../core/iconLibrary';
import { DEFAULT_LABEL_SIZE, LINE_HEIGHT, fontFamilyOf, measureText } from './text';

/** One element as SVG. Used by the board and by the SVG/PNG export, so they always match. */
export const ElementView = memo(function ElementView({ el }: { el: SceneElement }) {
  const transform = rotateTransform(el);
  return transform ? (
    <g transform={transform}>
      <Plain el={el} />
    </g>
  ) : (
    <Plain el={el} />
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
          fontFamily={fontFamilyOf(el)}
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
    case 'image':
      return <image href={el.src} x={el.x} y={el.y} width={el.width} height={el.height} preserveAspectRatio="none" opacity={opacity} />;
    case 'icon': {
      const scale = el.width / 24;
      return (
        <g transform={`translate(${el.x} ${el.y}) scale(${scale})`} fill={ICONS[el.name].filled ? el.strokeColor : 'none'} stroke={ICONS[el.name].filled ? 'none' : el.strokeColor} strokeWidth={el.strokeWidth / scale} strokeLinecap="round" strokeLinejoin="round" opacity={opacity}>
          {ICONS[el.name].paths.map((d, i) => (
            <path key={i} d={d} />
          ))}
        </g>
      );
    }
    default:
      return (
        <g opacity={opacity} strokeLinecap="round" strokeLinejoin="round">
          {elementPaths(el).map((p, i) => (
            <path key={i} d={p.d} stroke={p.stroke} strokeWidth={p.strokeWidth} fill={p.fill} strokeDasharray={p.dash} />
          ))}
          {'label' in el && el.label ? <Label el={el} text={el.label} /> : null}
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

/** The text inside a shape or on an arrow, centred. On a stroke it has a halo in the board colour so the line does not cut through it. */
function Label({ el, text }: { el: SceneElement; text: string }) {
  const [cx, cy] = anchorOf(el);
  const size = ('labelSize' in el && typeof el.labelSize === 'number' ? el.labelSize : DEFAULT_LABEL_SIZE) as number;
  const max = labelWidth(el);
  const lines = max === null ? text.split('\n') : wrapLabel(text, max, (line) => measureText(line, size, (el as { font?: string }).font).width);
  const onStroke = el.type === 'arrow' || el.type === 'line';
  const top = cy - ((lines.length - 1) * size * LINE_HEIGHT) / 2;
  return (
    <text
      x={cx}
      y={top}
      fontSize={size}
      fontFamily={fontFamilyOf(el)}
      fill={(el as { labelColor?: string }).labelColor ?? el.strokeColor}
      textAnchor="middle"
      dominantBaseline="central"
      style={onStroke ? { paintOrder: 'stroke', stroke: 'var(--bg, #ffffff)', strokeWidth: 6, strokeLinejoin: 'round' } : undefined}
      {...(onStroke ? { paintOrder: 'stroke' } : {})}
    >
      {lines.map((line, i) => (
        <tspan key={i} x={cx} dy={i === 0 ? 0 : size * LINE_HEIGHT}>
          {line === '' ? ' ' : line}
        </tspan>
      ))}
    </text>
  );
}
