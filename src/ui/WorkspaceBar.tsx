import { useCallback, useEffect, useRef, useState } from 'react';
import type { WorkspaceStore } from '../core/workspaces';
import { useEscape } from './useDismiss';
import { tablistKeys, useMenu } from './keyboardNav';
import { useDialog } from './useDialog';
import { useWorkspaceState } from './useWorkspaces';

type NameDialog = { mode: 'create' | 'rename'; value: string } | null;

/** Top-right: which workspace is open, and the Quadro / Links tabs. */
export function WorkspaceBar({ ws }: { ws: WorkspaceStore }) {
  const state = useWorkspaceState(ws);
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<NameDialog>(null);
  const active = ws.active();

  const closeMenu = useCallback(() => setOpen(false), []);
  useEscape(open, closeMenu);
  const menuKeys = useMenu<HTMLDivElement>(open, closeMenu);

  const remove = () => {
    setOpen(false);
    if (window.confirm(`Apagar o workspace “${active.name}” com o quadro e os links dele? Isso não pode ser desfeito.`)) ws.remove(active.id);
  };

  return (
    <div className="workspace-bar">
      <div className="workspace-switch">
        <button type="button" className="workspace-btn" aria-label={`Workspace: ${active.name}`} aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen((o) => !o)}>
          <span className="workspace-name">{active.name}</span>
          <span aria-hidden="true">▾</span>
        </button>
        {open && (
          <div className="menu workspace-menu" role="menu" {...menuKeys}>
            {state.workspaces.map((w) => (
              <button
                key={w.id}
                type="button"
                role="menuitem"
                className={w.id === state.activeId ? 'current' : undefined}
                aria-current={w.id === state.activeId ? 'true' : undefined}
                onClick={() => {
                  setOpen(false);
                  ws.switchTo(w.id);
                }}
              >
                {w.name}
              </button>
            ))}
            <hr />
            <button type="button" role="menuitem" onClick={() => { setOpen(false); setDialog({ mode: 'create', value: '' }); }}>Novo workspace…</button>
            <button type="button" role="menuitem" onClick={() => { setOpen(false); setDialog({ mode: 'rename', value: active.name }); }}>Renomear este workspace…</button>
            <button type="button" role="menuitem" className="danger" disabled={state.workspaces.length <= 1} onClick={remove}>Apagar este workspace</button>
          </div>
        )}
      </div>
      <div className="workspace-tabs" role="tablist" aria-label="Seções do workspace" onKeyDown={tablistKeys}>
        <button type="button" role="tab" id="workspace-tab-board" aria-controls="workspace-panel-board" aria-selected={state.tab === 'board'} tabIndex={state.tab === 'board' ? 0 : -1} onClick={() => ws.setTab('board')}>Quadro</button>
        <button type="button" role="tab" id="workspace-tab-links" aria-controls="workspace-panel-links" aria-selected={state.tab === 'links'} tabIndex={state.tab === 'links' ? 0 : -1} onClick={() => ws.setTab('links')}>{`Links (${active.links.length})`}</button>
      </div>
      {dialog && (
        <NameForm
          title={dialog.mode === 'create' ? 'Novo workspace' : 'Renomear workspace'}
          initial={dialog.value}
          onCancel={() => setDialog(null)}
          onSave={(name) => {
            if (dialog.mode === 'create') ws.create(name);
            else ws.rename(active.id, name);
            setDialog(null);
          }}
        />
      )}
    </div>
  );
}

function NameForm({ title, initial, onSave, onCancel }: { title: string; initial: string; onSave: (name: string) => void; onCancel: () => void }) {
  const [value, setValue] = useState(initial);
  const input = useRef<HTMLInputElement>(null);
  const dialog = useDialog<HTMLFormElement>(onCancel);
  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);
  return (
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onCancel()}>
      <form
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onSubmit={(e) => {
          e.preventDefault();
          onSave(value);
        }}
        {...dialog}
      >
        <h2>{title}</h2>
        <label className="field">
          Nome do workspace
          <input ref={input} value={value} maxLength={60} placeholder="Ex.: Modos de operação do AES" onChange={(e) => setValue(e.target.value)} />
        </label>
        <div className="actions">
          <button type="button" onClick={onCancel}>Cancelar</button>
          <button type="submit" className="primary">Salvar</button>
        </div>
      </form>
    </div>
  );
}
