import { alignElements, distributeElements, frameContents, type Align, type Axis } from './arrange';
import { detachMoved, reconcileBindings, routeArrow, sideFor } from './binding';
import { INITIAL_CAMERA, panBy, zoomAt } from './camera';
import { DEFAULT_STYLE, createElement, hasFont, isShape, newId, randomSeed } from './elements';
import { DEFAULT_CURVE, ROUND_RADIUS, anchorOf, isCurved, labelWidth } from './geometry';
import { wrapLabel } from './wrap';
import { DEFAULT_LABEL_SIZE, LINE_HEIGHT } from '../render/text';
import { MAX_LABEL } from './serialize';
import type { IconName } from './iconLibrary';

const MAX_PICTURE = 400;
const ICON_SIZE = 64;
const BADGE_SIZE = 32;
import { rotateElements } from './rotation';
import { emptyHistory, record, redo as redoHistory, undo as undoHistory, type History } from './history';
import type { Binding, Bounds, Camera, Point, SceneElement, Style, Tool } from './types';

export type Editing =
  | { kind: 'text'; id: string | null; x: number; y: number; text: string }
  | { kind: 'formula'; id: string | null; x: number; y: number; latex: string }
  /** The text inside a shape or on an arrow. (x, y) is where it sits on the board. */
  | { kind: 'label'; id: string; x: number; y: number; text: string };

export interface EditorState {
  elements: readonly SceneElement[];
  selectedIds: readonly string[];
  tool: Tool;
  camera: Camera;
  /** Defaults for new elements; also what the property panel shows with nothing selected. */
  style: Style;
  history: History;
  editing: Editing | null;
  marquee: Bounds | null;
  /** The shape an arrow end would attach to right now (highlighted while drawing). */
  bindHover: string | null;
  /** The shape under the pointer (or near it) with the Selecionar tool: it shows its arrow dots. */
  hoverId: string | null;
  /** Keep the drawing tool after each shape instead of going back to Selecionar. */
  toolLock: boolean;
  theme: 'light' | 'dark';
  grid: boolean;
}

export interface EditorDeps {
  measureText: (text: string, fontSize: number, font?: string) => { width: number; height: number };
  /** `null` when the LaTeX does not render. */
  measureFormula: (latex: string, fontSize: number) => { width: number; height: number } | null;
}

export type StylePatch = Partial<Style>;

const PASTE_OFFSET = 16;

export class EditorStore {
  private state: EditorState;
  private listeners = new Set<() => void>();
  private clipboard: SceneElement[] = [];
  private pasteCount = 0;

  constructor(private readonly deps: EditorDeps, initial?: Partial<EditorState>) {
    this.state = {
      elements: [],
      selectedIds: [],
      tool: 'select',
      camera: INITIAL_CAMERA,
      style: DEFAULT_STYLE,
      history: emptyHistory(),
      editing: null,
      marquee: null,
      bindHover: null,
      hoverId: null,
      toolLock: false,
      theme: 'light',
      grid: false,
      ...initial,
    };
  }

  getState = (): EditorState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private set(patch: Partial<EditorState>): void {
    // Arrows always agree with the shapes they are attached to, whatever changed them.
    const fixed = patch.elements ? { ...patch, elements: reconcileBindings(patch.elements) } : patch;
    this.state = { ...this.state, ...fixed };
    this.listeners.forEach((l) => l());
  }

  // ----- tools and view -----

  setTool(tool: Tool): void {
    this.set({ tool, editing: null, selectedIds: tool === 'select' ? this.state.selectedIds : [] });
  }

  setCamera(camera: Camera): void {
    this.set({ camera });
  }

  panBy(screenDelta: Point): void {
    this.set({ camera: panBy(this.state.camera, screenDelta) });
  }

  zoom(factor: number, screenPoint: Point): void {
    this.set({ camera: zoomAt(this.state.camera, factor, screenPoint) });
  }

  resetView(): void {
    this.set({ camera: INITIAL_CAMERA });
  }

  setTheme(theme: 'light' | 'dark'): void {
    this.set({ theme });
  }

  toggleGrid(): void {
    this.set({ grid: !this.state.grid });
  }

  setMarquee(marquee: Bounds | null): void {
    this.set({ marquee });
  }

