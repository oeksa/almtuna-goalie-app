import { createClient as createSupabaseClient } from "@supabase/supabase-js";

// Service-role-klient – ENDAST för användning i Route Handlers på servern.
// Kringgår RLS helt. Importera aldrig denna fil i klientkod.
export function createAdminClient() {
  return createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}
