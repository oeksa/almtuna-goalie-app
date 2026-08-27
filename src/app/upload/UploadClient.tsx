"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import CameraRecorder from "./CameraRecorder";
import type { TrainingSession, UploadStatus, Video } from "@/lib/supabase/types";

function todayLocalDate() {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}

type GoalieOption = { goalieId: string; name: string };

type Props =
  | { role: "coach"; goalieOptions: GoalieOption[]; ownGoalieId?: never }
  | { role: "goalie"; ownGoalieId: string | null; goalieOptions?: never };

type UploadItem = {
  videoId: string;
  fileName: string;
  status: UploadStatus;
  progress: number;
  file?: File;
  error?: string;
};

export default function UploadClient(props: Props) {
  const supabase = createClient();
  const searchParams = useSearchParams();
  const requestedGoalieId = searchParams.get("goalie");
  const autoRecord = searchParams.get("record") === "1";

  const [selectedGoalieId, setSelectedGoalieId] = useState<string | null>(() => {
    if (props.role === "goalie") return props.ownGoalieId;
    const requested =
      requestedGoalieId && props.goalieOptions.some((g) => g.goalieId === requestedGoalieId)
        ? requestedGoalieId
        : null;
    return requested ?? props.goalieOptions[0]?.goalieId ?? null;
  });

  // Next.js återanvänder samma sidinstans vid navigering mellan
  // /upload?goalie=A och /upload?goalie=B (ingen remount), så useState:s
  // initialvärde ovan körs bara en gång. Utan denna synk skulle en tränare
  // som klickar "Filma" för en målvakt och sedan en annan i samma flik
  // fortsätta ladda upp till den FÖRSTA målvaktens träningspass.
  useEffect(() => {
    if (props.role !== "coach") return;
    if (requestedGoalieId && props.goalieOptions.some((g) => g.goalieId === requestedGoalieId)) {
      setSelectedGoalieId(requestedGoalieId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestedGoalieId]);
  const [sessions, setSessions] = useState<TrainingSession[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [newSessionDate, setNewSessionDate] = useState("");
  const [newSessionTitle, setNewSessionTitle] = useState("");
  const [creatingSession, setCreatingSession] = useState(false);
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [sessionVideos, setSessionVideos] = useState<Video[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedGoalieId) {
      setSessions([]);
      setSelectedSessionId(null);
      return;
    }
    let cancelled = false;

    supabase
      .from("training_sessions")
      .select("*")
      .eq("goalie_id", selectedGoalieId)
      .order("date", { ascending: false })
      .then(async ({ data }) => {
        if (cancelled) return;
        const list = (data ?? []) as TrainingSession[];
        setSessions(list);

        if (!autoRecord) {
          setSelectedSessionId(list[0]?.id ?? null);
          return;
        }

        // Snabbväg för "filma nu": återanvänd dagens pass om det finns,
        // annars skapa ett tyst så användaren slipper fylla i ett formulär.
        const today = todayLocalDate();
        const existing = list.find((s) => s.date === today);
        if (existing) {
          setSelectedSessionId(existing.id);
          return;
        }

        const { data: created } = await supabase
          .from("training_sessions")
          .insert({ goalie_id: selectedGoalieId, date: today })
          .select("*")
          .single();
        if (!cancelled && created) {
          setSessions((prev) => [created as TrainingSession, ...prev]);
          setSelectedSessionId((created as TrainingSession).id);
        }
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedGoalieId]);

  const refreshSessionVideos = useCallback(() => {
    if (!selectedSessionId) {
      setSessionVideos([]);
      return;
    }
    supabase
      .from("videos")
      .select("*")
      .eq("training_session_id", selectedSessionId)
      .order("created_at", { ascending: false })
      .then(({ data }) => setSessionVideos((data ?? []) as Video[]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSessionId]);

  useEffect(() => {
    refreshSessionVideos();
  }, [refreshSessionVideos]);

  async function handleCreateSession(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedGoalieId || !newSessionDate) return;
    setCreatingSession(true);
    setError(null);

    const { data, error: insertError } = await supabase
      .from("training_sessions")
      .insert({
        goalie_id: selectedGoalieId,
        date: newSessionDate,
        title: newSessionTitle.trim() || null,
      })
      .select("*")
      .single();

    setCreatingSession(false);

    if (insertError) {
      setError(insertError.message);
      return;
    }

    const session = data as TrainingSession;
    setSessions((prev) => [session, ...prev]);
    setSelectedSessionId(session.id);
    setNewSessionDate("");
    setNewSessionTitle("");
  }

  async function startUpload(file: File) {
    if (!selectedSessionId) {
      setError("Välj eller skapa ett träningspass först.");
      return;
    }
    setError(null);

    const res = await fetch("/api/videos/presign", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        trainingSessionId: selectedSessionId,
        fileName: file.name,
        contentType: file.type,
      }),
    });

    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setError(body.error ?? "Kunde inte förbereda uppladdning");
      return;
    }

    const { videoId, uploadUrl } = await res.json();

    setUploads((prev) => [
      { videoId, fileName: file.name, status: "uploading", progress: 0, file },
      ...prev,
    ]);

    uploadToR2(videoId, uploadUrl, file);
  }

  function formatDateTime(iso: string) {
    return new Date(iso).toLocaleString("sv-SE", { dateStyle: "short", timeStyle: "short" });
  }

  function uploadToR2(videoId: string, uploadUrl: string, file: File) {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", uploadUrl);
    xhr.setRequestHeader("Content-Type", file.type);

    xhr.upload.onprogress = (event) => {
      if (!event.lengthComputable) return;
      const progress = Math.round((event.loaded / event.total) * 100);
      setUploads((prev) =>
        prev.map((u) => (u.videoId === videoId ? { ...u, progress } : u))
      );
    };

    xhr.onload = async () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        await supabase.from("videos").update({ upload_status: "done" }).eq("id", videoId);
        setUploads((prev) =>
          prev.map((u) => (u.videoId === videoId ? { ...u, status: "done", progress: 100 } : u))
        );
        refreshSessionVideos();
      } else {
        await markFailed(videoId, `R2 svarade med status ${xhr.status}`);
      }
    };

    xhr.onerror = () => markFailed(videoId, "Nätverksfel under uppladdning");

    xhr.send(file);
  }

  async function markFailed(videoId: string, message: string) {
    await supabase.from("videos").update({ upload_status: "failed" }).eq("id", videoId);
    setUploads((prev) =>
      prev.map((u) => (u.videoId === videoId ? { ...u, status: "failed", error: message } : u))
    );
  }

  async function retryUpload(item: UploadItem) {
    if (!item.file) {
      setError("Filen finns inte längre i minnet – välj filen igen och ladda upp på nytt.");
      return;
    }
    const res = await fetch("/api/videos/presign", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ videoId: item.videoId }),
    });

    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setError(body.error ?? "Kunde inte förbereda ny uppladdning");
      return;
    }

    const { uploadUrl } = await res.json();
    setUploads((prev) =>
      prev.map((u) => (u.videoId === item.videoId ? { ...u, status: "uploading", progress: 0, error: undefined } : u))
    );
    uploadToR2(item.videoId, uploadUrl, item.file);
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) startUpload(file);
    e.target.value = "";
  }

  const goalieOptions = props.role === "coach" ? props.goalieOptions : [];
  const selectedGoalieName = goalieOptions.find((g) => g.goalieId === selectedGoalieId)?.name;

  return (
    <main className="max-w-2xl mx-auto px-6 py-8 space-y-6">
      <h1 className="text-xl font-semibold">Ladda upp video</h1>

      {error && <p className="text-sm text-danger">{error}</p>}

      {props.role === "coach" && (
        <div className="card space-y-2">
          <label className="label" htmlFor="goalie">Målvakt</label>
          {goalieOptions.length === 0 ? (
            <p className="text-muted text-sm">Du har inga kopplade målvakter ännu.</p>
          ) : (
            <select
              id="goalie"
              className="input"
              value={selectedGoalieId ?? ""}
              onChange={(e) => setSelectedGoalieId(e.target.value)}
            >
              {goalieOptions.map((g) => (
                <option key={g.goalieId} value={g.goalieId}>{g.name}</option>
              ))}
            </select>
          )}
        </div>
      )}

      {selectedGoalieId && (
        <div className="card space-y-4">
          <div>
            <label className="label" htmlFor="session">Träningspass</label>
            {sessions.length === 0 ? (
              <p className="text-muted text-sm">Inga träningspass ännu – skapa ett nedan.</p>
            ) : (
              <select
                id="session"
                className="input"
                value={selectedSessionId ?? ""}
                onChange={(e) => setSelectedSessionId(e.target.value)}
              >
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.date}{s.title ? ` – ${s.title}` : ""}
                  </option>
                ))}
              </select>
            )}
          </div>

          <form onSubmit={handleCreateSession} className="flex flex-wrap gap-2 items-end">
            <div className="flex-1 min-w-[140px]">
              <label className="label" htmlFor="newDate">Nytt pass – datum</label>
              <input
                id="newDate"
                type="date"
                className="input"
                value={newSessionDate}
                onChange={(e) => setNewSessionDate(e.target.value)}
                required
              />
            </div>
            <div className="flex-1 min-w-[140px]">
              <label className="label" htmlFor="newTitle">Titel (valfritt)</label>
              <input
                id="newTitle"
                className="input"
                value={newSessionTitle}
                onChange={(e) => setNewSessionTitle(e.target.value)}
              />
            </div>
            <button type="submit" disabled={creatingSession} className="btn btn-secondary">
              {creatingSession ? "Skapar…" : "Skapa pass"}
            </button>
          </form>
        </div>
      )}

      {selectedSessionId && (
        <div className="card space-y-3">
          <label className="label" htmlFor="file">Videofil</label>
          <input
            id="file"
            type="file"
            accept="video/*"
            onChange={handleFileChange}
            className="block w-full text-sm text-muted file:btn file:btn-primary file:mr-4"
          />
        </div>
      )}

      {selectedSessionId && <CameraRecorder onRecorded={startUpload} autoStart={autoRecord} />}

      {selectedSessionId && sessionVideos.length > 0 && (
        <div className="card space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold">Videor i detta pass</h2>
            {selectedGoalieName && (
              <span className="pill bg-accent/20 text-accent">{selectedGoalieName}</span>
            )}
          </div>
          <ul className="space-y-2">
            {sessionVideos.map((v) => (
              <li
                key={v.id}
                className="flex items-center justify-between gap-2 bg-surface-raised rounded-lg px-4 py-3"
              >
                <span className="text-sm text-muted">{formatDateTime(v.created_at)}</span>
                <div className="flex items-center gap-3">
                  <StatusPill status={v.upload_status} />
                  {v.upload_status === "done" ? (
                    <Link href={`/videos/${v.id}`} className="btn btn-secondary text-xs px-3 py-1.5 min-h-0">
                      Analysera
                    </Link>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {uploads.length > 0 && (
        <div className="card space-y-3">
          <h2 className="font-semibold">Uppladdningar</h2>
          <ul className="space-y-2">
            {uploads.map((u) => (
              <li key={u.videoId} className="bg-surface-raised rounded-lg px-4 py-3 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm truncate">{u.fileName}</span>
                  <StatusPill status={u.status} />
                </div>
                {u.status === "uploading" && (
                  <div className="h-1.5 rounded-full bg-border overflow-hidden">
                    <div
                      className="h-full bg-accent transition-all"
                      style={{ width: `${u.progress}%` }}
                    />
                  </div>
                )}
                {u.status === "failed" && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-danger">{u.error}</span>
                    <button onClick={() => retryUpload(u)} className="btn btn-secondary text-xs px-3 py-1.5 min-h-0">
                      Försök igen
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </main>
  );
}

function StatusPill({ status }: { status: UploadStatus }) {
  const styles: Record<UploadStatus, string> = {
    pending: "bg-border text-muted",
    uploading: "bg-accent/20 text-accent",
    done: "bg-success/20 text-success",
    failed: "bg-danger/20 text-danger",
  };
  const labels: Record<UploadStatus, string> = {
    pending: "Väntar",
    uploading: "Laddar upp",
    done: "Klar",
    failed: "Misslyckades",
  };
  return <span className={`pill ${styles[status]}`}>{labels[status]}</span>;
}