  toggleToolLock(): void {
    this.set({ toolLock: !this.state.toolLock });
  }

  setHover(id: string | null): void {
    if (this.state.hoverId !== id) this.set({ hoverId: id });
  }

  setBindHover(id: string | null): void {
    if (this.state.bindHover !== id) this.set({ bindHover: id });
  }

  // ----- selection -----

  select(ids: readonly string[]): void {
    this.set({ selectedIds: ids });
  }

  selectAll(): void {
    this.set({ selectedIds: this.state.elements.map((e) => e.id), tool: 'select' });
  }

  /**
   * Moves the selection one element forwards or backwards (in drawing order), for Tab and Shift+Tab.
   * Returns false when there is nowhere to go, so the caller can let the key leave the board.
   */
  selectRelative(delta: 1 | -1): boolean {
    const { elements, selectedIds } = this.state;
    if (elements.length === 0) return false;
    const indexes = elements.flatMap((e, i) => (selectedIds.includes(e.id) ? [i] : []));
    let next: number;
    if (indexes.length === 0) next = delta === 1 ? 0 : -1;
    else next = (delta === 1 ? Math.max(...indexes) : Math.min(...indexes)) + delta;
    if (next < 0 || next >= elements.length) return false;
    this.set({ selectedIds: [elements[next]!.id], tool: 'select' });
    return true;
  }

  /** Opens the selected text or formula for editing (Enter). False when that does not apply. */
  editSelected(): boolean {
    const selected = this.getSelected();
    const el = selected.length === 1 ? selected[0]! : null;
    if (el?.type === 'text') this.startEdit({ kind: 'text', id: el.id, x: el.x, y: el.y, text: el.text });
    else if (el?.type === 'formula') this.startEdit({ kind: 'formula', id: el.id, x: el.x, y: el.y, latex: el.latex });
    else return false;
    return true;
  }

  getSelected(): SceneElement[] {
    const ids = new Set(this.state.selectedIds);
    return this.state.elements.filter((e) => ids.has(e.id));
  }

  // ----- raw element access for gestures (no history) -----

  /** Replaces the elements without touching history. Gestures call this while dragging. */
  setElements(elements: readonly SceneElement[]): void {
    this.set({ elements });
  }

  /** Remember `before` as an undo point if the elements really changed. */
  commit(before: readonly SceneElement[]): void {
    if (before === this.state.elements) return;
    this.set({ history: record(this.state.history, before) });
  }

  /** A change made in one step: applies it and records history. */
  private change(next: readonly SceneElement[], selectedIds: readonly string[] = this.state.selectedIds): void {
    const before = this.state.elements;
    this.set({ elements: next, selectedIds, history: record(this.state.history, before) });
  }

  // ----- editing the selection -----

  update(ids: readonly string[], patch: (el: SceneElement) => SceneElement): void {
    const set = new Set(ids);
    this.change(this.state.elements.map((e) => (set.has(e.id) ? patch(e) : e)));
  }

  setStyle(patch: StylePatch): void {
    const style = { ...this.state.style, ...patch };
    const selected = this.getSelected();
    if (selected.length === 0) return this.set({ style });
    const { fontSize, font, labelColor, ...visual } = patch;
    const set = new Set(selected.map((e) => e.id));
    const next = this.state.elements.map((e) => {
      if (!set.has(e.id)) return e;
      const updated = { ...e, ...visual } as SceneElement & { strokeStyle?: string };
      if (patch.strokeStyle === 'solid') delete updated.strokeStyle;
      let out: SceneElement = updated;
      if (labelColor !== undefined && 'label' in e && !!e.label) {
        const { labelColor: _old, ...bare } = out as SceneElement & { labelColor?: string };
        out = (labelColor === null ? bare : { ...bare, labelColor }) as SceneElement;
      }
      const labelled = 'label' in e && !!e.label;
      if (font !== undefined && (hasFont(e) || labelled)) {
        const { font: _gone, ...bare } = out as SceneElement & { font?: string };
        out = (font === 'sans' ? { ...bare, font: 'sans' } : bare) as SceneElement;
      }
      if (fontSize !== undefined && labelled && !hasFont(e)) out = { ...out, labelSize: fontSize } as SceneElement;
      if (fontSize !== undefined && hasFont(e)) out = { ...out, fontSize } as SceneElement;
      return (fontSize !== undefined || font !== undefined) && hasFont(e) ? this.refit(out) : out;
    });
    const before = this.state.elements;
    this.set({ style, elements: next, history: record(this.state.history, before) });
  }

