/** A picture shown under the board as a guide while redrawing it. It is not part of the drawing. */
export interface ReferenceImage {
  blob: Blob;
  /** Where it sits in the scene. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** 0.1 to 1. */
  opacity: number;
  visible: boolean;
}

/** Where reference images are kept between visits, one per workspace. Failures never reach the board. */
export interface ReferenceStorage {
  load(workspaceId: string): Promise<ReferenceImage | null>;
  save(workspaceId: string, image: ReferenceImage): Promise<void>;
  remove(workspaceId: string): Promise<void>;
  keys(): Promise<string[]>;
}

export function createMemoryStorage(): ReferenceStorage {
  const map = new Map<string, ReferenceImage>();
  return {
    load: async (id) => map.get(id) ?? null,
    save: async (id, image) => void map.set(id, image),
    remove: async (id) => void map.delete(id),
    keys: async () => [...map.keys()],
  };
}

const SAVE_DELAY = 400;

/** The reference image of the open workspace, saved a moment after each change. */
export class ReferenceStore {
  private state: ReferenceImage | null = null;
  private activeId: string | null = null;
  private listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private loads = 0;

  constructor(private readonly storage: ReferenceStorage) {}

  getState = (): ReferenceImage | null => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private emit(next: ReferenceImage | null) {
    this.state = next;
    for (const l of this.listeners) l();
  }

  set(image: ReferenceImage): void {
    this.loads++; // a load still in flight is now out of date: it must not replace this image
    this.emit({ ...image, opacity: clampOpacity(image.opacity) });
    this.scheduleSave();
  }

  update(patch: Partial<Omit<ReferenceImage, 'blob'>>): void {
    if (!this.state) return;
    const next = { ...this.state, ...patch };
    next.opacity = clampOpacity(next.opacity);
    this.emit(next);
    this.scheduleSave();
  }

  /** Shows the image of another workspace (saving the open one first). The last call wins. */
  async switchTo(id: string): Promise<void> {
    if (id === this.activeId) return;
    const previous = this.activeId && this.state ? ([this.activeId, this.state] as const) : null;
    this.clearTimer();
    this.activeId = id;
    const token = ++this.loads; // taken before any waiting, so a set() while loading makes this load stale
    this.emit(null);
    if (previous) await this.storage.save(previous[0], previous[1]).catch(() => undefined);
    const loaded = await this.storage.load(id).catch(() => null);
    if (token === this.loads) this.emit(loaded);
  }

  async remove(): Promise<void> {
    this.clearTimer();
    const id = this.activeId;
    this.emit(null);
    if (id) await this.storage.remove(id).catch(() => undefined);
  }

  /** Writes any pending change now. */
  async flush(): Promise<void> {
    this.clearTimer();
    if (this.activeId && this.state) await this.storage.save(this.activeId, this.state).catch(() => undefined);
  }

  /** Deletes the images of workspaces that were removed. */
  async prune(keep: readonly string[]): Promise<void> {
    const wanted = new Set(keep);
    for (const id of await this.storage.keys().catch(() => [])) if (!wanted.has(id)) await this.storage.remove(id).catch(() => undefined);
  }

  private scheduleSave() {
    this.clearTimer();
    this.timer = setTimeout(() => void this.flush(), SAVE_DELAY);
  }

  private clearTimer() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}

function clampOpacity(value: number): number {
  return Math.max(0.1, Math.min(1, value));
}
