import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getAppUser } from "@/lib/supabase/queries";

export default async function Home() {
  const supabase = await createClient();
  const appUser = await getAppUser(supabase);

  if (appUser) {
    redirect(appUser.role === "coach" ? "/coach" : "/goalie");
  }

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-8 px-6 text-center">
      <div className="space-y-3">
        <h1 className="text-4xl font-bold tracking-tight">Almtuna Goalie</h1>
        <p className="text-muted max-w-md">
          Videoanalys och feedback för målvaktsträning – ladda upp, tagga och
          dela med dina målvakter.
        </p>
      </div>
      <div className="flex gap-4">
        <Link href="/login" className="btn btn-secondary">
          Logga in
        </Link>
        <Link href="/signup" className="btn btn-primary">
          Skapa konto
        </Link>
      </div>
    </main>
  );
}
