import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getAppUser } from "@/lib/supabase/queries";
import NavBar from "@/components/NavBar";
import UploadClient from "./UploadClient";
import type { AppUser, Goalie } from "@/lib/supabase/types";

export default async function UploadPage() {
  const supabase = await createClient();
  const appUser = await getAppUser(supabase);
  if (!appUser) redirect("/login");

  if (appUser.role === "coach") {
    const { data: goalies } = await supabase
      .from("goalies")
      .select("*")
      .eq("coach_id", appUser.id);

    const goalieList = (goalies ?? []) as Goalie[];
    const goalieUserIds = goalieList.map((g) => g.user_id);
    const { data: goalieUsers } = goalieUserIds.length
      ? await supabase.from("users").select("*").in("id", goalieUserIds)
      : { data: [] };

    const usersById = new Map(((goalieUsers ?? []) as AppUser[]).map((u) => [u.id, u]));

    const goalieOptions = goalieList.map((g) => ({
      goalieId: g.id,
      name: usersById.get(g.user_id)?.name ?? "Okänd",
    }));

    return (
      <>
        <NavBar name={appUser.name} role="coach" />
        <UploadClient role="coach" goalieOptions={goalieOptions} />
      </>
    );
  }

  const { data: goalieRow } = await supabase
    .from("goalies")
    .select("*")
    .eq("user_id", appUser.id)
    .single();

  return (
    <>
      <NavBar name={appUser.name} role="goalie" />
      <UploadClient role="goalie" ownGoalieId={(goalieRow as Goalie)?.id ?? null} />
    </>
  );
}
