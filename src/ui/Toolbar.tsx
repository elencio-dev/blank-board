import { Fragment, useCallback, useEffect, useState } from 'react';
import type { EditorStore } from '../core/store';
import type { Tool } from '../core/types';
import { screenToScene } from '../core/camera';
import { BRAND_NAMES } from '../core/brandIcons';
import { ICONS, ICON_NAMES } from '../core/iconLibrary';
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
  { tool: 'cylinder', label: 'Cilindro', key: 'B' },
  { tool: 'frame', label: 'Moldura', key: 'M' },
];

/** Every tool with its key, for the help dialog. */
export const ALL_TOOLS = [...TOOLS, ...MORE_TOOLS];

export function Toolbar({ store }: { store: EditorStore }) {
  const { tool, toolLock } = useEditorState(store);
  // One menu at a time: opening one closes the other.
  const [openMenu, setOpenMenu] = useState<'more' | 'icons' | null>(null);
  const more = openMenu === 'more';
  const icons = openMenu === 'icons';
  const setMore = (value: boolean | ((o: boolean) => boolean)) => setOpenMenu((cur) => ((typeof value === 'function' ? value(cur === 'more') : value) ? 'more' : cur === 'more' ? null : cur));
  const setIcons = (value: boolean | ((o: boolean) => boolean)) => setOpenMenu((cur) => ((typeof value === 'function' ? value(cur === 'icons') : value) ? 'icons' : cur === 'icons' ? null : cur));
  const moreActive = MORE_TOOLS.some((t) => t.tool === tool);

  const closeMore = useCallback(() => setOpenMenu((cur) => (cur === 'more' ? null : cur)), []);
  useEscape(more, closeMore);
  // A click anywhere outside the open menu closes it.
  useEffect(() => {
    if (!openMenu) return;
    const away = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest?.('.more-wrap')) setOpenMenu(null);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [openMenu]);
  const menuKeys = useMenu<HTMLDivElement>(more, closeMore);
  const closeIcons = useCallback(() => setOpenMenu((cur) => (cur === 'icons' ? null : cur)), []);
  useEscape(icons, closeIcons);
  const iconKeys = useMenu<HTMLDivElement>(icons, closeIcons);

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
        <button type="button" className="tool" aria-label="Ícones" title="Ícones prontos para diagramas" aria-haspopup="menu" aria-expanded={icons} onClick={() => setIcons((o) => !o)}>
          <Icon name="shapes" />
        </button>
        {icons && (
          <div className="menu more-menu icon-menu" role="menu" aria-label="Ícones" {...iconKeys}>
            {ICON_NAMES.map((name) => (
              <Fragment key={name}>
                {name === BRAND_NAMES[0] && <hr />}
              <button
                key={name}
                type="button"
                role="menuitem"
                onClick={() => {
                  setIcons(false);
                  store.insertIcon(name, screenToScene(store.getState().camera, [window.innerWidth / 2, window.innerHeight / 2]));
                }}
              >
                <span className="more-item">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    {ICONS[name].paths.map((d, i) => <path key={i} d={d} fill={ICONS[name].filled ? 'currentColor' : 'none'} stroke={ICONS[name].filled ? 'none' : 'currentColor'} />)}
                  </svg>
                  {ICONS[name].label}
                </span>
              </button>
              </Fragment>
            ))}
          </div>
        )}
      </div>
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
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMore(false);
                store.insertBadge(screenToScene(store.getState().camera, [window.innerWidth / 2, window.innerHeight / 2]));
              }}
            >
              <span className="more-item"><Icon name="ellipse" size={18} /> Numeração (1, 2, 3…)</span>
            </button>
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
