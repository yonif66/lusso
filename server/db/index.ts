import path from 'node:path';
import { env, IS_SUPABASE_CONFIGURED } from '../config/env.ts';
import { getSupabaseAdmin } from '../config/supabase.ts';
import { LocalDevelopmentStore } from './localStore.ts';
import { SupabaseDataStore } from './supabaseStore.ts';
import type { DatabaseStore } from './types.ts';

let activeStore: DatabaseStore | null = null;

function createLocalDevStore(): LocalDevelopmentStore {
  return new LocalDevelopmentStore({
    autoSeedDemo: process.env.NODE_ENV !== 'test',
    persistenceFilePath: path.resolve(process.cwd(), '.local-dev-store.json'),
  });
}

export async function initializeStoreForServer(): Promise<DatabaseStore> {
  if (activeStore) {
    return activeStore;
  }

  if (!IS_SUPABASE_CONFIGURED) {
    return getStore();
  }

  // In non-production environments (e.g., local dev or AI Studio preview), verify that
  // Supabase tables actually exist before committing to SupabaseDataStore.
  if (env.nodeEnv !== 'production') {
    const supabase = getSupabaseAdmin();
    if (supabase) {
      try {
        const [{ error: catErr }, { error: prodErr }] = await Promise.all([
          supabase.from('categories').select('id').limit(1),
          supabase
            .from('products')
            .select('id, is_price_confirmed, is_archived')
            .limit(1),
        ]);

        if (catErr || prodErr) {
          const reason = catErr?.message || prodErr?.message || 'Supabase schema check failed';
          console.warn(
            `[Lusso Pastry Server] Supabase schema is not ready (${reason}); falling back to LocalDevelopmentStore in ${env.nodeEnv} mode. Run supabase/migrations/001..012 to enable Supabase.`
          );
          activeStore = createLocalDevStore();
          return activeStore;
        }
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        console.warn(
          `[Lusso Pastry Server] Unable to reach Supabase (${reason}); falling back to LocalDevelopmentStore in ${env.nodeEnv} mode.`
        );
        activeStore = createLocalDevStore();
        return activeStore;
      }
    }
  }

  return getStore();
}

export function getStore(): DatabaseStore {
  if (!activeStore) {
    if (!IS_SUPABASE_CONFIGURED && env.nodeEnv === 'production') {
      throw new Error(
        '[Lusso Security] Refusing to start with LocalDevelopmentStore in production: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.'
      );
    }
    activeStore = IS_SUPABASE_CONFIGURED
      ? new SupabaseDataStore()
      : createLocalDevStore();
  }
  return activeStore;
}

export function setStoreForTesting(store: DatabaseStore | null): void {
  activeStore = store;
}