  /** Re-measure text and formulas after their content or font size changed. */
  private refit(el: SceneElement): SceneElement {
    if (el.type === 'text') return { ...el, ...this.deps.measureText(el.text, el.fontSize, el.font) };
    if (el.type === 'formula') return { ...el, ...(this.deps.measureFormula(el.latex, el.fontSize) ?? {}) };
    return el;
  }

  /** Turns the selection clockwise by `delta` radians (around its common centre). */
  rotateSelected(delta: number): void {
    if (this.state.selectedIds.length === 0) return;
    const ids = new Set(this.state.selectedIds);
    this.change(detachMoved(rotateElements(this.state.elements, ids, delta), ids));
  }

  /** Applies a rearrangement to the selection as one undo step; nothing is recorded if nothing moved. */
  private arrange(make: (elements: readonly SceneElement[], ids: ReadonlySet<string>) => SceneElement[]): void {
    const ids = new Set(this.state.selectedIds);
    const before = this.state.elements;
    const moved = make(before, ids);
    if (moved.every((e, i) => e === before[i])) return;
    this.change(detachMoved(moved, ids));
  }

  alignSelected(kind: Align): void {
    this.arrange((els, ids) => alignElements(els, ids, kind));
  }

  distributeSelected(axis: Axis): void {
    this.arrange((els, ids) => distributeElements(els, ids, axis));
  }

  /** Turns the selected arrows straight, right-angled or curved, keeping what they are attached to. */
  setArrowKind(kind: 'straight' | 'elbow' | 'curve'): void {
    const ids = new Set(this.state.selectedIds);
    const before = this.state.elements;
    const next = before.map((el) => {
      if (!ids.has(el.id) || el.type !== 'arrow') return el;
      const { elbow, curve, bend, ...rest } = el;
      const current = el.elbow ? 'elbow' : isCurved(el) ? 'curve' : 'straight';
      if (current === kind) return el;
      const first = el.points[0]!;
      const last = el.points[el.points.length - 1]!;
      const shaped = kind === 'elbow' ? { ...rest, elbow: true } : kind === 'curve' ? { ...rest, curve: DEFAULT_CURVE } : rest;
      return routeArrow(shaped, [el.x + first[0], el.y + first[1]], [el.x + last[0], el.y + last[1]], { startSide: sideFor(before, el.startBinding), endSide: sideFor(before, el.endBinding) });
    });
    if (next.every((e, i) => e === before[i])) return;
    this.change(next);
  }

  /** Open (two lines) or filled (solid triangle) tips on the selected arrows. */
  setArrowTip(tip: 'open' | 'filled'): void {
    const ids = new Set(this.state.selectedIds);
    const before = this.state.elements;
    const next = before.map((el) => {
      if (!ids.has(el.id) || el.type !== 'arrow') return el;
      const { tip: current, ...rest } = el;
      if ((current ?? 'open') === tip) return el;
      return tip === 'open' ? rest : { ...rest, tip };
    });
    if (next.every((e, i) => e === before[i])) return;
    this.change(next);
  }

  /** Where the selected arrows have their heads: the end (the default), the start, both or none. */
  setArrowHeads(heads: 'end' | 'start' | 'both' | 'none'): void {
    const ids = new Set(this.state.selectedIds);
    const before = this.state.elements;
    const next = before.map((el) => {
      if (!ids.has(el.id) || el.type !== 'arrow') return el;
      const { heads: current, ...rest } = el;
      if ((current ?? 'end') === heads) return el;
      return heads === 'end' ? rest : { ...rest, heads };
    });
    if (next.every((e, i) => e === before[i])) return;
    this.change(next);
  }

  /** Rounds (or squares) the corners of the selected rectangles. */
  setCornerRadius(round: boolean): void {
    const ids = new Set(this.state.selectedIds);
    const before = this.state.elements;
    const next = before.map((el) => {
      if (!ids.has(el.id) || el.type !== 'rectangle') return el;
      if (!round) {
        if (!('radius' in el)) return el;
        const { radius, ...rest } = el;
        return rest;
      }
      return el.radius ? el : { ...el, radius: ROUND_RADIUS };
    });
    if (next.every((e, i) => e === before[i])) return;
    this.change(next);
  }

