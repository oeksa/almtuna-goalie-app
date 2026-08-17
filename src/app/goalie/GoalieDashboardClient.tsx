"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { AppUser, FocusArea, TrainingSession } from "@/lib/supabase/types";

type Props = {
  coach: AppUser | null;
  sessions: TrainingSession[];
  focusAreas: FocusArea[];
};

export default function GoalieDashboardClient({ coach, sessions, focusAreas }: Props) {
  const router = useRouter();
  const supabase = createClient();

  const [inviteCode, setInviteCode] = useState("");
  const [coachEmail, setCoachEmail] = useState("");
  const [loading, setLoading] = useState<"code" | "request" | null>(null);
  const [message, setMessage] = useState<{ type: "error" | "success"; text: string } | null>(null);

  async function handleRedeemCode(e: React.FormEvent) {
    e.preventDefault();
    setLoading("code");
    setMessage(null);
    const { error } = await supabase.rpc("redeem_invite_code", { p_code: inviteCode.trim().toUpperCase() });
    setLoading(null);
    if (error) {
      setMessage({ type: "error", text: error.message });
      return;
    }
    router.refresh();
  }

  async function handleRequestLink(e: React.FormEvent) {
    e.preventDefault();
    setLoading("request");
    setMessage(null);
    const { error } = await supabase.rpc("create_link_request", { p_coach_email: coachEmail.trim().toLowerCase() });
    setLoading(null);
    if (error) {
      setMessage({ type: "error", text: error.message });
      return;
    }
    setMessage({ type: "success", text: "Begäran skickad. Väntar på godkännande." });
    setCoachEmail("");
  }

  if (coach) {
    return (
      <main className="max-w-3xl mx-auto px-6 py-8 space-y-6">
        <section className="card space-y-1">
          <h1 className="text-xl font-semibold">Din tränare</h1>
          <p className="text-muted">{coach.name} · {coach.email}</p>
        </section>
        <Link href="/upload?record=1" className="btn btn-primary w-full">
          🎥 Filma nu
        </Link>
        <section className="card space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-lg">Träningspass</h2>
            <Link href="/library" className="btn btn-secondary text-xs px-3 py-1.5 min-h-0">
              Öppna bibliotek
            </Link>
          </div>
          {sessions.length === 0 ? (
            <p className="text-muted">Inga träningspass ännu.</p>
          ) : (
            <ul className="space-y-2">
              {sessions.map((s) => (
                <li key={s.id} className="bg-surface-raised rounded-lg px-4 py-3">
                  {s.date}{s.title ? ` – ${s.title}` : ""}
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card space-y-2">
          <h2 className="font-semibold text-lg">Fokusområden</h2>
          {focusAreas.length === 0 ? (
            <p className="text-muted">Inga aktuella fokusområden.</p>
          ) : (
            <ul className="space-y-2">
              {focusAreas.map((f) => (
                <li key={f.id} className="bg-surface-raised rounded-lg px-4 py-3">
                  {f.text}
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    );
  }

  return (
    <main className="max-w-md mx-auto px-6 py-8 space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Anslut till din tränare</h1>
        <p className="text-muted text-sm mt-1">
          Du är inte kopplad till en tränare ännu. Ange en inbjudningskod, eller
          skicka en begäran direkt.
        </p>
      </div>

      {message && (
        <p className={`text-sm ${message.type === "error" ? "text-danger" : "text-success"}`}>
          {message.text}
        </p>
      )}

      <form onSubmit={handleRedeemCode} className="card space-y-3">
        <label className="label" htmlFor="code">Inbjudningskod</label>
        <input
          id="code"
          className="input"
          value={inviteCode}
          onChange={(e) => setInviteCode(e.target.value)}
          placeholder="T.ex. AB12CD34"
          required
        />
        <button type="submit" disabled={loading === "code"} className="btn btn-primary w-full">
          {loading === "code" ? "Kopplar…" : "Använd kod"}
        </button>
      </form>

      <form onSubmit={handleRequestLink} className="card space-y-3">
        <label className="label" htmlFor="coachEmail">Tränarens e-post</label>
        <input
          id="coachEmail"
          type="email"
          className="input"
          value={coachEmail}
          onChange={(e) => setCoachEmail(e.target.value)}
          placeholder="tranare@exempel.se"
          required
        />
        <button type="submit" disabled={loading === "request"} className="btn btn-secondary w-full">
          {loading === "request" ? "Skickar…" : "Skicka kopplingsbegäran"}
        </button>
      </form>
    </main>
  );
}
