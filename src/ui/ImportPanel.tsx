import type { ImportSession } from '../core/importSession';
import { describeKind } from '../core/describe';
import type { Suggestion } from '../core/recognition';
import type { ReferenceStore } from '../core/reference';
import type { EditorStore } from '../core/store';
import type { SceneElement } from '../core/types';
import type { ImportFlow, Sensitivity } from './importFlow';
import { useState } from 'react';
import { useEditorState } from './useEditor';
import { useImportState, useReferenceState } from './useImport';

const KIND_NAMES: Partial<Record<SceneElement['type'], string>> = { rectangle: 'Retângulo', ellipse: 'Elipse', diamond: 'Losango', text: 'Texto', formula: 'Fórmula' };
const pct = (n: number) => `${Math.round(n * 100)}%`;

function SuggestionItem({ s, session }: { s: Suggestion; session: ImportSession }) {
  const el = s.element;
  const label = describeKind(el);
  const content = el.type === 'text' ? el.text : el.type === 'formula' ? el.latex : null;
  return (
    <li className="suggestion" onPointerEnter={() => session.highlight(s.id)} onPointerLeave={() => session.highlight(null)} onFocus={() => session.highlight(s.id)} onBlur={() => session.highlight(null)}>
      <div className="suggestion-head">
        <strong>{label}</strong>
        <span className="muted" title="Confiança do reconhecimento">{pct(s.confidence)}</span>
      </div>
      <p className="suggestion-why">{s.reasons.join(' · ')}</p>
      {content !== null && (
        <label className="field">
          Corrigir texto
          <input value={content} onChange={(e) => session.editText(s.id, e.target.value)} />
        </label>
      )}
      {s.alternatives && s.alternatives.length > 0 && (
        <label className="field">
          Tipo
          <select value={el.type} onChange={(e) => session.changeKind(s.id, e.target.value as SceneElement['type'])}>
            {[el.type, ...s.alternatives].map((t) => (
              <option key={t} value={t}>{KIND_NAMES[t] ?? t}</option>
            ))}
          </select>
        </label>
      )}
      <div className="suggestion-actions">
        <button type="button" className="primary" aria-label={`Aceitar ${label}`} onClick={() => session.accept([s.id])}>Aceitar</button>
        <button type="button" aria-label={`Descartar ${label}`} onClick={() => session.dismiss([s.id])}>Descartar</button>
      </div>
    </li>
  );
}

export function ImportPanel({ session, reference, flow, store }: { session: ImportSession; reference: ReferenceStore; flow: ImportFlow; store: EditorStore }) {
  const state = useImportState(session);
  useEditorState(store); // moving an element on the board changes how many are out of place
  const image = useReferenceState(reference);
  const [sensitivity, setSensitivity] = useState<Sensitivity>('normal');
  if (state.phase === 'idle' && !image) return null;

  const pending = session.pending();
  const hidden = state.suggestions.filter((s) => !state.status[s.id] && s.confidence < state.minConfidence).length;
  const decided = Object.keys(state.status).length;
  const misplaced = session.misplaced();
  // Side by side: the extraction goes to the right of the picture and the view is fitted to show both.
  const compare = (pictureWidth: number) => {
    if (state.offset > 0) return session.setOffset(0);
    const gap = Math.max(40, pictureWidth * 0.06);
    session.setOffset(pictureWidth + gap);
    if (image) {
      const zoom = Math.min(1, ((window.innerWidth - (window.innerWidth > 760 ? 340 : 40)) * 0.96) / (2 * pictureWidth + gap));
      store.setCamera({ x: image.x - 30 / zoom, y: image.y - 80 / zoom, zoom });
    }
  };

  return (
    <aside className="panel import-panel" aria-label="Importar imagem" onKeyDown={(e) => {
      // Esc inside a field only leaves the field's own business alone; elsewhere it closes the review.
      if (e.key === 'Escape' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement)) session.close();
    }}>
      <div className="import-head">
        <h2>Importar imagem</h2>
        <button type="button" className="icon-btn" aria-label="Fechar importação" onClick={() => session.close()}>×</button>
      </div>

      {state.phase === 'analyzing' && (
        <div role="status" aria-live="polite" className="import-progress">
          <label>
            Analisando… {state.progress?.stage}
            <progress max={1} value={state.progress?.fraction ?? 0} />
          </label>
          <button type="button" onClick={() => session.cancel()}>Cancelar</button>
        </div>
      )}

      {state.phase === 'error' && <p role="alert" className="form-error">{state.error}</p>}

      {state.phase === 'review' && (
        <>
          {state.warnings.map((w) => (
            <p key={w} className="import-warning" role="status">{w}</p>
          ))}
          <p className="muted">
            {pending.length} para revisar{decided ? ` · ${decided} decididas` : ''}{hidden ? ` · ${hidden} escondidas pela confiança` : ''}
          </p>
          <label className="field">
            Confiança mínima: {pct(state.minConfidence)}
            <input type="range" min={0} max={100} step={5} value={Math.round(state.minConfidence * 100)} aria-label="Confiança mínima" onChange={(e) => session.setMinConfidence(Number(e.target.value) / 100)} />
          </label>
          <button type="button" className="primary" disabled={pending.length === 0} onClick={() => session.acceptAllVisible()}>
            Aceitar visíveis ({pending.length})
          </button>
          <ul className="suggestion-list" aria-label="Sugestões">
            {pending.map((s) => (
              <SuggestionItem key={s.id} s={s} session={session} />
            ))}
          </ul>
        </>
      )}

      {image && (
        <fieldset className="reference-controls">
          <legend>Imagem de referência</legend>
          <label className="check">
            <input type="checkbox" checked={image.visible} onChange={(e) => reference.update({ visible: e.target.checked })} />
            Mostrar a imagem
          </label>
          <input type="range" min={10} max={100} step={5} value={Math.round(image.opacity * 100)} aria-label="Opacidade da imagem" onChange={(e) => reference.update({ opacity: Number(e.target.value) / 100 })} />
          <label className="field">
            Sensibilidade
            <select value={sensitivity} onChange={(e) => setSensitivity(e.target.value as Sensitivity)} aria-label="Sensibilidade">
              <option value="low">Baixa (só traços escuros)</option>
              <option value="normal">Normal</option>
              <option value="high">Alta (traços fracos, mais ruído)</option>
            </select>
          </label>
          <button type="button" aria-pressed={state.offset > 0} onClick={() => compare(image.width)}>
            {state.offset > 0 ? 'Voltar a extração sobre a imagem' : 'Mover a extração para o lado'}
          </button>
          {misplaced > 0 && (
            <button type="button" onClick={() => session.realign()} title="Volta cada elemento aceito para o lugar da imagem de onde foi lido">
              Realinhar com a imagem ({misplaced})
            </button>
          )}
          <div className="row">
            <button type="button" disabled={state.phase === 'analyzing'} onClick={() => void flow.reanalyze(sensitivity)}>Reconhecer de novo</button>
            <button type="button" className="danger" onClick={() => { session.close(); void reference.remove(); }}>Remover a imagem</button>
          </div>
        </fieldset>
      )}
    </aside>
  );
}
