import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { API_CONFIG } from '../config/api';

let browserSupabase: SupabaseClient | null = null;

/**
 * Browser-safe Supabase client using only public anon credentials.
 * Returns null if VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are not set.
 */
export function getBrowserSupabaseClient(): SupabaseClient | null {
  if (!API_CONFIG.supabaseUrl || !API_CONFIG.supabaseAnonKey) {
    return null;
  }
  if (!browserSupabase) {
    browserSupabase = createClient(API_CONFIG.supabaseUrl, API_CONFIG.supabaseAnonKey, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
      },
    });
  }
  return browserSupabase;
}
