"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { FocusArea } from "@/lib/supabase/types";

export default function FocusAreasClient({
  goalieId,
  initialFocusAreas,
}: {
  goalieId: string;
  initialFocusAreas: FocusArea[];
}) {
  const supabase = createClient();
  const [focusAreas, setFocusAreas] = useState(initialFocusAreas);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const active = focusAreas.filter((f) => f.status === "active");
  const done = focusAreas.filter((f) => f.status === "done");

  async function addFocusArea(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    const { data, error: insertError } = await supabase
      .from("focus_areas")
      .insert({ goalie_id: goalieId, text: text.trim() })
      .select("*")
      .single();
    if (insertError) {
      setError(insertError.message);
      return;
    }
    setFocusAreas((prev) => [data as FocusArea, ...prev]);
    setText("");
  }

  async function setStatus(id: string, status: "active" | "done") {
    const { error: updateError } = await supabase.from("focus_areas").update({ status }).eq("id", id);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    setFocusAreas((prev) => prev.map((f) => (f.id === id ? { ...f, status } : f)));
  }

  return (
    <div className="card space-y-3">
      <h2 className="font-semibold">Fokusområden</h2>
      {error && <p className="text-sm text-danger">{error}</p>}

      {active.length === 0 ? (
        <p className="text-muted text-sm">Inga aktuella fokusområden.</p>
      ) : (
        <ul className="space-y-2">
          {active.map((f) => (
            <li key={f.id} className="flex items-center justify-between gap-2 bg-surface-raised rounded-lg px-4 py-3">
              <span className="text-sm">{f.text}</span>
              <button onClick={() => setStatus(f.id, "done")} className="btn btn-secondary text-xs px-3 py-1.5 min-h-0">
                Markera klar
              </button>
            </li>
          ))}
        </ul>
      )}

      {done.length > 0 && (
        <details>
          <summary className="text-muted text-sm cursor-pointer">Avslutade ({done.length})</summary>
          <ul className="space-y-2 mt-2">
            {done.map((f) => (
              <li key={f.id} className="flex items-center justify-between gap-2 bg-surface-raised rounded-lg px-4 py-3 opacity-60">
                <span className="text-sm line-through">{f.text}</span>
                <button onClick={() => setStatus(f.id, "active")} className="btn btn-secondary text-xs px-3 py-1.5 min-h-0">
                  Återaktivera
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      <form onSubmit={addFocusArea} className="flex gap-2">
        <input
          className="input"
          placeholder="Nytt fokusområde…"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button type="submit" className="btn btn-primary shrink-0">Lägg till</button>
      </form>
    </div>
  );
}
