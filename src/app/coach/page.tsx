import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getAppUser } from "@/lib/supabase/queries";
import NavBar from "@/components/NavBar";
import CoachDashboardClient from "./CoachDashboardClient";
import type { AppUser, Goalie, LinkRequest } from "@/lib/supabase/types";

export default async function CoachDashboard() {
  const supabase = await createClient();
  const appUser = await getAppUser(supabase);

  if (!appUser) redirect("/login");
  if (appUser.role !== "coach") redirect("/goalie");

  const [{ data: goalies }, { data: linkRequests }] = await Promise.all([
    supabase.from("goalies").select("*").eq("coach_id", appUser.id),
    supabase
      .from("link_requests")
      .select("*")
      .eq("coach_id", appUser.id)
      .eq("status", "pending"),
  ]);

  const goalieList = (goalies ?? []) as Goalie[];
  const requestList = (linkRequests ?? []) as LinkRequest[];

  const goalieUserIds = goalieList.map((g) => g.user_id);
  const requesterIds = requestList.map((r) => r.goalie_user_id);
  const allUserIds = [...new Set([...goalieUserIds, ...requesterIds])];

  const { data: relatedUsers } = allUserIds.length
    ? await supabase.from("users").select("*").in("id", allUserIds)
    : { data: [] };

  const usersById = new Map(
    ((relatedUsers ?? []) as AppUser[]).map((u) => [u.id, u])
  );

  return (
    <>
      <NavBar name={appUser.name} role="coach" />
      <CoachDashboardClient
        goalies={goalieList}
        linkRequests={requestList}
        usersById={Object.fromEntries(usersById)}
      />
    </>
  );
}
