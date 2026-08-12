import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getAppUser } from "@/lib/supabase/queries";
import NavBar from "@/components/NavBar";
import GoalieDashboardClient from "./GoalieDashboardClient";
import type { AppUser, FocusArea, Goalie, TrainingSession } from "@/lib/supabase/types";

export default async function GoalieDashboard() {
  const supabase = await createClient();
  const appUser = await getAppUser(supabase);

  if (!appUser) redirect("/login");
  if (appUser.role !== "goalie") redirect("/coach");

  const { data: goalieRow } = await supabase
    .from("goalies")
    .select("*")
    .eq("user_id", appUser.id)
    .single();

  const goalie = goalieRow as Goalie;

  let coach: AppUser | null = null;
  if (goalie?.coach_id) {
    const { data } = await supabase
      .from("users")
      .select("*")
      .eq("id", goalie.coach_id)
      .maybeSingle();
    coach = data as AppUser | null;
  }

  let sessions: TrainingSession[] = [];
  let focusAreas: FocusArea[] = [];
  if (goalie) {
    const [{ data: sessionRows }, { data: focusRows }] = await Promise.all([
      supabase.from("training_sessions").select("*").eq("goalie_id", goalie.id).order("date", { ascending: false }),
      supabase.from("focus_areas").select("*").eq("goalie_id", goalie.id).eq("status", "active").order("created_at", { ascending: false }),
    ]);
    sessions = (sessionRows ?? []) as TrainingSession[];
    focusAreas = (focusRows ?? []) as FocusArea[];
  }

  return (
    <>
      <NavBar name={appUser.name} role="goalie" />
      <GoalieDashboardClient coach={coach} sessions={sessions} focusAreas={focusAreas} />
    </>
  );
}
