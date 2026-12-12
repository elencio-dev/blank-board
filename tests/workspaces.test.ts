import { beforeEach, describe, expect, it } from 'vitest';
import { createElement } from '../src/core/elements';
import { normalizeUrl } from '../src/core/links';
import { loadWorkspaceData, saveWorkspaceData } from '../src/core/persist';
import { createEditorStore, type EditorStore } from '../src/core/store';
import { WorkspaceStore } from '../src/core/workspaces';

function memory() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), data };
}

let editor: EditorStore;
let ws: WorkspaceStore;

function draw() {
  editor.setElements([...editor.getState().elements, { ...createElement('rectangle', 0, 0), width: 50, height: 50 }]);
}

beforeEach(() => {
  editor = createEditorStore({ measureText: () => ({ width: 1, height: 1 }), measureFormula: () => ({ width: 1, height: 1 }) });
  ws = new WorkspaceStore(editor);
});

describe('normalizeUrl', () => {
  it('adds https when the scheme is missing and trims', () => {
    expect(normalizeUrl('  nist.gov/aes ')).toBe('https://nist.gov/aes');
    expect(normalizeUrl('http://example.com/a')).toBe('http://example.com/a');
  });
  it('refuses anything that is not a web address', () => {
    for (const bad of ['', '   ', 'javascript:alert(1)', 'data:text/html,x', 'mailto:a@b.c', 'file:///etc/passwd', 'duas palavras.com', 'semponto', 'ftp://x.com/a']) {
      expect(normalizeUrl(bad), bad).toBeNull();
    }
  });
  it('accepts localhost with a port', () => {
    expect(normalizeUrl('localhost:3000/x')).toBe('http://localhost:3000/x');
  });
});

describe('workspaces', () => {
  it('starts with one workspace that holds the current board', () => {
    draw();
    expect(ws.getState().workspaces).toHaveLength(1);
    expect(ws.getState().workspaces[0]!.name).toBe('Meu quadro');
    expect(ws.snapshot().workspaces[0]!.elements).toHaveLength(1);
  });

  it('creating one opens an empty board and keeps the other one safe', () => {
    draw();
    const first = ws.getState().activeId;
    const id = ws.create('  Modos do AES  ');
    expect(ws.getState().activeId).toBe(id);
    expect(ws.active().name).toBe('Modos do AES');
    expect(editor.getState().elements).toHaveLength(0);
    draw();
    draw();
    ws.switchTo(first);
    expect(editor.getState().elements).toHaveLength(1);
    ws.switchTo(id);
    expect(editor.getState().elements).toHaveLength(2);
  });

  it('switching does not carry undo history or selection across boards', () => {
    draw();
    editor.select([editor.getState().elements[0]!.id]);
    ws.create('B');
    expect(editor.getState().selectedIds).toHaveLength(0);
    editor.undo();
    expect(editor.getState().elements).toHaveLength(0);
  });

  it('gives a default name to an empty one and renames with trimming', () => {
    const id = ws.create('   ');
    expect(ws.active().name).toBe('Novo workspace');
    ws.rename(id, ' AES ');
    expect(ws.active().name).toBe('AES');
    ws.rename(id, '   ');
    expect(ws.active().name).toBe('AES');
  });

  it('removing the open one moves to a neighbour; the last one cannot be removed', () => {
    draw();
    const first = ws.getState().activeId;
    const second = ws.create('B');
    expect(ws.remove(second)).toBe(true);
    expect(ws.getState().activeId).toBe(first);
    expect(editor.getState().elements).toHaveLength(1);
    expect(ws.remove(first)).toBe(false);
    expect(ws.getState().workspaces).toHaveLength(1);
  });

  it('removing a workspace that is not open leaves the open board alone', () => {
    const first = ws.getState().activeId;
    const second = ws.create('B');
    draw();
    expect(ws.remove(first)).toBe(true);
    expect(ws.getState().activeId).toBe(second);
    expect(editor.getState().elements).toHaveLength(1);
  });
});

