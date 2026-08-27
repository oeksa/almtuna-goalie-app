"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import DeleteVideoButton from "@/components/DeleteVideoButton";
import type { Tag, TagType, TrainingSession, UserRole, Video } from "@/lib/supabase/types";

type Props = {
  role: UserRole;
  appUserId: string;
  goalieOptions: { goalieId: string; name: string }[];
  goalieNameByGoalieId: Record<string, string>;
  selectedGoalieId: string | null;
  viewAllGoalies: boolean;
  sessions: TrainingSession[];
  videos: Video[];
  tags: Tag[];
  tagTypes: TagType[];
};

export default function LibraryClient({
  role,
  appUserId,
  goalieOptions,
  goalieNameByGoalieId,
  selectedGoalieId,
  viewAllGoalies,
  sessions,
  videos: initialVideos,
  tags,
  tagTypes,
}: Props) {
  const router = useRouter();
  const [videos, setVideos] = useState(initialVideos);

  const [sessionFilter, setSessionFilter] = useState<string>("");
  const [dateFilter, setDateFilter] = useState<string>("");
  const [tagFilter, setTagFilter] = useState<string>("");
  const [selectedForCompare, setSelectedForCompare] = useState<string[]>([]);

  const sessionsById = useMemo(() => new Map(sessions.map((s) => [s.id, s])), [sessions]);
  const tagsByVideo = useMemo(() => {
    const map = new Map<string, Tag[]>();
    for (const t of tags) {
      const list = map.get(t.video_id) ?? [];
      list.push(t);
      map.set(t.video_id, list);
    }
    return map;
  }, [tags]);
  const tagLabel = (key: string) => tagTypes.find((t) => t.key === key)?.label ?? key;
  const usedTagKeys = useMemo(() => [...new Set(tags.map((t) => t.tag_type))], [tags]);
  const selectedGoalieName = goalieOptions.find((g) => g.goalieId === selectedGoalieId)?.name;

  function goalieNameForVideo(v: Video) {
    const goalieId = sessionsById.get(v.training_session_id)?.goalie_id;
    return goalieId ? goalieNameByGoalieId[goalieId] : undefined;
  }

  const filteredVideos = videos.filter((v) => {
    if (sessionFilter && v.training_session_id !== sessionFilter) return false;
    if (dateFilter && sessionsById.get(v.training_session_id)?.date !== dateFilter) return false;
    if (tagFilter && !(tagsByVideo.get(v.id) ?? []).some((t) => t.tag_type === tagFilter)) return false;
    return true;
  });

  function toggleCompare(videoId: string) {
    setSelectedForCompare((prev) => {
      if (prev.includes(videoId)) return prev.filter((id) => id !== videoId);
      if (prev.length >= 2) return [prev[1], videoId];
      return [...prev, videoId];
    });
  }

  function formatDateTime(iso: string) {
    return new Date(iso).toLocaleString("sv-SE", { dateStyle: "short", timeStyle: "short" });
  }

  const showContent = selectedGoalieId || viewAllGoalies;

  return (
    <main className="max-w-4xl mx-auto px-4 py-6 space-y-6">
      <div className="flex items-center gap-2">
        <h1 className="text-xl font-semibold">Videobibliotek</h1>
        {role === "coach" && (
          <span className="pill bg-accent/20 text-accent">
            {viewAllGoalies ? "Alla målvakter" : selectedGoalieName}
          </span>
        )}
      </div>

      {role === "coach" && (
        <div className="card space-y-2">
          <label className="label" htmlFor="goalie">Målvakt</label>
          {goalieOptions.length === 0 ? (
            <p className="text-muted text-sm">Du har inga kopplade målvakter ännu.</p>
          ) : (
            <select
              id="goalie"
              className="input"
              value={viewAllGoalies ? "" : selectedGoalieId ?? ""}
              onChange={(e) => router.push(e.target.value ? `/library?goalie=${e.target.value}` : "/library")}
            >
              <option value="">Alla målvakter</option>
              {goalieOptions.map((g) => (
                <option key={g.goalieId} value={g.goalieId}>{g.name}</option>
              ))}
            </select>
          )}
        </div>
      )}

      {showContent && (
        <>
          <div className="card space-y-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="label" htmlFor="sessionFilter">Träningspass</label>
                <select
                  id="sessionFilter"
                  className="input"
                  value={sessionFilter}
                  onChange={(e) => setSessionFilter(e.target.value)}
                >
                  <option value="">Alla</option>
                  {sessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {viewAllGoalies && goalieNameByGoalieId[s.goalie_id] ? `${goalieNameByGoalieId[s.goalie_id]} — ` : ""}
                      {s.date}{s.title ? ` – ${s.title}` : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="dateFilter">Datum</label>
                <input
                  id="dateFilter"
                  type="date"
                  className="input"
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                />
              </div>
              <div>
                <label className="label" htmlFor="tagFilter">Tagg</label>
                <select
                  id="tagFilter"
                  className="input"
                  value={tagFilter}
                  onChange={(e) => setTagFilter(e.target.value)}
                >
                  <option value="">Alla</option>
                  {usedTagKeys.map((key) => (
                    <option key={key} value={key}>{tagLabel(key)}</option>
                  ))}
                </select>
              </div>
            </div>
            {(sessionFilter || dateFilter || tagFilter) && (
              <button
                className="btn btn-secondary text-xs px-3 py-1.5 min-h-0"
                onClick={() => { setSessionFilter(""); setDateFilter(""); setTagFilter(""); }}
              >
                Rensa filter
              </button>
            )}
          </div>

          {selectedForCompare.length === 2 && (
            <div className="card flex items-center justify-between">
              <span className="text-sm">2 videor valda för jämförelse</span>
              <Link
                href={`/compare?a=${selectedForCompare[0]}&b=${selectedForCompare[1]}`}
                className="btn btn-primary"
              >
                Jämför
              </Link>
            </div>
          )}

          {filteredVideos.length === 0 ? (
            <p className="text-muted">Inga videor matchar filtren.</p>
          ) : (
            <ul className="space-y-2">
              {filteredVideos.map((v) => {
                const session = sessionsById.get(v.training_session_id);
                const videoTags = tagsByVideo.get(v.id) ?? [];
                const videoGoalieName = goalieNameForVideo(v);
                return (
                  <li key={v.id} className="card space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-medium">
                          {session?.date}{session?.title ? ` – ${session.title}` : ""}
                        </p>
                        <p className="text-muted text-xs">{formatDateTime(v.created_at)}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {role === "coach" && videoGoalieName && (
                          <span className="pill bg-surface-raised border border-border text-xs">{videoGoalieName}</span>
                        )}
                        {v.shared && <span className="pill bg-success/20 text-success">Delad</span>}
                        <label className="flex items-center gap-1 text-xs text-muted">
                          <input
                            type="checkbox"
                            checked={selectedForCompare.includes(v.id)}
                            onChange={() => toggleCompare(v.id)}
                          />
                          Jämför
                        </label>
                        <Link href={`/videos/${v.id}`} className="btn btn-secondary text-xs px-3 py-1.5 min-h-0">
                          Öppna
                        </Link>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      {videoTags.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {videoTags.map((t) => (
                            <span key={t.id} className="pill bg-surface-raised border border-border text-xs">
                              {tagLabel(t.tag_type)}
                            </span>
                          ))}
                        </div>
                      ) : <span />}
                      {(role === "coach" || v.uploaded_by === appUserId) && (
                        <DeleteVideoButton
                          videoId={v.id}
                          compact
                          onDeleted={() => setVideos((prev) => prev.filter((video) => video.id !== v.id))}
                        />
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </main>
  );
}
