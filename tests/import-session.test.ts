import { beforeEach, describe, expect, it } from 'vitest';
import { createElement } from '../src/core/elements';
import { ImportSession } from '../src/core/importSession';
import type { Recognition, Suggestion } from '../src/core/recognition';
import { createEditorStore, type EditorStore } from '../src/core/store';
import type { LinearElement, SceneElement } from '../src/core/types';

const rect = (id: string, x: number): Suggestion => ({
  id,
  element: { ...createElement('rectangle', x, 0), id, width: 100, height: 60 } as SceneElement,
  confidence: 0.95,
  source: { x, y: 0, width: 100, height: 60 },
  reasons: ['contorno 95% completo'],
  dependsOn: [],
  alternatives: ['ellipse'],
});
const arrow = (id: string, from: string, to: string, confidence = 0.8): Suggestion => ({
  id,
  element: { ...createElement('arrow', 100, 30), id, points: [[0, 0], [100, 0]], width: 100, height: 0, startBinding: { elementId: from, side: 'right' }, endBinding: { elementId: to, side: 'left' } } as LinearElement,
  confidence,
  source: { x: 100, y: 30, width: 100, height: 0 },
  reasons: ['ponta de seta'],
  dependsOn: [from, to],
});
const text = (id: string, confidence: number): Suggestion => ({
  id,
  element: { ...createElement('text', 20, 20), id, text: 'A', fontSize: 20, width: 12, height: 25 } as SceneElement,
  confidence,
  source: { x: 20, y: 20, width: 12, height: 25 },
  reasons: ['texto lido pelo OCR'],
  dependsOn: [],
});
const recognition = (suggestions: Suggestion[], warnings: string[] = []): Recognition => ({ suggestions, background: { x: 0, y: 0, width: 300, height: 100 }, warnings });

let editor: EditorStore;
let session: ImportSession;
beforeEach(() => {
  editor = createEditorStore({ measureText: () => ({ width: 10, height: 10 }), measureFormula: () => ({ width: 10, height: 10 }) });
  session = new ImportSession(editor);
});
const analyze = (r: Recognition) => session.start(async () => r);
const els = () => editor.getState().elements;

