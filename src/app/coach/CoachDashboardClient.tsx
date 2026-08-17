"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { AppUser, Goalie, LinkRequest } from "@/lib/supabase/types";

type Props = {
  goalies: Goalie[];
  linkRequests: LinkRequest[];
  usersById: Record<string, AppUser>;
};

export default function CoachDashboardClient({ goalies, linkRequests, usersById }: Props) {
  const router = useRouter();
  const supabase = createClient();

  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [preRegEmail, setPreRegEmail] = useState("");
  const [preRegStatus, setPreRegStatus] = useState<string | null>(null);
  const [resolving, setResolving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleGenerateCode() {
    setGenerating(true);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc("generate_invite_code");
    setGenerating(false);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    setInviteCode(data as string);
  }

  async function handlePreRegister(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setPreRegStatus(null);
    const { data: userData } = await supabase.auth.getUser();
    const { data: coachRow } = await supabase
      .from("users")
      .select("id")
      .eq("auth_id", userData.user!.id)
      .single();

    const { error: insertError } = await supabase
      .from("pending_coach_emails")
      .insert({ coach_id: coachRow!.id, email: preRegEmail.trim().toLowerCase() });

    if (insertError) {
      setError(insertError.message);
      return;
    }
    setPreRegStatus(`${preRegEmail} kopplas automatiskt när de registrerar sig.`);
    setPreRegEmail("");
  }

  async function handleResolve(requestId: string, approve: boolean) {
    setResolving(requestId);
    setError(null);
    const { error: rpcError } = await supabase.rpc("resolve_link_request", {
      p_request_id: requestId,
      p_approve: approve,
    });
    setResolving(null);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    router.refresh();
  }

  return (
    <main className="max-w-5xl mx-auto px-6 py-8 space-y-8">
      {error && <p className="text-sm text-danger">{error}</p>}

      {linkRequests.length > 0 && (
        <section className="card space-y-3">
          <h2 className="font-semibold text-lg">Väntande kopplingsbegäranden</h2>
          <ul className="space-y-2">
            {linkRequests.map((req) => (
              <li
                key={req.id}
                className="flex items-center justify-between bg-surface-raised rounded-lg px-4 py-3"
              >
                <span>{usersById[req.goalie_user_id]?.name ?? "Okänd målvakt"}</span>
                <div className="flex gap-2">
                  <button
                    className="btn btn-primary"
                    disabled={resolving === req.id}
                    onClick={() => handleResolve(req.id, true)}
                  >
                    Godkänn
                  </button>
                  <button
                    className="btn btn-secondary"
                    disabled={resolving === req.id}
                    onClick={() => handleResolve(req.id, false)}
                  >
                    Avslå
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card space-y-4">
        <h2 className="font-semibold text-lg">Mina målvakter</h2>
        {goalies.length === 0 ? (
          <p className="text-muted">Du har inga kopplade målvakter ännu.</p>
        ) : (
          <ul className="space-y-2">
            {goalies.map((g) => (
              <li
                key={g.id}
                className="flex items-center justify-between gap-2 bg-surface-raised rounded-lg px-4 py-3"
              >
                <Link
                  href={`/coach/goalies/${g.id}`}
                  className="flex-1 flex items-center justify-between hover:opacity-80 transition-opacity"
                >
                  <span>{usersById[g.user_id]?.name ?? "Okänd"}</span>
                  <span className="text-muted text-sm hidden sm:inline">{usersById[g.user_id]?.email}</span>
                </Link>
                <Link href={`/upload?goalie=${g.id}&record=1`} className="btn btn-primary text-xs px-3 py-1.5 min-h-0 shrink-0">
                  🎥 Filma
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="grid gap-6 sm:grid-cols-2">
        <div className="card space-y-3">
          <h2 className="font-semibold text-lg">Bjud in med kod</h2>
          <p className="text-muted text-sm">
            Generera en kod som målvakten anger vid registrering.
          </p>
          <button onClick={handleGenerateCode} disabled={generating} className="btn btn-primary">
            {generating ? "Genererar…" : "Ny inbjudningskod"}
          </button>
          {inviteCode && (
            <p className="font-mono text-lg bg-surface-raised rounded-lg px-4 py-3 tracking-widest text-center">
              {inviteCode}
            </p>
          )}
        </div>

        <div className="card space-y-3">
          <h2 className="font-semibold text-lg">Förhandsregistrera e-post</h2>
          <p className="text-muted text-sm">
            Anger målvakten samma e-post vid registrering kopplas de automatiskt.
          </p>
          <form onSubmit={handlePreRegister} className="flex gap-2">
            <input
              type="email"
              required
              className="input"
              placeholder="malvakt@exempel.se"
              value={preRegEmail}
              onChange={(e) => setPreRegEmail(e.target.value)}
            />
            <button type="submit" className="btn btn-primary shrink-0">
              Lägg till
            </button>
          </form>
          {preRegStatus && <p className="text-sm text-success">{preRegStatus}</p>}
        </div>
      </section>
    </main>
  );
}
