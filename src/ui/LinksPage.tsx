import { useState } from 'react';
import { hostOf, type Link } from '../core/links';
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

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const result = ws.addLink(url, { title, note });
    if (!result.ok) return setError(result.error);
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
        <form className="link-form" onSubmit={add}>
          <label className="field">
            Endereço do link
            <input value={url} inputMode="url" placeholder="https://…" onChange={(e) => { setUrl(e.target.value); setError(null); }} />
          </label>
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
        {error && <p role="alert" className="form-error">{error}</p>}

        {workspace.links.length === 0 ? (
          <p className="empty">Nenhum link ainda.</p>
        ) : (
          <ul className="link-list">
            {workspace.links.map((link) => (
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
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const result = ws.updateLink(link.id, { title, note, url });
    if (!result.ok) return setError(result.error);
    onDone();
  };
  return (
    <form className="link-edit" onSubmit={save}>
      <label className="field">Título do link<input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} /></label>
      <label className="field">URL do link<input value={url} onChange={(e) => { setUrl(e.target.value); setError(null); }} /></label>
      <label className="field">Anotação do link<input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} /></label>
      {error && <p role="alert" className="form-error">{error}</p>}
      <div className="actions">
        <button type="button" onClick={onDone}>Cancelar</button>
        <button type="submit" className="primary">Salvar link</button>
      </div>
    </form>
  );
}
