import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let activeClient: SupabaseClient | null = null;
let configuredFlag = false;

const envUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const envAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

if (envUrl && envAnonKey) {
  activeClient = createClient(envUrl, envAnonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  configuredFlag = true;
}

export function getSupabaseClient(): SupabaseClient | null {
  return activeClient;
}

export function isSupabaseClientConfigured(): boolean {
  return configuredFlag;
}

export function initSupabaseClient(url: string, anonKey: string): SupabaseClient | null {
  const cleanUrl = url.trim();
  const cleanKey = anonKey.trim();
  if (!cleanUrl || !cleanKey) return null;

  if (!activeClient) {
    activeClient = createClient(cleanUrl, cleanKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
    configuredFlag = true;
  }
  return activeClient;
}
