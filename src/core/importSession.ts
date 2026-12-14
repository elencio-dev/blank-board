import { changeKind, editText, elementsToApply } from './recognition/review';
import type { Recognition, Suggestion } from './recognition';
import type { EditorStore } from './store';
import type { SceneElement } from './types';

export type ImportPhase = 'idle' | 'analyzing' | 'review' | 'error';

export interface ImportState {
  phase: ImportPhase;
  progress: { stage: string; fraction: number } | null;
  suggestions: Suggestion[];
  /** What the user already decided on. */
  status: Record<string, 'applied' | 'dismissed'>;
  /** The suggestion the pointer or keyboard is on: the overlay draws its spot on the image. */
  highlighted: string | null;
  minConfidence: number;
  warnings: string[];
  error: string | null;
}

export interface AnalysisContext {
  signal: AbortSignal;
  onProgress: (stage: string, fraction: number) => void;
}

const IDLE: ImportState = { phase: 'idle', progress: null, suggestions: [], status: {}, highlighted: null, minConfidence: 0.5, warnings: [], error: null };

/**
 * Reviewing what the recogniser found: nothing reaches the board until accepted, and each accept is
 * one undo step. The recogniser itself is passed in, so this stays free of the browser.
 */
export class ImportSession {
  private state: ImportState = IDLE;
  private listeners = new Set<() => void>();
  private controller: AbortController | null = null;

  constructor(private readonly editor: EditorStore) {}

  getState = (): ImportState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private set(patch: Partial<ImportState>) {
    this.state = { ...this.state, ...patch };
    for (const l of this.listeners) l();
  }

  async start(run: (ctx: AnalysisContext) => Promise<Recognition>): Promise<void> {
    this.cancel();
    const controller = (this.controller = new AbortController());
    this.state = { ...IDLE, minConfidence: this.state.minConfidence };
    this.set({ phase: 'analyzing', progress: { stage: 'formas', fraction: 0 } });
    try {
      const result = await run({ signal: controller.signal, onProgress: (stage, fraction) => controller === this.controller && this.set({ progress: { stage, fraction } }) });
      if (controller !== this.controller) return;
      this.set({ phase: 'review', progress: null, suggestions: result.suggestions, warnings: result.warnings });
    } catch (error) {
      if (controller !== this.controller || controller.signal.aborted) return;
      this.set({ phase: 'error', progress: null, error: error instanceof Error ? error.message : 'Não foi possível analisar a imagem.' });
    }
  }

  cancel(): void {
    if (!this.controller) return;
    this.controller.abort();
    this.controller = null;
    if (this.state.phase === 'analyzing') this.set({ ...IDLE, minConfidence: this.state.minConfidence });
  }

  /** What is still waiting for a decision and passes the confidence filter. */
  pending(): Suggestion[] {
    const { suggestions, status, minConfidence } = this.state;
    return suggestions.filter((s) => !status[s.id] && s.confidence >= minConfidence);
  }

  accept(ids: readonly string[]): void {
    const chosen = new Set(ids.filter((id) => !this.state.status[id] && this.state.suggestions.some((s) => s.id === id)));
    if (chosen.size === 0) return;
    const before = this.editor.getState().elements;
    const added: SceneElement[] = elementsToApply(this.state.suggestions, chosen, before);
    this.editor.setElements([...before, ...added]);
    this.editor.commit(before);
    this.editor.select(added.map((e) => e.id));
    this.set({ status: { ...this.state.status, ...Object.fromEntries([...chosen].map((id) => [id, 'applied' as const])) } });
  }

  acceptAllVisible(): void {
    this.accept(this.pending().map((s) => s.id));
  }

  dismiss(ids: readonly string[]): void {
    const fresh = ids.filter((id) => !this.state.status[id]);
    if (fresh.length) this.set({ status: { ...this.state.status, ...Object.fromEntries(fresh.map((id) => [id, 'dismissed' as const])) } });
  }

  highlight(id: string | null): void {
    if (id !== this.state.highlighted) this.set({ highlighted: id });
  }

  setMinConfidence(value: number): void {
    this.set({ minConfidence: Math.max(0, Math.min(1, value)) });
  }

  private replace(id: string, change: (s: Suggestion) => Suggestion) {
    this.set({ suggestions: this.state.suggestions.map((s) => (s.id === id ? change(s) : s)) });
  }

  editText(id: string, text: string): void {
    this.replace(id, (s) => editText(s, text));
  }

  changeKind(id: string, kind: SceneElement['type']): void {
    this.replace(id, (s) => changeKind(s, kind));
  }

  /** Ends the review. What was accepted stays on the board. */
  close(): void {
    this.cancel();
    this.state = { ...IDLE, minConfidence: this.state.minConfidence };
    for (const l of this.listeners) l();
  }
}
