import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// Public Publishable Key của dự án Supabase — chỉ dùng cho Realtime Broadcast & Presence
// (không truy cập bảng dữ liệu nhạy cảm hay service_role).
const DEFAULT_SUPABASE_URL = 'https://aklekirdkkurdqatrcyv.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY =
  'sb_publishable_4DACxr1CizLiMSbcZbce4w_lWwcWLSW';

/**
 * Chuẩn hóa Project URL của Supabase:
 * Loại bỏ hậu tố `/rest/v1`, `/realtime/v1` hoặc dấu `/` cuối nếu người dùng copy nhầm Data API URL.
 */
export function sanitizeSupabaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return DEFAULT_SUPABASE_URL;
  return trimmed
    .replace(/\/(rest|realtime|auth|storage|functions)\/v\d+\/?$/i, '')
    .replace(/\/+$/, '');
}

function readEnvValue(key: 'VITE_SUPABASE_URL' | 'VITE_SUPABASE_ANON_KEY'): string {
  const env = (import.meta as { env?: Record<string, string | undefined> }).env;
  return (env?.[key] ?? '').trim();
}

export const SUPABASE_URL = sanitizeSupabaseUrl(
  readEnvValue('VITE_SUPABASE_URL') || DEFAULT_SUPABASE_URL
);

export const SUPABASE_ANON_KEY =
  readEnvValue('VITE_SUPABASE_ANON_KEY') || DEFAULT_SUPABASE_ANON_KEY;

let cachedClient: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient {
  if (cachedClient) return cachedClient;
  cachedClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    realtime: {
      params: {
        eventsPerSecond: 20,
      },
    },
  });
  return cachedClient;
}
