"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function NavBar({ name, role }: { name: string; role: "coach" | "goalie" }) {
  const router = useRouter();
  const supabase = createClient();

  async function handleSignOut() {
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <header className="border-b border-border">
      <div className="flex items-center justify-between px-6 py-4 max-w-5xl mx-auto">
        <Link href={role === "coach" ? "/coach" : "/goalie"} className="flex items-center gap-2">
          <span className="font-bold text-lg">Almtuna Goalie</span>
          <span className="pill bg-surface-raised text-muted border border-border">
            {role === "coach" ? "Tränare" : "Målvakt"}
          </span>
        </Link>
        <div className="flex items-center gap-4">
          <Link href={role === "coach" ? "/coach" : "/goalie"} className="btn btn-secondary">
            Dashboard
          </Link>
          <Link href="/library" className="btn btn-secondary">
            Bibliotek
          </Link>
          <Link href="/upload" className="btn btn-primary">
            Ladda upp video
          </Link>
          <span className="text-muted text-sm hidden sm:inline">{name}</span>
          <button onClick={handleSignOut} className="btn btn-secondary">
            Logga ut
          </button>
        </div>
      </div>
    </header>
  );
}
