import { newId } from './elements';
import { hostOf, normalizeUrl, type Link } from './links';
import type { EditorStore } from './store';
import type { SceneElement } from './types';

export interface Workspace {
  id: string;
  name: string;
  /** Kept up to date only while the workspace is not the open one; use `snapshot()` for the truth. */
  elements: SceneElement[];
  links: Link[];
}

export type Tab = 'board' | 'links';

export interface WorkspaceData {
  workspaces: Workspace[];
  activeId: string;
}

export interface WorkspaceState extends WorkspaceData {
  tab: Tab;
}

export type LinkResult = { ok: true } | { ok: false; error: string };

export const DEFAULT_NAME = 'Meu quadro';
const NEW_NAME = 'Novo workspace';

const BAD_URL = 'Não é um endereço web válido. Use algo como https://exemplo.com/pagina.';
const DUPLICATE = 'Este link já está na lista.';

/** Several boards, each with its own list of study links. The editor shows the open one. */
export class WorkspaceStore {
  private state: WorkspaceState;
  private listeners = new Set<() => void>();

  constructor(private readonly editor: EditorStore, initial?: WorkspaceData) {
    const workspaces = initial && initial.workspaces.length > 0 ? initial.workspaces : [{ id: newId(), name: DEFAULT_NAME, elements: [...editor.getState().elements], links: [] }];
    const activeId = workspaces.some((w) => w.id === initial?.activeId) ? initial!.activeId : workspaces[0]!.id;
    this.state = { workspaces, activeId, tab: 'board' };
  }

  getState = (): WorkspaceState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private set(patch: Partial<WorkspaceState>): void {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  active(): Workspace {
    return this.state.workspaces.find((w) => w.id === this.state.activeId)!;
  }

  /** Everything, with the open board's drawing taken from the editor. */
  snapshot(): WorkspaceData {
    const elements = [...this.editor.getState().elements];
    return {
      activeId: this.state.activeId,
      workspaces: this.state.workspaces.map((w) => (w.id === this.state.activeId ? { ...w, elements } : w)),
    };
  }

  private open(workspaces: Workspace[], id: string): void {
    this.set({ workspaces, activeId: id });
    this.editor.load(workspaces.find((w) => w.id === id)!.elements);
  }

  switchTo(id: string): void {
    if (id === this.state.activeId || !this.state.workspaces.some((w) => w.id === id)) return;
    this.open(this.snapshot().workspaces, id);
  }

  create(name: string): string {
    const workspace: Workspace = { id: newId(), name: name.trim() || NEW_NAME, elements: [], links: [] };
    this.open([...this.snapshot().workspaces, workspace], workspace.id);
    return workspace.id;
  }

  rename(id: string, name: string): void {
    const trimmed = name.trim();
    if (trimmed === '') return;
    this.set({ workspaces: this.state.workspaces.map((w) => (w.id === id ? { ...w, name: trimmed } : w)) });
  }

  /** The last workspace cannot be removed. */
  remove(id: string): boolean {
    const { workspaces, activeId } = this.state;
    const index = workspaces.findIndex((w) => w.id === id);
    if (workspaces.length <= 1 || index < 0) return false;
    const kept = this.snapshot().workspaces.filter((w) => w.id !== id);
    if (id === activeId) this.open(kept, kept[Math.max(0, index - 1)]!.id);
    else this.set({ workspaces: kept });
    return true;
  }

  setTab(tab: Tab): void {
    if (tab !== this.state.tab) this.set({ tab });
  }

  // ----- links of the open workspace -----

  private patchActive(links: Link[]): void {
    this.set({ workspaces: this.state.workspaces.map((w) => (w.id === this.state.activeId ? { ...w, links } : w)) });
  }

  addLink(input: string, extra: { title?: string; note?: string } = {}): LinkResult {
    const url = normalizeUrl(input);
    if (!url) return { ok: false, error: BAD_URL };
    const links = this.active().links;
    if (links.some((l) => l.url === url)) return { ok: false, error: DUPLICATE };
    const link: Link = { id: newId(), url, title: extra.title?.trim() || hostOf(url), note: extra.note?.trim() ?? '' };
    this.patchActive([...links, link]);
    return { ok: true };
  }

  updateLink(id: string, patch: { title?: string; note?: string; url?: string }): LinkResult {
    const links = this.active().links;
    const current = links.find((l) => l.id === id);
    if (!current) return { ok: false, error: 'Link não encontrado.' };
    let url = current.url;
    if (patch.url !== undefined) {
      const normalized = normalizeUrl(patch.url);
      if (!normalized) return { ok: false, error: BAD_URL };
      if (links.some((l) => l.id !== id && l.url === normalized)) return { ok: false, error: DUPLICATE };
      url = normalized;
    }
    const title = patch.title !== undefined ? patch.title.trim() || hostOf(url) : current.title;
    const note = patch.note !== undefined ? patch.note.trim() : current.note;
    this.patchActive(links.map((l) => (l.id === id ? { ...l, url, title, note } : l)));
    return { ok: true };
  }

  removeLink(id: string): void {
    this.patchActive(this.active().links.filter((l) => l.id !== id));
  }
}
