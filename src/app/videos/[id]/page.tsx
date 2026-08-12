import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getAppUser } from "@/lib/supabase/queries";
import { getSignedPlaybackUrl } from "@/lib/r2/client";
import NavBar from "@/components/NavBar";
import VideoAnalysisClient from "./VideoAnalysisClient";
import type {
  AppUser,
  Bookmark,
  Comment,
  Drawing,
  Goalie,
  Tag,
  TagType,
  TrainingSession,
  Video,
} from "@/lib/supabase/types";

export default async function VideoPage(props: PageProps<"/videos/[id]">) {
  const { id } = await props.params;
  const supabase = await createClient();
  const appUser = await getAppUser(supabase);
  if (!appUser) redirect("/login");

  const { data: video } = await supabase.from("videos").select("*").eq("id", id).maybeSingle();
  if (!video) notFound();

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

  const { data: goalieUser } = await supabase
    .from("users")
    .select("*")
    .eq("id", (goalie as Goalie).user_id)
    .single();

  const [{ data: tagTypes }, { data: tags }, { data: comments }, { data: bookmarks }, { data: drawings }] =
    await Promise.all([
      (goalie as Goalie).coach_id
        ? supabase.from("tag_types").select("*").eq("coach_id", (goalie as Goalie).coach_id as string)
        : Promise.resolve({ data: [] as TagType[] }),
      supabase.from("tags").select("*").eq("video_id", id).order("timestamp_seconds"),
      supabase.from("comments").select("*").eq("video_id", id).order("created_at"),
      supabase.from("bookmarks").select("*").eq("video_id", id).order("timestamp_seconds"),
      supabase.from("drawings").select("*").eq("video_id", id).order("timestamp_seconds"),
    ]);

  const videoUrl = await getSignedPlaybackUrl((video as Video).r2_key);

  return (
    <>
      <NavBar name={appUser.name} role={appUser.role} />
      <VideoAnalysisClient
        key={(video as Video).r2_key}
        appUserId={appUser.id}
        isCoach={appUser.role === "coach"}
        video={video as Video}
        videoUrl={videoUrl}
        session={session as TrainingSession}
        goalieName={(goalieUser as AppUser).name}
        tagTypes={(tagTypes ?? []) as TagType[]}
        initialTags={(tags ?? []) as Tag[]}
        initialComments={(comments ?? []) as Comment[]}
        initialBookmarks={(bookmarks ?? []) as Bookmark[]}
        initialDrawings={(drawings ?? []) as Drawing[]}
      />
    </>
  );
}
