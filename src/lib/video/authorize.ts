import type { SupabaseClient } from "@supabase/supabase-js";
import type { AppUser, Goalie, TrainingSession, Video } from "@/lib/supabase/types";

export type VideoAuthResult =
  | { ok: true; appUser: AppUser; video: Video; goalie: Goalie }
  | { ok: false; status: number; error: string };

// Delad behörighetskontroll för åtgärder på en video (radera, klippa, m.m.):
// endast uppladdaren själv eller tränaren för målvakten som äger passet.
export async function authorizeVideoAction(
  supabase: SupabaseClient,
  videoId: string
): Promise<VideoAuthResult> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, status: 401, error: "Inte inloggad" };

  const { data: appUser } = await supabase.from("users").select("*").eq("auth_id", user.id).single();
  if (!appUser) return { ok: false, status: 404, error: "Användare hittades inte" };

  const { data: video } = await supabase.from("videos").select("*").eq("id", videoId).maybeSingle();
  if (!video) return { ok: false, status: 404, error: "Video hittades inte" };

  const { data: session } = await supabase
    .from("training_sessions")
    .select("*")
    .eq("id", (video as Video).training_session_id)
    .single();
  const { data: goalie } = await supabase
    .from("goalies")
    .select("*")
    .eq("id", (session as TrainingSession).goalie_id)
    .single();

  const authorized =
    appUser.id === (video as Video).uploaded_by ||
    (appUser.role === "coach" && (goalie as Goalie).coach_id === appUser.id);

  if (!authorized) return { ok: false, status: 403, error: "Inte behörig" };

  return { ok: true, appUser: appUser as AppUser, video: video as Video, goalie: goalie as Goalie };
}
