import { useEffect, useRef, useState } from 'react';
import type { EditorStore } from '../core/store';
import { isMathReady, renderLatex } from '../render/formula';
import { SNIPPET_GROUPS } from './snippets';
import { useDialog } from './useDialog';
import { tablistKeys } from './keyboardNav';
import { useEditorState, useMathReady } from './useEditor';

const EXAMPLES = [
  { label: 'Bhaskara', latex: 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}' },
  { label: 'Euler', latex: 'e^{i\\pi} + 1 = 0' },
  { label: 'Gauss', latex: '\\int_{-\\infty}^{\\infty} e^{-x^2}\\,dx = \\sqrt{\\pi}' },
];

export function FormulaDialog({ store }: { store: EditorStore }) {
  const { editing } = useEditorState(store);
  if (!editing || editing.kind !== 'formula') return null;
  return <Dialog key={editing.id ?? 'new'} store={store} initial={editing.latex} isEdit={editing.id !== null} />;
}

function Dialog({ store, initial, isEdit }: { store: EditorStore; initial: string; isEdit: boolean }) {
  const [latex, setLatex] = useState(initial);
  const [error, setError] = useState(false);
  const [group, setGroup] = useState(0);
  const ref = useRef<HTMLTextAreaElement>(null);
  const dialog = useDialog<HTMLDivElement>(() => store.cancelEdit());
  useMathReady();
  useEffect(() => {
    ref.current?.focus();
  }, []);

  const trimmed = latex.trim();
  const glyphs = trimmed ? renderLatex(trimmed) : null;
  const invalid = isMathReady() && trimmed !== '' && glyphs === null;

  const insertAtCursor = (snippet: string) => {
    const el = ref.current;
    const start = el?.selectionStart ?? latex.length;
    const end = el?.selectionEnd ?? latex.length;
    const next = latex.slice(0, start) + snippet + latex.slice(end);
    setLatex(next);
    setError(false);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + snippet.length, start + snippet.length);
    });
  };

  const submit = () => {
    if (!store.commitFormula(latex)) setError(true);
  };

  return (
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && store.cancelEdit()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={isEdit ? 'Editar fórmula' : 'Nova fórmula'} {...dialog}>
        <h2>{isEdit ? 'Editar fórmula' : 'Nova fórmula'}</h2>
        <p className="hint">Escreva em LaTeX. Ex.: <code>\frac&#123;a&#125;&#123;b&#125;</code>, <code>x^2</code>, <code>\sqrt&#123;x&#125;</code>.</p>
        <div className="tabs" role="tablist" aria-label="Grupos de atalhos" onKeyDown={tablistKeys}>
          {SNIPPET_GROUPS.map((g, i) => (
            <button key={g.name} type="button" role="tab" id={`snippet-tab-${i}`} aria-controls="snippet-panel" aria-selected={group === i} tabIndex={group === i ? 0 : -1} className={group === i ? 'tab active' : 'tab'} onClick={() => setGroup(i)}>
              {g.name}
            </button>
          ))}
        </div>
        <div className="snippets" id="snippet-panel" role="tabpanel" aria-labelledby={`snippet-tab-${group}`}>
          {SNIPPET_GROUPS[group]!.items.map((s) => (
            <button key={s.title} type="button" title={s.title} aria-label={s.title} onClick={() => insertAtCursor(s.latex)}>
              {s.label}
            </button>
          ))}
        </div>
        <textarea
          ref={ref}
          aria-label="Fórmula em LaTeX"
          className="latex-input"
          value={latex}
          rows={3}
          spellCheck={false}
          placeholder="E = mc^2"
          onChange={(e) => {
            setLatex(e.target.value);
            setError(false);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              submit();
            }
          }}
        />
        <div className="preview" aria-label="Pré-visualização" aria-live="polite">
          {!isMathReady() && <span className="muted">Carregando o renderizador de fórmulas…</span>}
          {isMathReady() && trimmed === '' && <span className="muted">A pré-visualização aparece aqui.</span>}
          {invalid && <span className="error">Não consegui entender esta fórmula. Confira as chaves e os comandos.</span>}
          {glyphs && (
            <svg
              className="preview-svg"
              viewBox={glyphs.viewBox.join(' ')}
              style={{ width: `${(glyphs.viewBox[2] / 1000) * 36}px`, height: `${(glyphs.viewBox[3] / 1000) * 36}px` }}
              dangerouslySetInnerHTML={{ __html: glyphs.inner }}
            />
          )}
        </div>
        {error && <p className="error" role="alert">Esta fórmula não pode ser inserida porque não renderiza.</p>}
        <div className="examples">
          <span className="muted">Exemplos:</span>
          {EXAMPLES.map((ex) => (
            <button key={ex.label} type="button" className="link" onClick={() => setLatex(ex.latex)}>
              {ex.label}
            </button>
          ))}
        </div>
        <div className="actions">
          <button type="button" onClick={() => store.cancelEdit()}>Cancelar</button>
          <button type="button" className="primary" disabled={!isMathReady() || invalid || trimmed === ''} onClick={submit}>
            {isEdit ? 'Salvar' : 'Inserir'}
          </button>
        </div>
      </div>
    </div>
  );
}