describe('links', () => {
  it('adds a link to the open workspace, with the site as default title', () => {
    const r = ws.addLink('csrc.nist.gov/pubs/sp/800/38/a/final');
    expect(r).toEqual({ ok: true });
    expect(ws.active().links).toHaveLength(1);
    expect(ws.active().links[0]).toMatchObject({ url: 'https://csrc.nist.gov/pubs/sp/800/38/a/final', title: 'csrc.nist.gov', note: '' });
  });

  it('keeps title and note when given', () => {
    ws.addLink('https://nist.gov/x', { title: 'NIST SP 800-38A', note: 'ECB, CBC, CFB, OFB, CTR' });
    expect(ws.active().links[0]).toMatchObject({ title: 'NIST SP 800-38A', note: 'ECB, CBC, CFB, OFB, CTR' });
  });

  it('refuses invalid and repeated addresses with a reason', () => {
    expect(ws.addLink('javascript:alert(1)')).toEqual({ ok: false, error: expect.stringContaining('endereço') });
    expect(ws.addLink('')).toMatchObject({ ok: false });
    ws.addLink('https://a.com/x');
    expect(ws.addLink('a.com/x')).toEqual({ ok: false, error: expect.stringContaining('já') });
    expect(ws.active().links).toHaveLength(1);
  });

  it('each workspace has its own links', () => {
    ws.addLink('a.com');
    ws.create('B');
    expect(ws.active().links).toHaveLength(0);
    ws.addLink('b.com');
    expect(ws.snapshot().workspaces.map((w) => w.links.length)).toEqual([1, 1]);
  });

  it('edits and removes links', () => {
    ws.addLink('a.com');
    const id = ws.active().links[0]!.id;
    expect(ws.updateLink(id, { title: ' Novo ', note: 'n', url: 'b.com' })).toEqual({ ok: true });
    expect(ws.active().links[0]).toMatchObject({ title: 'Novo', note: 'n', url: 'https://b.com/' });
    expect(ws.updateLink(id, { url: 'javascript:1' })).toMatchObject({ ok: false });
    ws.removeLink(id);
    expect(ws.active().links).toHaveLength(0);
  });

  it('switches between the board and the links tab', () => {
    expect(ws.getState().tab).toBe('board');
    ws.setTab('links');
    expect(ws.getState().tab).toBe('links');
  });
});

describe('saving', () => {
  it('round-trips workspaces, links, the open one and the theme', () => {
    draw();
    ws.addLink('a.com', { title: 'A' });
    ws.create('AES');
    draw();
    draw();
    ws.addLink('b.com');
    const storage = memory();
    saveWorkspaceData(ws.snapshot(), 'dark', storage);
    const loaded = loadWorkspaceData(storage)!;
    expect(loaded.theme).toBe('dark');
    expect(loaded.activeId).toBe(ws.getState().activeId);
    expect(loaded.workspaces.map((w) => [w.name, w.elements.length, w.links.length])).toEqual([['Meu quadro', 1, 1], ['AES', 2, 1]]);
  });

  it('opens a restored session on the board of the open workspace', () => {
    draw();
    ws.create('AES');
    draw();
    draw();
    const storage = memory();
    saveWorkspaceData(ws.snapshot(), 'light', storage);
    const loaded = loadWorkspaceData(storage)!;
    const e2 = createEditorStore({ measureText: () => ({ width: 1, height: 1 }), measureFormula: () => ({ width: 1, height: 1 }) }, { elements: loaded.workspaces[1]!.elements });
    const ws2 = new WorkspaceStore(e2, loaded);
    expect(ws2.active().name).toBe('AES');
    ws2.switchTo(loaded.workspaces[0]!.id);
    expect(e2.getState().elements).toHaveLength(1);
  });

  it('brings an old single-board save into a first workspace', () => {
    const storage = memory();
    const scene = JSON.stringify({ type: 'quadro-com-formulas', version: 1, elements: [{ ...createElement('rectangle', 0, 0), width: 5, height: 5 }] });
    storage.setItem('quadro-com-formulas:v1', JSON.stringify({ scene, theme: 'dark' }));
    const loaded = loadWorkspaceData(storage)!;
    expect(loaded.theme).toBe('dark');
    expect(loaded.workspaces).toHaveLength(1);
    expect(loaded.workspaces[0]).toMatchObject({ name: 'Meu quadro', links: [] });
    expect(loaded.workspaces[0]!.elements).toHaveLength(1);
  });

  it('ignores damaged data, drops broken links and falls back to the first workspace', () => {
    const storage = memory();
    expect(loadWorkspaceData(storage)).toBeNull();
    storage.setItem('quadro-com-formulas:v2', '{nope');
    expect(loadWorkspaceData(storage)).toBeNull();
    storage.setItem(
      'quadro-com-formulas:v2',
      JSON.stringify({
        theme: 'light',
        activeId: 'missing',
        workspaces: [{ id: 'w1', name: 'X', scene: '', links: [{ id: 'l1', title: 'ok', url: 'https://a.com/', note: '' }, { id: 'l2', title: 'bad', url: 'javascript:alert(1)', note: '' }, 5] }],
      }),
    );
    const loaded = loadWorkspaceData(storage)!;
    expect(loaded.activeId).toBe('w1');
    expect(loaded.workspaces[0]!.links.map((l) => l.id)).toEqual(['l1']);
    expect(loaded.workspaces[0]!.elements).toEqual([]);
  });
});
