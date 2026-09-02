import { createClient } from '@supabase/supabase-js';

// Values from the Supabase console (Settings > API). The URL and anon key are
// public identifiers; the service role key never reaches this file.
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL ?? 'https://YOUR_PROJECT.supabase.co';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY ?? 'YOUR_ANON_KEY';

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: { persistSession: false }
});

export function isSupabaseConfigured() {
  return (
    !supabaseUrl.includes('YOUR_PROJECT') &&
    !supabaseAnonKey.startsWith('YOUR_')
  );
}
