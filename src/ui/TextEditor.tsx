import { useEffect, useRef, useState } from 'react';
import { sceneToScreen } from '../core/camera';
import type { EditorStore } from '../core/store';
import { FONT_FAMILY } from '../render/text';
import { useEditorState } from './useEditor';

/** A textarea placed exactly where the text will be. */
export function TextEditor({ store }: { store: EditorStore }) {
  const { editing, camera, style, elements } = useEditorState(store);
  if (!editing || editing.kind !== 'text') return null;
  const target = editing.id ? elements.find((e) => e.id === editing.id) : null;
  const fontSize = target && target.type === 'text' ? target.fontSize : style.fontSize;
  const color = target ? target.strokeColor : style.strokeColor;
  const [x, y] = sceneToScreen(camera, [editing.x, editing.y]);
  return <Box key={editing.id ?? 'new'} store={store} initial={editing.text} left={x} top={y} fontSize={fontSize * camera.zoom} color={color} />;
}

function Box({ store, initial, left, top, fontSize, color }: { store: EditorStore; initial: string; left: number; top: number; fontSize: number; color: string }) {
  const [value, setValue] = useState(initial);
  const ref = useRef<HTMLTextAreaElement>(null);
  const done = useRef(false);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const finish = () => {
    if (done.current) return;
    done.current = true;
    store.commitText(value);
  };
  return (
    <textarea
      ref={ref}
      className="text-editor"
      aria-label="Texto do quadro"
      value={value}
      rows={Math.max(1, value.split('\n').length)}
      style={{ left, top, fontSize, color, fontFamily: FONT_FAMILY }}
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
