import type { EditorStore } from '../core/store';
import type { Tool } from '../core/types';
import { Icon } from './icons';
import { useEditorState } from './useEditor';

export const TOOLS: Array<{ tool: Tool; label: string; key: string }> = [
  { tool: 'select', label: 'Selecionar', key: 'V' },
  { tool: 'hand', label: 'Mover o quadro', key: 'H' },
  { tool: 'rectangle', label: 'Retângulo', key: 'R' },
  { tool: 'diamond', label: 'Losango', key: 'D' },
  { tool: 'ellipse', label: 'Elipse', key: 'O' },
  { tool: 'arrow', label: 'Seta', key: 'A' },
  { tool: 'line', label: 'Linha', key: 'L' },
  { tool: 'freedraw', label: 'Lápis', key: 'P' },
  { tool: 'text', label: 'Texto', key: 'T' },
  { tool: 'formula', label: 'Fórmula', key: 'F' },
  { tool: 'eraser', label: 'Borracha', key: 'E' },
];

export function Toolbar({ store }: { store: EditorStore }) {
  const { tool } = useEditorState(store);
  return (
    <div className="toolbar" role="toolbar" aria-label="Ferramentas">
      {TOOLS.map((t, i) => (
        <button
          key={t.tool}
          type="button"
          className={tool === t.tool ? 'tool active' : 'tool'}
          aria-label={t.label}
          aria-pressed={tool === t.tool}
          title={`${t.label} — tecla ${t.key} ou ${(i + 1) % 10}`}
          onClick={() => store.setTool(t.tool)}
        >
          <Icon name={t.tool} />
          <span className="key" aria-hidden="true">{t.key}</span>
        </button>
      ))}
    </div>
  );
}
