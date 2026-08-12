import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getAppUser } from "@/lib/supabase/queries";
import NavBar from "@/components/NavBar";
import FocusAreasClient from "./FocusAreasClient";
import type { AppUser, FocusArea, Goalie, TrainingSession } from "@/lib/supabase/types";

export default async function CoachGoalieProfilePage(props: PageProps<"/coach/goalies/[goalieId]">) {
  const { goalieId } = await props.params;
  const supabase = await createClient();
  const appUser = await getAppUser(supabase);
  if (!appUser) redirect("/login");
  if (appUser.role !== "coach") redirect("/goalie");

  const { data: goalie } = await supabase.from("goalies").select("*").eq("id", goalieId).maybeSingle();
  if (!goalie) notFound();

  const { data: goalieUser } = await supabase
    .from("users")
    .select("*")
    .eq("id", (goalie as Goalie).user_id)
    .single();

  const [{ data: sessions }, { data: focusAreas }] = await Promise.all([
    supabase.from("training_sessions").select("*").eq("goalie_id", goalieId).order("date", { ascending: false }),
    supabase.from("focus_areas").select("*").eq("goalie_id", goalieId).order("created_at", { ascending: false }),
  ]);

  return (
    <>
      <NavBar name={appUser.name} role="coach" />
      <main className="max-w-2xl mx-auto px-4 py-6 space-y-6">
        <div>
          <h1 className="text-xl font-semibold">{(goalieUser as AppUser).name}</h1>
          <p className="text-muted text-sm">{(goalieUser as AppUser).email}</p>
        </div>

        <FocusAreasClient goalieId={goalieId} initialFocusAreas={(focusAreas ?? []) as FocusArea[]} />

        <div className="card space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Träningspass</h2>
            <Link href={`/library?goalie=${goalieId}`} className="btn btn-secondary text-xs px-3 py-1.5 min-h-0">
              Öppna bibliotek
            </Link>
          </div>
          {!sessions || sessions.length === 0 ? (
            <p className="text-muted text-sm">Inga träningspass ännu.</p>
          ) : (
            <ul className="space-y-2">
              {(sessions as TrainingSession[]).map((s) => (
                <li key={s.id} className="bg-surface-raised rounded-lg px-4 py-3 flex justify-between">
                  <span>{s.date}{s.title ? ` – ${s.title}` : ""}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </main>
    </>
  );
}