  deleteSelected(): void {
    if (this.state.selectedIds.length === 0) return;
    const set = new Set(this.state.selectedIds);
    this.change(this.state.elements.filter((e) => !set.has(e.id)), []);
  }

  duplicateSelected(): void {
    const copies = this.cloneForInsert(this.withFrameContents(this.getSelected()), PASTE_OFFSET);
    if (copies.length === 0) return;
    this.change(this.addCopies(copies), copies.map((c) => c.id));
  }

  /** The selection plus whatever lies inside a selected frame, in board order. */
  private withFrameContents(selected: readonly SceneElement[]): SceneElement[] {
    const extra = frameContents(this.state.elements, selected);
    if (extra.size === 0) return [...selected];
    const chosen = new Set(selected.map((e) => e.id));
    return this.state.elements.filter((e) => chosen.has(e.id) || extra.has(e.id));
  }

  /** New elements go on top, except frames, which go to the back so they never cover what they hold. */
  private addCopies(copies: readonly SceneElement[]): SceneElement[] {
    return [...copies.filter((c) => c.type === 'frame'), ...this.state.elements, ...copies.filter((c) => c.type !== 'frame')];
  }

  copy(): void {
    this.clipboard = this.withFrameContents(this.getSelected());
    this.pasteCount = 0;
  }

  paste(): void {
    if (this.clipboard.length === 0) return;
    this.pasteCount += 1;
    const copies = this.cloneForInsert(this.clipboard, PASTE_OFFSET * this.pasteCount);
    this.change(this.addCopies(copies), copies.map((c) => c.id));
    this.set({ tool: 'select' });
  }

  private cloneForInsert(source: readonly SceneElement[], offset: number): SceneElement[] {
    const ids = new Map(source.map((e) => [e.id, newId()]));
    // A copied arrow stays attached only to shapes that were copied with it.
    const remap = (b: Binding | null | undefined): Binding | null => (b && ids.has(b.elementId) ? { ...b, elementId: ids.get(b.elementId)! } : null);
    return source.map((e) => {
      const copy = { ...e, id: ids.get(e.id)!, seed: randomSeed(), x: e.x + offset, y: e.y + offset };
      return copy.type === 'arrow' ? { ...copy, startBinding: remap(e.type === 'arrow' ? e.startBinding : null), endBinding: remap(e.type === 'arrow' ? e.endBinding : null) } : copy;
    });
  }

  nudge(dx: number, dy: number): void {
    if (this.state.selectedIds.length === 0) return;
    const ids = new Set([...this.state.selectedIds, ...frameContents(this.state.elements, this.getSelected())]);
    const moved = this.state.elements.map((e) => (ids.has(e.id) ? { ...e, x: e.x + dx, y: e.y + dy } : e));
    this.change(detachMoved(moved, ids));
  }

  reorder(where: 'front' | 'back' | 'forward' | 'backward'): void {
    const ids = new Set(this.state.selectedIds);
    if (ids.size === 0) return;
    const list = [...this.state.elements];
    if (where === 'front' || where === 'back') {
      const picked = list.filter((e) => ids.has(e.id));
      const rest = list.filter((e) => !ids.has(e.id));
      return this.change(where === 'front' ? [...rest, ...picked] : [...picked, ...rest]);
    }
    const step = where === 'forward' ? 1 : -1;
    const order = where === 'forward' ? [...list.keys()].reverse() : [...list.keys()];
    for (const i of order) {
      const j = i + step;
      if (ids.has(list[i]!.id) && j >= 0 && j < list.length && !ids.has(list[j]!.id)) {
        [list[i], list[j]] = [list[j]!, list[i]!];
      }
    }
    this.change(list);
  }

  clear(): void {
    if (this.state.elements.length === 0) return;
    this.change([], []);
  }

  /** Replaces the whole board (opening a file); history starts fresh. */
  load(elements: readonly SceneElement[]): void {
    this.set({ elements, selectedIds: [], history: emptyHistory(), editing: null, camera: INITIAL_CAMERA });
  }

  // ----- history -----

