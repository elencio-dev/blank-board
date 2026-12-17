import { useEffect, useRef, useState } from 'react';
import { sceneToScreen } from '../core/camera';
import type { EditorStore } from '../core/store';
import { DEFAULT_LABEL_SIZE, SANS_FAMILY, fontFamilyOf, measureText } from '../render/text';
import { useEditorState } from './useEditor';

/** A textarea placed exactly where the text will be. */
export function TextEditor({ store }: { store: EditorStore }) {
  const { editing, camera, style, elements } = useEditorState(store);
  if (editing?.kind === 'label') {
    const el = elements.find((e) => e.id === editing.id);
    const [lx, ly] = sceneToScreen(camera, [editing.x, editing.y]);
    const size = (el && 'labelSize' in el && typeof el.labelSize === 'number' ? el.labelSize : DEFAULT_LABEL_SIZE) * camera.zoom;
    const name = el?.type === 'arrow' || el?.type === 'line' ? 'Texto da seta' : 'Texto da forma';
    return <Box key={editing.id} store={store} initial={editing.text} left={lx} top={ly} fontSize={size} color={(el as { labelColor?: string } | undefined)?.labelColor ?? el?.strokeColor ?? style.strokeColor} label={name} centered family={el ? fontFamilyOf(el) : undefined} />;
  }
  if (!editing || editing.kind !== 'text') return null;
  const target = editing.id ? elements.find((e) => e.id === editing.id) : null;
  const fontSize = target && target.type === 'text' ? target.fontSize : style.fontSize;
  const color = target ? target.strokeColor : style.strokeColor;
  const [x, y] = sceneToScreen(camera, [editing.x, editing.y]);
  return <Box key={editing.id ?? 'new'} store={store} initial={editing.text} left={x} top={y} fontSize={fontSize * camera.zoom} color={color} family={fontFamilyOf(target ?? style)} />;
}

function Box({ store, initial, left, top, fontSize, color, label, centered, family }: { store: EditorStore; initial: string; left: number; top: number; fontSize: number; color: string; label?: string; centered?: boolean; family?: string }) {
  const [value, setValue] = useState(initial);
  const ref = useRef<HTMLTextAreaElement>(null);
  const done = useRef(false);
  // Wide enough for the longest line (plus room for the next letter), so selecting all shows all of it.
  const width = Math.max(40, measureText(value, fontSize, family === SANS_FAMILY ? 'sans' : undefined).width + fontSize);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const finish = () => {
    if (done.current) return;
    done.current = true;
    if (centered) store.commitLabel(value);
    else store.commitText(value);
  };
  return (
    <textarea
      ref={ref}
      className="text-editor"
      aria-label={label ?? 'Texto do quadro'}
      value={value}
      rows={Math.max(1, value.split('\n').length)}
      style={{ left, top, fontSize, color, fontFamily: family, width, ...(centered ? { transform: 'translate(-50%, -50%)', textAlign: 'center', minWidth: 80 } : {}) }}
      onChange={(e) => setValue(e.target.value)}
      onBlur={finish}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
          e.preventDefault();
          finish();
        }
      }}
    />
  );
}
