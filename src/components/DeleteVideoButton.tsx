"use client";

import { useState } from "react";

export default function DeleteVideoButton({
  videoId,
  onDeleted,
  compact = false,
}: {
  videoId: string;
  onDeleted: () => void;
  compact?: boolean;
}) {
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDelete() {
    setDeleting(true);
    setError(null);
    const res = await fetch(`/api/videos/${videoId}`, { method: "DELETE" });
    setDeleting(false);
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setError(body.error ?? "Kunde inte radera videon");
      return;
    }
    onDeleted();
  }

  const size = compact ? "text-xs px-3 py-1.5 min-h-0" : "";

  if (confirming) {
    return (
      <span className="flex items-center gap-2">
        {error && <span className="text-xs text-danger">{error}</span>}
        <button onClick={handleDelete} disabled={deleting} className={`btn btn-danger ${size}`}>
          {deleting ? "Raderar…" : "Bekräfta radering"}
        </button>
        <button onClick={() => setConfirming(false)} className={`btn btn-secondary ${size}`}>
          Avbryt
        </button>
      </span>
    );
  }

  return (
    <button onClick={() => setConfirming(true)} className={`btn btn-danger ${size}`}>
      Radera video
    </button>
  );
}
