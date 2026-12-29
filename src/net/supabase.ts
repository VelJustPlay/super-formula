import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Supabase is optional. When the two Vite environment values are missing, the
 * game stays fully playable offline and the online screens show setup help.
 */
const env = import.meta.env as unknown as { VITE_SUPABASE_URL?: string; VITE_SUPABASE_ANON_KEY?: string; VITE_SUPABASE_PUBLISHABLE_KEY?: string };
const url = (env.VITE_SUPABASE_URL ?? '').trim();
const key = (env.VITE_SUPABASE_ANON_KEY ?? env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '').trim();

export const supabaseReady = Boolean(url && key && !url.includes('YOUR_') && !key.includes('YOUR_'));

export const supabase: SupabaseClient | null = supabaseReady
  ? createClient(url, key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

/** Where Supabase sends the player after the email verification link is clicked. */
export function siteRedirectUrl(): string {
  return `${window.location.origin}${window.location.pathname}`;
}
