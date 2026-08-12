import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getAppUser } from "@/lib/supabase/queries";
import NavBar from "@/components/NavBar";
import LibraryClient from "./LibraryClient";
import type { AppUser, Goalie, Tag, TagType, TrainingSession, Video } from "@/lib/supabase/types";

export default async function LibraryPage(props: PageProps<"/library">) {
  const searchParams = await props.searchParams;
  const supabase = await createClient();
  const appUser = await getAppUser(supabase);
  if (!appUser) redirect("/login");

  let goalieOptions: { goalieId: string; name: string }[] = [];
  let targetGoalieId: string | null = null;
  let coachId: string | null = null;

  if (appUser.role === "coach") {
    const { data: goalies } = await supabase.from("goalies").select("*").eq("coach_id", appUser.id);
    const goalieList = (goalies ?? []) as Goalie[];
    const userIds = goalieList.map((g) => g.user_id);
    const { data: goalieUsers } = userIds.length
      ? await supabase.from("users").select("*").in("id", userIds)
      : { data: [] };
    const usersById = new Map(((goalieUsers ?? []) as AppUser[]).map((u) => [u.id, u]));
    goalieOptions = goalieList.map((g) => ({ goalieId: g.id, name: usersById.get(g.user_id)?.name ?? "Okänd" }));

    const requested = typeof searchParams.goalie === "string" ? searchParams.goalie : undefined;
    targetGoalieId = requested && goalieList.some((g) => g.id === requested) ? requested : goalieList[0]?.id ?? null;
    coachId = appUser.id;
  } else {
    const { data: goalieRow } = await supabase.from("goalies").select("*").eq("user_id", appUser.id).single();
    targetGoalieId = (goalieRow as Goalie)?.id ?? null;
    coachId = (goalieRow as Goalie)?.coach_id ?? null;
  }

  let sessions: TrainingSession[] = [];
  let videos: Video[] = [];
  let tags: Tag[] = [];
  let tagTypes: TagType[] = [];

  if (targetGoalieId) {
    const { data: sessionRows } = await supabase
      .from("training_sessions")
      .select("*")
      .eq("goalie_id", targetGoalieId)
      .order("date", { ascending: false });
    sessions = (sessionRows ?? []) as TrainingSession[];

    const sessionIds = sessions.map((s) => s.id);
    if (sessionIds.length) {
      const { data: videoRows } = await supabase
        .from("videos")
        .select("*")
        .in("training_session_id", sessionIds)
        .eq("upload_status", "done")
        .order("created_at", { ascending: false });
      videos = (videoRows ?? []) as Video[];

      const videoIds = videos.map((v) => v.id);
      if (videoIds.length) {
        const { data: tagRows } = await supabase.from("tags").select("*").in("video_id", videoIds);
        tags = (tagRows ?? []) as Tag[];
      }
    }

    if (coachId) {
      const { data: tagTypeRows } = await supabase.from("tag_types").select("*").eq("coach_id", coachId);
      tagTypes = (tagTypeRows ?? []) as TagType[];
    }
  }

  return (
    <>
      <NavBar name={appUser.name} role={appUser.role} />
      <LibraryClient
        role={appUser.role}
        appUserId={appUser.id}
        goalieOptions={goalieOptions}
        selectedGoalieId={targetGoalieId}
        sessions={sessions}
        videos={videos}
        tags={tags}
        tagTypes={tagTypes}
      />
    </>
  );
}
