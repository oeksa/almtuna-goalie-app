import type { SupabaseClient } from "@supabase/supabase-js";
import type { AppUser } from "./types";

// Slår upp public.users-raden för den inloggade auth-användaren.
// Returnerar null om ingen session finns eller raden ännu inte hunnit skapas.
export async function getAppUser(
  supabase: SupabaseClient
): Promise<AppUser | null> {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) return null;

  const { data } = await supabase
    .from("users")
    .select("*")
    .eq("auth_id", authData.user.id)
    .maybeSingle();

  return (data as AppUser | null) ?? null;
}
