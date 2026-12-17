import { useRef, useState } from 'react';
import { hostOf, matchesLink } from '../core/links';
import type { WorkspaceStore } from '../core/workspaces';
import { useWorkspaceState } from './useWorkspaces';

/** The study links of this workspace in a panel beside the board, so diagram and material are seen together. */
export function LinksDrawer({ ws, onClose }: { ws: WorkspaceStore; onClose: () => void }) {
  useWorkspaceState(ws);
  const links = ws.active().links;
  const [url, setUrl] = useState('');
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const shown = links.filter((l) => matchesLink(l, query));

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const result = ws.addLink(url);
    if (!result.ok) {
      setError(result.error);
      field.current?.focus();
      return;
    }
    setError(null);
    setUrl('');
  };

  return (
    <aside className="links-drawer" aria-label="Links de estudo">
      <header>
        <h2>Links de estudo</h2>
        <button type="button" className="icon-btn" aria-label="Fechar links" onClick={onClose}>×</button>
      </header>
      <form onSubmit={add} noValidate>
        <input
          ref={field}
          type="url"
          autoComplete="off"
          spellCheck={false}
          inputMode="url"
          placeholder="Colar um link e Enter"
          aria-label="Novo link"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'drawer-link-error' : undefined}
          value={url}
          onChange={(e) => { setUrl(e.target.value); setError(null); }}
        />
        {error && <p id="drawer-link-error" role="alert" className="form-error">{error}</p>}
      </form>
      {links.length > 1 && (
        <input type="search" className="links-search" placeholder="Buscar" aria-label="Buscar nos links" value={query} onChange={(e) => setQuery(e.target.value)} />
      )}
      {links.length === 0 ? (
        <p className="empty">Nenhum link ainda.</p>
      ) : shown.length === 0 ? (
        <p className="empty">Nenhum link encontrado.</p>
      ) : (
        <ul className="drawer-list">
          {shown.map((link) => (
            <li key={link.id}>
              <a href={link.url} target="_blank" rel="noopener noreferrer">{link.title}</a>
              <span className="host">{hostOf(link.url)}</span>
              {link.note && <p className="note">{link.note}</p>}
              <button type="button" className="icon-btn danger" aria-label={`Remover link ${link.title}`} onClick={() => ws.removeLink(link.id)}>×</button>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