  private keepExisting(ids: readonly string[], elements: readonly SceneElement[]): string[] {
    const alive = new Set(elements.map((e) => e.id));
    return ids.filter((id) => alive.has(id));
  }

  undo(): void {
    const result = undoHistory(this.state.history, this.state.elements);
    if (!result) return;
    this.set({ ...result, selectedIds: this.keepExisting(this.state.selectedIds, result.elements), editing: null });
  }

  redo(): void {
    const result = redoHistory(this.state.history, this.state.elements);
    if (!result) return;
    this.set({ ...result, selectedIds: this.keepExisting(this.state.selectedIds, result.elements), editing: null });
  }

  // ----- text and formula editing -----

  /** Puts a picture on the board, centred at `at`, at most 400 on its long side, and selects it. */
  insertImage(src: string, width: number, height: number, at: Point): void {
    const scale = Math.min(1, MAX_PICTURE / Math.max(width, height, 1));
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));
    const base = createElement('rectangle', at[0] - w / 2, at[1] - h / 2, this.state.style);
    const el = { ...base, type: 'image', src, width: w, height: h, backgroundColor: 'transparent' } as unknown as SceneElement;
    this.change([...this.state.elements, el], [el.id]);
  }

  /** Puts text copied from elsewhere on the board as a text element, centred at `at`, and selects it. */
  insertText(raw: string, at: Point): void {
    const text = raw.trim().slice(0, 5000);
    if (text === '') return;
    const el = createElement('text', at[0], at[1], this.state.style);
    if (el.type !== 'text') return;
    const size = this.deps.measureText(text, el.fontSize, el.font);
    const made = { ...el, text, ...size, x: at[0] - size.width / 2, y: at[1] - size.height / 2 };
    this.change([...this.state.elements, made], [made.id]);
  }

  /** Puts a numbered circle (1, 2, 3…) on the board, centred at `at`, and selects it. */
  insertBadge(at: Point): void {
    const used = this.state.elements.flatMap((e) => (e.type === 'ellipse' && e.width === BADGE_SIZE && e.height === BADGE_SIZE && /^\d+$/.test(e.label ?? '') ? [Number(e.label)] : []));
    const next = Math.max(0, ...used) + 1;
    const base = createElement('ellipse', at[0] - BADGE_SIZE / 2, at[1] - BADGE_SIZE / 2, { ...this.state.style, font: 'sans' });
    const el = { ...base, width: BADGE_SIZE, height: BADGE_SIZE, strokeColor: '#5f3dc4', backgroundColor: '#d0bfff', roughness: 0, label: String(next), labelSize: 16 } as SceneElement;
    this.change([...this.state.elements, el], [el.id]);
  }

  /** Puts one of the built-in icons on the board, centred at `at`, and selects it. */
  insertIcon(name: IconName, at: Point): void {
    const base = createElement('rectangle', at[0] - ICON_SIZE / 2, at[1] - ICON_SIZE / 2, this.state.style);
    const el = { ...base, type: 'icon', name, width: ICON_SIZE, height: ICON_SIZE, backgroundColor: 'transparent' } as unknown as SceneElement;
    this.change([...this.state.elements, el], [el.id]);
  }

  /** Sets or clears the text inside a shape or on an arrow. */
  setLabel(id: string, raw: string): void {
    const el = this.state.elements.find((e) => e.id === id);
    if (!el || !(isShape(el) || el.type === 'arrow' || el.type === 'line')) return;
    const label = raw.replace(/\s+$/, '').replace(/^\s+/, '');
    if ((el.label ?? '') === label) return;
    this.update([id], (e) => {
      const { label: _old, ...rest } = e as SceneElement & { label?: string };
      if (label === '') return rest as SceneElement;
      const next = { ...rest, label: label.slice(0, MAX_LABEL) } as SceneElement;
      return this.growToFit(next);
    });
  }

  /** A shape too short for its (wrapped) label gets taller; one that is tall enough is left alone. */
  private growToFit(el: SceneElement): SceneElement {
    const max = labelWidth(el);
    const label = (el as { label?: string }).label;
    if (max === null || !label || el.type === 'frame') return el;
    const size = (el as { labelSize?: number }).labelSize ?? DEFAULT_LABEL_SIZE;
    const font = (el as { font?: string }).font;
    const rows = wrapLabel(label, max, (line) => this.deps.measureText(line, size, font).width).length;
    const need = Math.ceil(rows * size * LINE_HEIGHT) + 16;
    // A round or pointed shape holds less text per height, so it needs more room.
    const factor = el.type === 'ellipse' ? 1.35 : el.type === 'diamond' ? 1.8 : 1;
    const wanted = Math.ceil(need * factor);
    return wanted > el.height ? { ...el, y: el.y - (wanted - el.height) / 2, height: wanted } : el;
  }

  /** Moves the text of the selected arrows along them: a share of the length, between 10% and 90%. */
  setLabelAt(share: number): void {
    const at = Math.round(Math.min(0.9, Math.max(0.1, share)) * 100) / 100;
    const ids = new Set(this.state.selectedIds);
    const before = this.state.elements;
    const next = before.map((el) => {
      if (!ids.has(el.id) || (el.type !== 'arrow' && el.type !== 'line') || !el.label) return el;
      const { labelAt: current, ...rest } = el;
      if ((current ?? 0.5) === at) return el;
      return at === 0.5 ? rest : { ...rest, labelAt: at };
    });
    if (next.every((e, i) => e === before[i])) return;
    this.change(next);
  }

  /** Opens the label editor for a shape or an arrow. */
  editLabel(id: string): void {
    const el = this.state.elements.find((e) => e.id === id);
    if (!el || !(isShape(el) || el.type === 'arrow' || el.type === 'line')) return;
    const [x, y] = anchorOf(el);
    this.set({ editing: { kind: 'label', id, x, y, text: el.label ?? '' } });
  }

  commitLabel(raw: string): void {
    const editing = this.state.editing;
    if (!editing || editing.kind !== 'label') return;
    this.setLabel(editing.id, raw);
    this.set({ editing: null, tool: 'select' });
  }

  startEdit(editing: Editing): void {
    this.set({ editing });
  }

  cancelEdit(): void {
    this.set({ editing: null, tool: 'select' });
  }

  commitText(raw: string): void {
    const editing = this.state.editing;
    if (!editing || editing.kind !== 'text') return;
    const text = raw.replace(/\s+$/, '');
    const empty = text.trim() === '';
    if (editing.id) {
      const id = editing.id;
      if (empty) this.change(this.state.elements.filter((e) => e.id !== id), []);
      else this.update([id], (e) => (e.type === 'text' ? { ...e, text, ...this.deps.measureText(text, e.fontSize, e.font) } : e));
    } else if (!empty) {
      const el = createElement('text', editing.x, editing.y, this.state.style);
      if (el.type === 'text') {
        const made = { ...el, text, ...this.deps.measureText(text, el.fontSize, el.font) };
        this.change([...this.state.elements, made], [made.id]);
      }
    }
    this.set({ editing: null, tool: 'select' });
  }

  /**
   * Creates or updates a formula. Returns `false` (and keeps the editor open) when the LaTeX
   * does not render; empty input just closes the editor.
   */
  commitFormula(raw: string): boolean {
    const editing = this.state.editing;
    if (!editing || editing.kind !== 'formula') return true;
    const latex = raw.trim();
    if (latex === '') {
      if (editing.id) {
        const id = editing.id;
        this.change(this.state.elements.filter((e) => e.id !== id), []);
      }
      this.set({ editing: null, tool: 'select' });
      return true;
    }
    if (editing.id) {
      const target = this.state.elements.find((e) => e.id === editing.id);
      if (!target || target.type !== 'formula') return true;
      const size = this.deps.measureFormula(latex, target.fontSize);
      if (!size) return false;
      this.update([target.id], (e) => (e.type === 'formula' ? { ...e, latex, ...size } : e));
    } else {
      const el = createElement('formula', editing.x, editing.y, this.state.style);
      if (el.type !== 'formula') return true;
      const size = this.deps.measureFormula(latex, el.fontSize);
      if (!size) return false;
      const made = { ...el, latex, ...size };
      this.change([...this.state.elements, made], [made.id]);
    }
    this.set({ editing: null, tool: 'select' });
    return true;
  }
}

export function createEditorStore(deps: EditorDeps, initial?: Partial<EditorState>): EditorStore {
  return new EditorStore(deps, initial);
}
