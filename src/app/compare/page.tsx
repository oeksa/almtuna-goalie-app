import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getAppUser } from "@/lib/supabase/queries";
import { getSignedPlaybackUrl } from "@/lib/r2/client";
import NavBar from "@/components/NavBar";
import type { TrainingSession, Video } from "@/lib/supabase/types";

async function loadVideo(
  supabase: Awaited<ReturnType<typeof createClient>>,
  id: string | undefined
) {
  if (!id) return null;
  const { data: video } = await supabase.from("videos").select("*").eq("id", id).maybeSingle();
  if (!video) return null;
  const { data: session } = await supabase
    .from("training_sessions")
    .select("*")
    .eq("id", (video as Video).training_session_id)
    .single();
  const url = await getSignedPlaybackUrl((video as Video).r2_key);
  return { video: video as Video, session: session as TrainingSession, url };
}

export default async function ComparePage(props: PageProps<"/compare">) {
  const searchParams = await props.searchParams;
  const supabase = await createClient();
  const appUser = await getAppUser(supabase);
  if (!appUser) redirect("/login");

  const aId = typeof searchParams.a === "string" ? searchParams.a : undefined;
  const bId = typeof searchParams.b === "string" ? searchParams.b : undefined;

  const [a, b] = await Promise.all([loadVideo(supabase, aId), loadVideo(supabase, bId)]);

  return (
    <>
      <NavBar name={appUser.name} role={appUser.role} />
      <main className="max-w-5xl mx-auto px-4 py-6 space-y-4">
        <h1 className="text-xl font-semibold">Jämför videor</h1>
        <div className="grid gap-4 sm:grid-cols-2">
          <VideoPane data={a} />
          <VideoPane data={b} />
        </div>
      </main>
    </>
  );
}

function VideoPane({ data }: { data: { video: Video; session: TrainingSession; url: string } | null }) {
  if (!data) {
    return (
      <div className="card aspect-video flex items-center justify-center text-muted">
        Ingen video vald eller ingen åtkomst.
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted">
        {data.session.date}{data.session.title ? ` – ${data.session.title}` : ""}
      </p>
      <video src={data.url} controls playsInline className="w-full rounded-xl bg-black aspect-video" />
    </div>
  );
}