describe('ImportSession', () => {
  it('goes idle → analyzing (with progress) → review', async () => {
    expect(session.getState().phase).toBe('idle');
    const seen: string[] = [];
    session.subscribe(() => seen.push(session.getState().phase));
    await session.start(async ({ onProgress }) => {
      onProgress('texto', 0.5);
      expect(session.getState().progress).toEqual({ stage: 'texto', fraction: 0.5 });
      return recognition([rect('a', 0)], ['aviso']);
    });
    expect(seen).toContain('analyzing');
    expect(session.getState()).toMatchObject({ phase: 'review', warnings: ['aviso'] });
    expect(session.getState().suggestions).toHaveLength(1);
  });

  it('a failed analysis shows the error and leaves the board alone', async () => {
    await session.start(async () => {
      throw new Error('imagem inválida');
    });
    expect(session.getState()).toMatchObject({ phase: 'error', error: 'imagem inválida' });
    expect(els()).toEqual([]);
  });

  it('cancel stops the analysis and returns to idle', async () => {
    let signal!: AbortSignal;
    const running = session.start(({ signal: s }) => {
      signal = s;
      return new Promise<Recognition>((_, reject) => s.addEventListener('abort', () => reject(s.reason)));
    });
    session.cancel();
    await running;
    expect(signal.aborted).toBe(true);
    expect(session.getState().phase).toBe('idle');
  });

  it('accepting adds the elements in one undo step and selects them', async () => {
    await analyze(recognition([rect('a', 0), rect('b', 200), arrow('ar', 'a', 'b')]));
    session.accept(['a', 'b', 'ar']);
    expect(els().map((e) => e.id)).toEqual(['a', 'b', 'ar']);
    expect(editor.getState().selectedIds).toEqual(['a', 'b', 'ar']);
    expect(editor.getState().history.past).toHaveLength(1);
    editor.undo();
    expect(els()).toEqual([]);
  });

  it('what is accepted leaves the pending list; dismissed too; both can be told apart', async () => {
    await analyze(recognition([rect('a', 0), rect('b', 200)]));
    session.accept(['a']);
    session.dismiss(['b']);
    expect(session.pending()).toEqual([]);
    expect(session.getState().status).toEqual({ a: 'applied', b: 'dismissed' });
    session.accept(['a']); // twice does nothing
    expect(els()).toHaveLength(1);
  });

  it('an arrow accepted before its shapes loses the attachment; accepted after them it keeps it', async () => {
    await analyze(recognition([rect('a', 0), rect('b', 200), arrow('ar', 'a', 'b')]));
    session.accept(['ar']);
    expect((els()[0] as LinearElement).startBinding).toBeNull();
    session.close();
    await analyze(recognition([rect('a2', 0), rect('b2', 200), arrow('ar2', 'a2', 'b2')]));
    session.accept(['a2', 'b2']);
    session.accept(['ar2']);
    expect((els().find((e) => e.id === 'ar2') as LinearElement).startBinding?.elementId).toBe('a2');
  });

  it('only shows suggestions at or above the chosen confidence, and "accept all" respects it', async () => {
    await analyze(recognition([rect('a', 0), text('t1', 0.55), text('t2', 0.9)]));
    session.setMinConfidence(0.7);
    expect(session.pending().map((s) => s.id)).toEqual(['a', 't2']);
    session.acceptAllVisible();
    expect(els().map((e) => e.id)).toEqual(['a', 't2']);
    expect(session.getState().suggestions.find((s) => s.id === 't1')).toBeDefined(); // still there, just hidden
  });

  it('edits a text and changes a shape to its alternative before accepting', async () => {
    await analyze(recognition([rect('a', 0), text('t', 0.9)]));
    session.editText('t', 'Corrigido');
    session.changeKind('a', 'ellipse');
    session.accept(['a', 't']);
    expect(els().find((e) => e.id === 't')).toMatchObject({ text: 'Corrigido' });
    expect(els().find((e) => e.id === 'a')!.type).toBe('ellipse');
  });

  it('highlights one suggestion at a time for the overlay', async () => {
    await analyze(recognition([rect('a', 0)]));
    session.highlight('a');
    expect(session.getState().highlighted).toBe('a');
    session.highlight(null);
    expect(session.getState().highlighted).toBeNull();
  });

  it('close forgets the suggestions but keeps what was accepted', async () => {
    await analyze(recognition([rect('a', 0), rect('b', 200)]));
    session.accept(['a']);
    session.close();
    expect(session.getState()).toMatchObject({ phase: 'idle', suggestions: [] });
    expect(els().map((e) => e.id)).toEqual(['a']);
  });

  it('adds next to what is already on the board without touching it', async () => {
    editor.setElements([{ ...createElement('rectangle', 500, 500), id: 'old', width: 10, height: 10 } as SceneElement]);
    await analyze(recognition([rect('a', 0)]));
    session.accept(['a']);
    expect(els().map((e) => e.id)).toEqual(['old', 'a']);
  });
});

