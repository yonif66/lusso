import path from 'node:path';
import { IS_SUPABASE_CONFIGURED } from '../config/env.ts';
import { LocalDevelopmentStore } from './localStore.ts';
import { SupabaseDataStore } from './supabaseStore.ts';
import type { DatabaseStore } from './types.ts';

let activeStore: DatabaseStore | null = null;

export function getStore(): DatabaseStore {
  if (!activeStore) {
    activeStore = IS_SUPABASE_CONFIGURED
      ? new SupabaseDataStore()
      : new LocalDevelopmentStore({
          autoSeedDemo: process.env.NODE_ENV !== 'test',
          persistenceFilePath: path.resolve(process.cwd(), '.local-dev-store.json'),
        });
  }
  return activeStore;
}

export function setStoreForTesting(store: DatabaseStore | null): void {
  activeStore = store;
}
