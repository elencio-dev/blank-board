import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { screenToScene } from '../core/camera';
import { HANDLES, bendHandlePosition, connectDots, getBounds, handlePosition } from '../core/geometry';
import { isLinear } from '../core/elements';
import { describeElement } from '../core/describe';
import { MultiTouch } from '../core/touch';
import { ROTATE_HANDLE_PX, boundsCenter, rotateTransform, selectionAABB } from '../core/rotation';
import type { Gestures, PointerInfo } from '../core/gestures';
import type { EditorStore } from '../core/store';
import type { Point } from '../core/types';
import { ElementView } from '../render/ElementView';
import { TextEditor } from './TextEditor';
import { useEditorState, useMathReady } from './useEditor';

const CURSORS: Record<string, string> = {
  select: 'default',
  hand: 'grab',
  text: 'text',
  eraser: 'cell',
};

export function Canvas({ store, gestures, underlay, overlay }: { store: EditorStore; gestures: Gestures; /** Drawn beneath the elements (a reference picture). */ underlay?: ReactNode; /** Drawn over them, below the selection (suggestions to review). */ overlay?: (zoom: number) => ReactNode }) {
  const state = useEditorState(store);
  useMathReady();
  const ref = useRef<SVGSVGElement>(null);
  const space = useRef(false);
  const onKeyDown = (e: React.KeyboardEvent<SVGSVGElement>) => {
    if (e.target !== e.currentTarget || store.getState().editing) return;
    if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey) {
      // Tab walks through the elements; past either end it is left alone so the focus can move on.
      if (store.selectRelative(e.shiftKey ? -1 : 1)) e.preventDefault();
    } else if (e.key === 'Enter') {
      if (store.editSelected()) e.preventDefault();
    } else if (e.key === 'Escape' && store.getState().selectedIds.length === 0) {
      ref.current?.blur(); // nothing left to clear: leave the board
    }
  };
  const touch = useMemo(() => new MultiTouch(store, gestures), [store, gestures]);
  const { camera, elements, selectedIds, marquee, tool, grid, editing } = state;

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !(e.target instanceof HTMLTextAreaElement) && !(e.target instanceof HTMLInputElement)) space.current = true;
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') space.current = false;
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  // Wheel must be non-passive to stop the page from scrolling or zooming.
  useEffect(() => {
    const svg = ref.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = svg.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) store.zoom(Math.exp(-e.deltaY * 0.01), [e.clientX - rect.left, e.clientY - rect.top]);
      else store.panBy([-e.deltaX, -e.deltaY]);
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, [store]);

  const info = (e: React.PointerEvent | React.MouseEvent): PointerInfo => {
    const rect = ref.current!.getBoundingClientRect();
    const screen: Point = [e.clientX - rect.left, e.clientY - rect.top];
    return { scene: screenToScene(store.getState().camera, screen), screen, shift: e.shiftKey, button: e.button, space: space.current, pointerType: 'pointerType' in e ? e.pointerType : undefined };
  };

  const selected = store.getSelected();
  const announcement = selected.length === 0 ? '' : selected.length === 1 ? describeElement(selected[0]!, elements) : `${selected.length} elementos selecionados`;
  const box = selectionAABB(selected);
  const bend = selected.length === 1 && !editing ? bendHandlePosition(selected[0]!) : null;
  // Bigger handles for fingers.
  const coarse = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
  const handleSize = (coarse ? 16 : 9) / camera.zoom;
  const cursor = space.current ? 'grab' : (CURSORS[tool] ?? 'crosshair');

  return (
    <div className="canvas-wrap" id="workspace-panel-board" role="tabpanel" aria-labelledby="workspace-tab-board">
      <svg
        ref={ref}
        className="canvas"
        data-testid="canvas"
        role="application"
        aria-label="Quadro de desenho"
        aria-describedby="board-help"
        tabIndex={0}
        onKeyDown={onKeyDown}
        data-theme={state.theme}
        style={{ cursor, touchAction: 'none' }}
        onPointerDown={(e) => {
          ref.current?.setPointerCapture?.(e.pointerId);
          touch.down(e.pointerId, info(e));
        }}
        onPointerMove={(e) => touch.move(e.pointerId, info(e))}
        onPointerUp={(e) => touch.up(e.pointerId, info(e))}
        onPointerCancel={(e) => touch.up(e.pointerId, info(e))}
        onDoubleClick={(e) => gestures.doubleClick(info(e))}
      >
        {grid && (
          <>
            <defs>
              <pattern id="grid" width={20 * camera.zoom} height={20 * camera.zoom} patternUnits="userSpaceOnUse" x={-camera.x * camera.zoom} y={-camera.y * camera.zoom}>
                <path d={`M ${20 * camera.zoom} 0 L 0 0 0 ${20 * camera.zoom}`} fill="none" stroke="#e3e3e3" strokeWidth={1} />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#grid)" pointerEvents="none" />
          </>
        )}
        <g transform={`scale(${camera.zoom}) translate(${-camera.x} ${-camera.y})`}>
          {underlay}
          {elements.map((el) => (
            <ElementView key={el.id} el={el} />
          ))}
          {overlay?.(camera.zoom)}
          {state.bindHover && (() => {
            const target = elements.find((x) => x.id === state.bindHover);
            if (!target) return null;
            const b = getBounds(target);
            return <rect x={b.x - 6} y={b.y - 6} width={b.width + 12} height={b.height + 12} className="bind-hover" strokeWidth={2 / camera.zoom} rx={6} pointerEvents="none" />;
          })()}
          {!editing && state.tool === 'select' && selected.length === 0 && (() => {
            const el = state.elements.find((x) => x.id === state.hoverId);
            if (!el || isLinear(el) || el.type === 'frame') return null;
            return (
              <g transform={rotateTransform(el)} className="hover-dots">
                {connectDots(el, camera.zoom).map((d) => (
                  <circle key={d.side} cx={d.at[0]} cy={d.at[1]} r={handleSize / 1.8} className="handle connect" strokeWidth={1 / camera.zoom} pointerEvents="none" />
                ))}
              </g>
            );
          })()}
          {box && !editing && (
            <g className="selection" pointerEvents="none">
              {selected.map((el) => {
                const b = getBounds(el);
                return (
                  <rect key={el.id} x={b.x - 4} y={b.y - 4} width={b.width + 8} height={b.height + 8} className="selection-box" strokeWidth={1 / camera.zoom} transform={rotateTransform(el)} />
                );
              })}
              {selected.length > 1 && box &&
                HANDLES.map((h) => {
                  const [hx, hy] = handlePosition(box, h);
                  return <rect key={h} x={hx - handleSize / 2} y={hy - handleSize / 2} width={handleSize} height={handleSize} className="handle" strokeWidth={1 / camera.zoom} />;
                })}
              {selected.length === 1 && (selected[0]!.type === 'arrow' || selected[0]!.type === 'line') &&
                [selected[0]!.points[0]!, selected[0]!.points[selected[0]!.points.length - 1]!].map((pt, i) => (
                  <circle key={i} cx={selected[0]!.x + pt[0]} cy={selected[0]!.y + pt[1]} r={handleSize / 1.6} className="handle endpoint" strokeWidth={1 / camera.zoom} />
                ))}
              {selected.length === 1 && !isLinear(selected[0]!) && (() => {
                const el = selected[0]!;
                const b = getBounds(el);
                const c = boundsCenter(b);
                const reach = ROTATE_HANDLE_PX / camera.zoom;
                return (
                  <g transform={rotateTransform(el)}>
                    {HANDLES.map((h) => {
                      const [hx, hy] = handlePosition(b, h);
                      return <rect key={h} x={hx - handleSize / 2} y={hy - handleSize / 2} width={handleSize} height={handleSize} className="handle" strokeWidth={1 / camera.zoom} />;
                    })}
                    {el.type !== 'frame' &&
                      connectDots(el, camera.zoom).map((d) => (
                        <circle key={d.side} cx={d.at[0]} cy={d.at[1]} r={handleSize / 1.8} className="handle connect" strokeWidth={1 / camera.zoom} data-connect={d.side} />
                      ))}
                    <line x1={c[0]} y1={b.y} x2={c[0]} y2={b.y - reach} className="rotate-stem" strokeWidth={1 / camera.zoom} />
                    <circle cx={c[0]} cy={b.y - reach} r={handleSize / 1.6} className="handle rotate" strokeWidth={1 / camera.zoom} />
                  </g>
                );
              })()}
            </g>
          )}
          {bend && (
            <circle cx={bend[0]} cy={bend[1]} r={handleSize / 1.6} className="handle bend" strokeWidth={1 / camera.zoom} pointerEvents="none" />
          )}
          {marquee && <rect x={marquee.x} y={marquee.y} width={marquee.width} height={marquee.height} className="marquee" strokeWidth={1 / camera.zoom} pointerEvents="none" />}
        </g>
      </svg>
      <p id="board-help" className="sr-only">
        Tab e Shift+Tab percorrem os elementos. Setas movem o elemento selecionado, Enter edita texto ou fórmula, Delete apaga e Esc limpa a seleção; Esc de novo sai do quadro. Ctrl+A seleciona tudo.
      </p>
      <div className="sr-only" aria-live="polite" aria-atomic="true" data-testid="selection-announcer">
        {announcement}
      </div>
      <TextEditor store={store} />
    </div>
  );
}
