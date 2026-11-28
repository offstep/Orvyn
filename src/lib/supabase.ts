import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://bxytbbepiyvimiqtxdcc.supabase.co';
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_e3cd2l-F7SlTusfe2nJkXA_be04Qugr';

if (!supabaseUrl || !supabaseKey) {
  throw new Error('Configuration Supabase manquante.');
}

export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});
