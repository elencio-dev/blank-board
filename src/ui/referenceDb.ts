import { createMemoryStorage, type ReferenceImage, type ReferenceStorage } from '../core/reference';

const DB = 'quadro-com-formulas';
const STORE = 'reference';

/**
 * Keeps reference pictures in the browser's IndexedDB (localStorage is too small for images), one per
 * workspace. Falls back to memory, for this visit only, where IndexedDB is not available.
 */
export function createIndexedDbStorage(): ReferenceStorage {
  if (typeof indexedDB === 'undefined') return createMemoryStorage();
  let opened: Promise<IDBDatabase> | null = null;
  const open = () =>
    (opened ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DB, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    }));
  const run = async <T>(mode: IDBTransactionMode, make: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
    const db = await open();
    return new Promise<T>((resolve, reject) => {
      const request = make(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  };
  return {
    load: async (id) => ((await run('readonly', (s) => s.get(id))) as ReferenceImage | undefined) ?? null,
    save: async (id, image) => void (await run('readwrite', (s) => s.put(image, id))),
    remove: async (id) => void (await run('readwrite', (s) => s.delete(id))),
    keys: async () => (await run('readonly', (s) => s.getAllKeys())).map(String),
  };
}
