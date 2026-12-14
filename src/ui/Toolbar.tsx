import { useCallback, useState } from 'react';
import type { EditorStore } from '../core/store';
import type { Tool } from '../core/types';
import { Icon } from './icons';
import { useEditorState } from './useEditor';
import { useEscape } from './useDismiss';
import { useMenu } from './keyboardNav';

export const TOOLS: Array<{ tool: Tool; label: string; key: string; digit?: string }> = [
  { tool: 'hand', digit: '2', label: 'Mover o quadro', key: 'H' },
  { tool: 'select', digit: '1', label: 'Selecionar', key: 'V' },
  { tool: 'rectangle', digit: '3', label: 'Retângulo', key: 'R' },
  { tool: 'diamond', digit: '4', label: 'Losango', key: 'D' },
  { tool: 'ellipse', digit: '5', label: 'Elipse', key: 'O' },
  { tool: 'arrow', digit: '6', label: 'Seta', key: 'A' },
  { tool: 'line', digit: '7', label: 'Linha', key: 'L' },
  { tool: 'freedraw', digit: '8', label: 'Lápis', key: 'P' },
  { tool: 'text', digit: '9', label: 'Texto', key: 'T' },
  { tool: 'formula', label: 'Fórmula', key: 'F' },
  { tool: 'eraser', digit: '0', label: 'Borracha', key: 'E' },
];

/** Less common tools, behind the ⋮ button. */
export const MORE_TOOLS: Array<{ tool: Tool; label: string; key: string }> = [
  { tool: 'elbow', label: 'Seta em ângulo', key: 'C' },
  { tool: 'curve', label: 'Seta curva', key: 'U' },
];

/** Every tool with its key, for the help dialog. */
export const ALL_TOOLS = [...TOOLS, ...MORE_TOOLS];

export function Toolbar({ store }: { store: EditorStore }) {
  const { tool, toolLock } = useEditorState(store);
  const [more, setMore] = useState(false);
  const moreActive = MORE_TOOLS.some((t) => t.tool === tool);

  const closeMore = useCallback(() => setMore(false), []);
  useEscape(more, closeMore);
  const menuKeys = useMenu<HTMLDivElement>(more, closeMore);

  return (
    <div className="toolbar" role="toolbar" aria-label="Ferramentas">
      <button
        type="button"
        className={toolLock ? 'tool active' : 'tool'}
        aria-label="Manter a ferramenta ativa"
        aria-pressed={toolLock}
        title="Manter a ferramenta ativa depois de desenhar — tecla Q"
        onClick={() => store.toggleToolLock()}
      >
        <Icon name={toolLock ? 'lock' : 'unlock'} />
      </button>
      <span className="toolbar-sep" aria-hidden="true" />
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
      <span className="toolbar-sep" aria-hidden="true" />
      <div className="more-wrap">
        <button
          type="button"
          className={moreActive ? 'tool active' : 'tool'}
          aria-label="Mais ferramentas"
          aria-haspopup="menu"
          aria-expanded={more}
          aria-pressed={moreActive}
          onClick={() => setMore((m) => !m)}
        >
          <Icon name="more" />
        </button>
        {more && (
          <div className="menu more-menu" role="menu" {...menuKeys}>
            {MORE_TOOLS.map((t) => (
              <button
                key={t.tool}
                type="button"
                role="menuitem"
                onClick={() => {
                  setMore(false);
                  store.setTool(t.tool);
                }}
              >
                <span className="more-item"><Icon name={t.tool} size={18} /> {t.label}</span>
                <kbd>{t.key}</kbd>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
