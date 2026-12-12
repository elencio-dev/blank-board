import { useSyncExternalStore } from 'react';
import type { WorkspaceState, WorkspaceStore } from '../core/workspaces';

export function useWorkspaceState(store: WorkspaceStore): WorkspaceState {
  return useSyncExternalStore(store.subscribe, store.getState);
}
