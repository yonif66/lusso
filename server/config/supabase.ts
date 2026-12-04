import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Pool } from 'pg';
import { env, IS_SUPABASE_CONFIGURED } from './env.ts';

let adminClient: SupabaseClient | null = null;
let publicAuthClient: SupabaseClient | null = null;
let pgPool: Pool | null = null;

export function getSupabaseAdmin(): SupabaseClient | null {
  if (!IS_SUPABASE_CONFIGURED) {
    return null;
  }
  if (!adminClient) {
    adminClient = createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }
  return adminClient;
}

export function getSupabasePublicAuth(): SupabaseClient | null {
  if (!env.supabaseUrl || !env.supabaseAnonKey) {
    return null;
  }
  if (!publicAuthClient) {
    publicAuthClient = createClient(env.supabaseUrl, env.supabaseAnonKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }
  return publicAuthClient;
}

export function getPgPool(): Pool | null {
  if (!env.databaseUrl) {
    return null;
  }
  if (!pgPool) {
    try {
      pgPool = new Pool({
        connectionString: env.databaseUrl,
        max: 10,
        ssl: env.databaseUrl.includes('localhost')
          ? false
          : { rejectUnauthorized: false },
      });
    } catch {
      console.warn('[AI Studio] PostgreSQL pool failed to initialize — mock active');
      pgPool = {
        query: async () => ({ rows: [] }),
        connect: async () => ({
          query: async () => ({ rows: [] }),
          release: () => {},
        }),
      } as unknown as Pool;
    }
  }
  return pgPool;
}
