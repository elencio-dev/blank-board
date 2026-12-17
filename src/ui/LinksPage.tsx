import { useRef, useState } from 'react';
import { hostOf, matchesLink, type Link } from '../core/links';
import type { WorkspaceStore } from '../core/workspaces';
import { useWorkspaceState } from './useWorkspaces';

/** The "Links" tab: study material that goes with the diagrams of this workspace. */
export function LinksPage({ ws }: { ws: WorkspaceStore }) {
  useWorkspaceState(ws);
  const workspace = ws.active();
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const urlField = useRef<HTMLInputElement>(null);

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const result = ws.addLink(url, { title, note });
    if (!result.ok) {
      setError(result.error);
      urlField.current?.focus(); // keyboard and screen reader users land on the field to fix
      return;
    }
    setError(null);
    setUrl('');
    setTitle('');
    setNote('');
  };

  return (
    <section className="links-page" id="workspace-panel-links" role="tabpanel" aria-labelledby="workspace-tab-links">
      <div className="links-inner">
        <h2>Links de estudo</h2>
        <p className="muted">Material complementar dos diagramas do workspace “{workspace.name}”.</p>
        <form className="link-form" onSubmit={add} noValidate>
          <div className="field-group">
            <label className="field">
              Endereço do link
              <input
                ref={urlField}
                type="url"
                required
                autoComplete="off"
                spellCheck={false}
                inputMode="url"
                placeholder="https://…"
                value={url}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? 'link-url-help link-url-error' : 'link-url-help'}
                onChange={(e) => { setUrl(e.target.value); setError(null); }}
              />
            </label>
            <p id="link-url-help" className="field-help">Obrigatório. Pode digitar sem https://.</p>
            {error && <p id="link-url-error" role="alert" className="form-error">{error}</p>}
          </div>
          <label className="field">
            Título (opcional)
            <input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label className="field">
            Anotação (opcional)
            <input value={note} maxLength={300} placeholder="O que ver neste link?" onChange={(e) => setNote(e.target.value)} />
          </label>
          <button type="submit" className="primary">Adicionar link</button>
        </form>

        {workspace.links.length > 1 && (
          <input type="search" className="links-search" placeholder="Buscar por título, site ou anotação" aria-label="Buscar nos links" value={query} onChange={(e) => setQuery(e.target.value)} />
        )}
        {workspace.links.length === 0 ? (
          <p className="empty">Nenhum link ainda.</p>
        ) : workspace.links.every((l) => !matchesLink(l, query)) ? (
          <p className="empty">Nenhum link encontrado.</p>
        ) : (
          <ul className="link-list">
            {workspace.links.filter((l) => matchesLink(l, query)).map((link) => (
              <li key={link.id}>
                {editing === link.id ? (
                  <EditRow ws={ws} link={link} onDone={() => setEditing(null)} />
                ) : (
                  <>
                    <div className="link-main">
                      <a href={link.url} target="_blank" rel="noopener noreferrer">{link.title}</a>
                      <span className="host">{hostOf(link.url)}</span>
                      {link.note && <p className="note">{link.note}</p>}
                    </div>
                    <div className="link-actions">
                      <button type="button" aria-label={`Editar link ${link.title}`} onClick={() => setEditing(link.id)}>Editar</button>
                      <button type="button" className="danger" aria-label={`Remover link ${link.title}`} onClick={() => ws.removeLink(link.id)}>Remover</button>
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function EditRow({ ws, link, onDone }: { ws: WorkspaceStore; link: Link; onDone: () => void }) {
  const [title, setTitle] = useState(link.title);
  const [note, setNote] = useState(link.note);
  const [url, setUrl] = useState(link.url);
  const [error, setError] = useState<string | null>(null);
  const urlField = useRef<HTMLInputElement>(null);
  const errorId = `link-edit-error-${link.id}`;
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const result = ws.updateLink(link.id, { title, note, url });
    if (!result.ok) {
      setError(result.error);
      urlField.current?.focus();
      return;
    }
    onDone();
  };
  return (
    <form className="link-edit" onSubmit={save} noValidate>
      <label className="field">Título do link<input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} /></label>
      <div className="field-group">
        <label className="field">
          URL do link
          <input
            ref={urlField}
            type="url"
            required
            autoComplete="off"
            spellCheck={false}
            value={url}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            onChange={(e) => { setUrl(e.target.value); setError(null); }}
          />
        </label>
        {error && <p id={errorId} role="alert" className="form-error">{error}</p>}
      </div>
      <label className="field">Anotação do link<input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} /></label>
      <div className="actions">
        <button type="button" onClick={onDone}>Cancelar</button>
        <button type="submit" className="primary">Salvar link</button>
      </div>
    </form>
  );
}
