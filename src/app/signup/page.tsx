"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { UserRole } from "@/lib/supabase/types";

export default function SignupPage() {
  const router = useRouter();
  const supabase = createClient();

  const [role, setRole] = useState<UserRole>("goalie");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkEmail, setCheckEmail] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const { data, error: signUpError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback`,
        data: {
          role,
          name,
          ...(role === "goalie" && inviteCode.trim()
            ? { invite_code: inviteCode.trim().toUpperCase() }
            : {}),
        },
      },
    });

    setLoading(false);

    if (signUpError) {
      setError(signUpError.message);
      return;
    }

    if (data.session) {
      router.push(role === "coach" ? "/coach" : "/goalie");
      router.refresh();
    } else {
      setCheckEmail(true);
    }
  }

  if (checkEmail) {
    return (
      <main className="flex flex-1 items-center justify-center px-6">
        <div className="card max-w-md text-center space-y-2">
          <h1 className="text-xl font-semibold">Kolla din inkorg</h1>
          <p className="text-muted">
            Vi har skickat ett bekräftelsemail till <strong>{email}</strong>.
            Klicka på länken för att aktivera kontot.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="flex flex-1 items-center justify-center px-6 py-12">
      <form onSubmit={handleSubmit} className="card w-full max-w-md space-y-5">
        <div>
          <h1 className="text-2xl font-bold">Skapa konto</h1>
          <p className="text-muted text-sm mt-1">Almtuna Goalie</p>
        </div>

        <div>
          <span className="label">Jag är</span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setRole("goalie")}
              className={`btn flex-1 ${role === "goalie" ? "btn-primary" : "btn-secondary"}`}
            >
              Målvakt
            </button>
            <button
              type="button"
              onClick={() => setRole("coach")}
              className={`btn flex-1 ${role === "coach" ? "btn-primary" : "btn-secondary"}`}
            >
              Tränare
            </button>
          </div>
        </div>

        <div>
          <label className="label" htmlFor="name">Namn</label>
          <input
            id="name"
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </div>

        <div>
          <label className="label" htmlFor="email">E-post</label>
          <input
            id="email"
            type="email"
            className="input"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>

        <div>
          <label className="label" htmlFor="password">Lösenord</label>
          <input
            id="password"
            type="password"
            className="input"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={6}
            required
          />
        </div>

        {role === "goalie" && (
          <div>
            <label className="label" htmlFor="inviteCode">
              Inbjudningskod från din tränare (valfritt nu)
            </label>
            <input
              id="inviteCode"
              className="input"
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value)}
              placeholder="T.ex. AB12CD34"
            />
            <p className="text-xs text-muted mt-1">
              Har du ingen kod? Du kan koppla dig till din tränare efter att
              du loggat in.
            </p>
          </div>
        )}

        {error && <p className="text-sm text-danger">{error}</p>}

        <button type="submit" disabled={loading} className="btn btn-primary w-full">
          {loading ? "Skapar konto…" : "Skapa konto"}
        </button>

        <p className="text-sm text-muted text-center">
          Har du redan ett konto?{" "}
          <Link href="/login" className="text-accent underline">
            Logga in
          </Link>
        </p>
      </form>
    </main>
  );
}
