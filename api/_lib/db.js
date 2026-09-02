import { createClient } from '@supabase/supabase-js';

let clientInstance = null;

// Service-role client for serverless functions. It bypasses RLS, so it must
// never be imported by anything that ships to the browser.
export function getServiceClient() {
  if (clientInstance) return clientInstance;

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    throw new Error(
      'Supabase not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.'
    );
  }

  clientInstance = createClient(url, key, {
    auth: { persistSession: false }
  });
  return clientInstance;
}
