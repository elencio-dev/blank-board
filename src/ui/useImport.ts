import { useEffect, useState, useSyncExternalStore } from 'react';
import type { ImportSession, ImportState } from '../core/importSession';
import type { ReferenceImage, ReferenceStore } from '../core/reference';

export function useImportState(session: ImportSession): ImportState {
  return useSyncExternalStore(session.subscribe, session.getState);
}

export function useReferenceState(reference: ReferenceStore): ReferenceImage | null {
  return useSyncExternalStore(reference.subscribe, reference.getState);
}

/** A URL for showing a Blob in an <image>, released when the Blob changes or the component goes away. */
export function useObjectUrl(blob: Blob | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob || typeof URL.createObjectURL !== 'function') {
      setUrl(null);
      return;
    }
    const made = URL.createObjectURL(blob);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [blob]);
  return url;
}
