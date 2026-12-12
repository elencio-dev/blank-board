import type { EditorStore } from '../core/store';
import type { Tool } from '../core/types';
import { Icon } from './icons';
import { useEditorState } from './useEditor';

export const TOOLS: Array<{ tool: Tool; label: string; key: string; digit?: string }> = [
  { tool: 'select', digit: '1', label: 'Selecionar', key: 'V' },
  { tool: 'hand', digit: '2', label: 'Mover o quadro', key: 'H' },
  { tool: 'rectangle', digit: '3', label: 'Retângulo', key: 'R' },
  { tool: 'diamond', digit: '4', label: 'Losango', key: 'D' },
  { tool: 'ellipse', digit: '5', label: 'Elipse', key: 'O' },
  { tool: 'arrow', digit: '6', label: 'Seta', key: 'A' },
  { tool: 'line', digit: '7', label: 'Linha', key: 'L' },
  { tool: 'elbow', label: 'Seta em ângulo', key: 'C' },
  { tool: 'freedraw', digit: '8', label: 'Lápis', key: 'P' },
  { tool: 'text', digit: '9', label: 'Texto', key: 'T' },
  { tool: 'formula', label: 'Fórmula', key: 'F' },
  { tool: 'eraser', digit: '0', label: 'Borracha', key: 'E' },
];

export function Toolbar({ store }: { store: EditorStore }) {
  const { tool } = useEditorState(store);
  return (
    <div className="toolbar" role="toolbar" aria-label="Ferramentas">
      {TOOLS.map((t) => (
        <button
          key={t.tool}
          type="button"
          className={tool === t.tool ? 'tool active' : 'tool'}
          aria-label={t.label}
          aria-pressed={tool === t.tool}
          title={t.digit ? `${t.label} — tecla ${t.key} ou ${t.digit}` : `${t.label} — tecla ${t.key}`}
          onClick={() => store.setTool(t.tool)}
        >
          <Icon name={t.tool} />
          <span className="key" aria-hidden="true">{t.key}</span>
        </button>
      ))}
    </div>
  );
}
