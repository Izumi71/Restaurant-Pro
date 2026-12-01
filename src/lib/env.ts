const url = import.meta.env.VITE_SUPABASE_URL?.trim();
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();

export const isSupabaseConfigured = Boolean(
  url && anonKey && url.startsWith('https://') && anonKey.length > 20,
);

export const supabaseUrl = isSupabaseConfigured ? url! : 'https://placeholder.supabase.co';
export const supabaseAnonKey = isSupabaseConfigured ? anonKey! : 'placeholder-anon-key';