describe('realigning what was accepted with the picture', () => {
  it('puts accepted elements back where they were read, bound arrows follow, in one undo step', async () => {
    await analyze(recognition([rect('a', 0), rect('b', 300), arrow('ar', 'a', 'b')]));
    session.acceptAllVisible();
    expect(session.misplaced()).toBe(0);
    editor.update(['a'], (e) => ({ ...e, x: e.x + 500, y: e.y + 200 }));
    editor.update(['b'], (e) => ({ ...e, x: e.x - 40 }));
    expect(session.misplaced()).toBe(3); // the arrow followed its boxes
    const steps = editor.getState().history.past.length;
    session.realign();
    expect(els().find((e) => e.id === 'a')).toMatchObject({ x: 0, y: 0 });
    expect(els().find((e) => e.id === 'b')).toMatchObject({ x: 300, y: 0 });
    expect(session.misplaced()).toBe(0);
    expect(editor.getState().history.past.length).toBe(steps + 1);
    editor.undo();
    expect(els().find((e) => e.id === 'a')).toMatchObject({ x: 500, y: 200 });
  });

  it('leaves alone what was deleted, what was not accepted, and what was drawn by hand', async () => {
    await analyze(recognition([rect('a', 0), rect('b', 300)]));
    editor.setElements([{ ...createElement('rectangle', 50, 50), id: 'mine', width: 10, height: 10 } as SceneElement]);
    session.accept(['a']);
    editor.update(['a'], (e) => ({ ...e, x: 99 }));
    editor.update(['mine'], (e) => ({ ...e, x: 77 }));
    editor.deleteSelected(); // removes the selected: a
    expect(session.misplaced()).toBe(0);
    session.realign();
    expect(els().find((e) => e.id === 'mine')).toMatchObject({ x: 77 });
    expect(els().find((e) => e.id === 'b')).toBeUndefined();
  });

  it('nothing to do records nothing, and a new analysis forgets the old places', async () => {
    await analyze(recognition([rect('a', 0)]));
    session.acceptAllVisible();
    const steps = editor.getState().history.past.length;
    session.realign();
    expect(editor.getState().history.past.length).toBe(steps);
    await analyze(recognition([rect('c', 0)]));
    expect(session.misplaced()).toBe(0);
  });

  it('still works after the review is closed', async () => {
    await analyze(recognition([rect('a', 0)]));
    session.acceptAllVisible();
    session.close();
    editor.update(['a'], (e) => ({ ...e, x: 400 }));
    expect(session.misplaced()).toBe(1);
  });
});

describe('moving the extraction aside to compare', () => {
  it('shifts what was accepted by the offset, as one undo step, and back', async () => {
    await analyze(recognition([rect('a', 0), rect('b', 300), arrow('ar', 'a', 'b')]));
    session.acceptAllVisible();
    const steps = editor.getState().history.past.length;
    session.setOffset(1000);
    expect(els().find((e) => e.id === 'a')).toMatchObject({ x: 1000, y: 0 });
    expect(els().find((e) => e.id === 'b')).toMatchObject({ x: 1300, y: 0 });
    expect(session.getState().offset).toBe(1000);
    expect(session.misplaced()).toBe(0);
    expect(editor.getState().history.past.length).toBe(steps + 1);
    session.setOffset(0);
    expect(els().find((e) => e.id === 'a')).toMatchObject({ x: 0 });
    expect(session.misplaced()).toBe(0);
  });

  it('what is accepted while aside lands aside, and realigning keeps it aside', async () => {
    await analyze(recognition([rect('a', 0), rect('b', 300)]));
    session.setOffset(800);
    session.accept(['a']);
    expect(els().find((e) => e.id === 'a')).toMatchObject({ x: 800 });
    expect(session.misplaced()).toBe(0);
    editor.update(['a'], (e) => ({ ...e, x: 5 }));
    expect(session.misplaced()).toBe(1);
    session.realign();
    expect(els().find((e) => e.id === 'a')).toMatchObject({ x: 800 });
    session.setOffset(0);
    expect(els().find((e) => e.id === 'a')).toMatchObject({ x: 0 });
  });

  it('only moves what came from the picture, and does nothing when nothing changes', async () => {
    await analyze(recognition([rect('a', 0)]));
    editor.setElements([{ ...createElement('rectangle', 50, 50), id: 'mine', width: 10, height: 10 } as SceneElement]);
    session.accept(['a']);
    const steps = editor.getState().history.past.length;
    session.setOffset(500);
    expect(els().find((e) => e.id === 'mine')).toMatchObject({ x: 50 });
    session.setOffset(500);
    expect(editor.getState().history.past.length).toBe(steps + 1);
  });

  it('a new analysis starts over the picture again', async () => {
    await analyze(recognition([rect('a', 0)]));
    session.setOffset(500);
    await analyze(recognition([rect('c', 0)]));
    expect(session.getState().offset).toBe(0);
  });
});
