"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import DeleteVideoButton from "@/components/DeleteVideoButton";
import type {
  Bookmark,
  Comment,
  CommentVisibility,
  Drawing,
  Tag,
  TagType,
  TrainingSession,
  Video,
} from "@/lib/supabase/types";

const FRAME_STEP = 1 / 30;
const COLORS = ["#f04c4c", "#ffd166", "#4cc9f0", "#ffffff"];
type Tool = "arrow" | "circle" | "line" | "freehand";
type Shape = { type: Tool; color: string; points: [number, number][] };
type Size = { width: number; height: number };

type Props = {
  appUserId: string;
  isCoach: boolean;
  video: Video;
  videoUrl: string;
  session: TrainingSession;
  goalieName: string;
  tagTypes: TagType[];
  initialTags: Tag[];
  initialComments: Comment[];
  initialBookmarks: Bookmark[];
  initialDrawings: Drawing[];
};

export default function VideoAnalysisClient({
  appUserId,
  isCoach,
  video,
  videoUrl,
  session,
  goalieName,
  tagTypes,
  initialTags,
  initialComments,
  initialBookmarks,
  initialDrawings,
}: Props) {
  const supabase = createClient();
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [shared, setShared] = useState(video.shared);

  const [tags, setTags] = useState(initialTags);
  const [comments, setComments] = useState(initialComments);
  const [bookmarks, setBookmarks] = useState(initialBookmarks);
  const [drawings, setDrawings] = useState(initialDrawings);

  const [drawMode, setDrawMode] = useState(false);
  const [tool, setTool] = useState<Tool>("arrow");
  const [color, setColor] = useState(COLORS[0]);
  const [shapes, setShapes] = useState<Shape[]>([]);
  const [currentPoints, setCurrentPoints] = useState<[number, number][] | null>(null);
  const [drawTimestamp, setDrawTimestamp] = useState(0);
  const [containerSize, setContainerSize] = useState<Size>({ width: 0, height: 0 });

  const [selectedTagType, setSelectedTagType] = useState(tagTypes[0]?.key ?? "");
  const [commentText, setCommentText] = useState("");
  const [attachTimestamp, setAttachTimestamp] = useState(true);
  const [commentVisibility, setCommentVisibility] = useState<CommentVisibility>("private");
  const [error, setError] = useState<string | null>(null);

  const canManage = isCoach || video.uploaded_by === appUserId;
  const [trimMode, setTrimMode] = useState(false);
  const [trimStart, setTrimStart] = useState<number | null>(null);
  const [trimEnd, setTrimEnd] = useState<number | null>(null);
  const [trimConfirming, setTrimConfirming] = useState(false);
  const [trimming, setTrimming] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      setContainerSize({ width: el.clientWidth, height: el.clientHeight });
    });
    observer.observe(el);
    setContainerSize({ width: el.clientWidth, height: el.clientHeight });
    return () => observer.disconnect();
  }, []);

  function togglePlay() {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      el.play();
      setPlaying(true);
    } else {
      el.pause();
      setPlaying(false);
    }
  }

  function stepFrame(direction: 1 | -1) {
    const el = videoRef.current;
    if (!el) return;
    el.pause();
    setPlaying(false);
    el.currentTime = Math.min(Math.max(el.currentTime + direction * FRAME_STEP, 0), el.duration || 0);
  }

  function seekTo(t: number) {
    const el = videoRef.current;
    if (!el || drawMode) return;
    el.currentTime = t;
    setCurrentTime(t);
  }

  function startDrawing() {
    const el = videoRef.current;
    if (!el) return;
    el.pause();
    setPlaying(false);
    setDrawTimestamp(el.currentTime);
    setShapes([]);
    setDrawMode(true);
  }

  function cancelDrawing() {
    setDrawMode(false);
    setShapes([]);
    setCurrentPoints(null);
  }

  async function saveDrawing() {
    if (shapes.length === 0) {
      cancelDrawing();
      return;
    }
    const { data, error: insertError } = await supabase
      .from("drawings")
      .insert({
        video_id: video.id,
        timestamp_seconds: drawTimestamp,
        layer_data: { shapes },
        created_by: appUserId,
      })
      .select("*")
      .single();

    if (insertError) {
      setError(insertError.message);
      return;
    }
    setDrawings((prev) => [...prev, data as Drawing]);
    cancelDrawing();
  }

  function startTrim() {
    const el = videoRef.current;
    if (!el) return;
    el.pause();
    setPlaying(false);
    setTrimStart(null);
    setTrimEnd(null);
    setTrimConfirming(false);
    setTrimMode(true);
  }

  function cancelTrim() {
    setTrimMode(false);
    setTrimConfirming(false);
    setTrimStart(null);
    setTrimEnd(null);
  }

  async function confirmTrim() {
    if (trimStart == null || trimEnd == null) return;
    setTrimming(true);
    setError(null);
    const res = await fetch(`/api/videos/${video.id}/trim`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ start: trimStart, end: trimEnd }),
    });
    setTrimming(false);
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setError(body.error ?? "Kunde inte klippa videon");
      return;
    }
    cancelTrim();
    router.refresh();
  }

  function pointFromEvent(e: React.PointerEvent<SVGSVGElement>): [number, number] {
    const rect = e.currentTarget.getBoundingClientRect();
    return [(e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height];
  }

  function handlePointerDown(e: React.PointerEvent<SVGSVGElement>) {
    if (!drawMode) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = pointFromEvent(e);
    setCurrentPoints(tool === "freehand" ? [p] : [p, p]);
  }

  function handlePointerMove(e: React.PointerEvent<SVGSVGElement>) {
    if (!drawMode || !currentPoints) return;
    const p = pointFromEvent(e);
    setCurrentPoints((prev) => {
      if (!prev) return prev;
      if (tool === "freehand") return [...prev, p];
      return [prev[0], p];
    });
  }

  function handlePointerUp() {
    if (!drawMode || !currentPoints) return;
    setShapes((prev) => [...prev, { type: tool, color, points: currentPoints }]);
    setCurrentPoints(null);
  }

  const visibleDrawings = useMemo(
    () => drawings.filter((d) => Math.abs(d.timestamp_seconds - currentTime) < 0.5),
    [drawings, currentTime]
  );

  async function addTag() {
    if (!selectedTagType) return;
    const { data, error: insertError } = await supabase
      .from("tags")
      .insert({
        video_id: video.id,
        timestamp_seconds: currentTime,
        tag_type: selectedTagType,
        created_by: appUserId,
      })
      .select("*")
      .single();
    if (insertError) {
      setError(insertError.message);
      return;
    }
    setTags((prev) => [...prev, data as Tag].sort((a, b) => a.timestamp_seconds - b.timestamp_seconds));
  }

  async function addBookmark() {
    const { data, error: insertError } = await supabase
      .from("bookmarks")
      .insert({ video_id: video.id, timestamp_seconds: currentTime, created_by: appUserId })
      .select("*")
      .single();
    if (insertError) {
      setError(insertError.message);
      return;
    }
    setBookmarks((prev) =>
      [...prev, data as Bookmark].sort((a, b) => a.timestamp_seconds - b.timestamp_seconds)
    );
  }

  async function addComment(e: React.FormEvent) {
    e.preventDefault();
    if (!commentText.trim()) return;
    const { data, error: insertError } = await supabase
      .from("comments")
      .insert({
        video_id: video.id,
        timestamp_seconds: attachTimestamp ? currentTime : null,
        text: commentText.trim(),
        visibility: isCoach ? commentVisibility : "private",
        created_by: appUserId,
      })
      .select("*")
      .single();
    if (insertError) {
      setError(insertError.message);
      return;
    }
    setComments((prev) => [...prev, data as Comment]);
    setCommentText("");
  }

  async function toggleShare() {
    const nextShared = !shared;
    const { error: updateError } = await supabase
      .from("videos")
      .update({ shared: nextShared, shared_at: nextShared ? new Date().toISOString() : null })
      .eq("id", video.id);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    setShared(nextShared);
  }

  const tagLabel = useCallback(
    (key: string) => tagTypes.find((t) => t.key === key)?.label ?? key,
    [tagTypes]
  );

  function formatTime(t: number) {
    const m = Math.floor(t / 60);
    const s = Math.floor(t % 60);
    return `${m}:${s.toString().padStart(2, "0")}`;
  }

  return (
    <main className="max-w-4xl mx-auto px-4 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">{goalieName}</h1>
          <p className="text-muted text-sm">
            {session.date}{session.title ? ` – ${session.title}` : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {isCoach ? (
            <button onClick={toggleShare} className={`btn ${shared ? "btn-primary" : "btn-secondary"}`}>
              {shared ? "Delad med målvakten" : "Inte delad"}
            </button>
          ) : (
            <span className={`pill ${shared ? "bg-success/20 text-success" : "bg-border text-muted"}`}>
              {shared ? "Delad" : "Endast dina egna uppladdningar"}
            </span>
          )}
          {canManage && (
            <DeleteVideoButton videoId={video.id} onDeleted={() => router.push("/library")} />
          )}
        </div>
      </div>

      {error && <p className="text-sm text-danger">{error}</p>}

      <div ref={containerRef} className="relative bg-black rounded-xl overflow-hidden aspect-video">
        <video
          ref={videoRef}
          src={videoUrl}
          className="w-full h-full"
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
          onDurationChange={(e) => {
            // Vissa filer (t.ex. inspelade via MediaRecorder) rapporterar en
            // ofinit duration vid loadedmetadata – durationchange fyller på
            // med det riktiga värdet när webbläsaren räknat ut det.
            if (isFinite(e.currentTarget.duration)) setDuration(e.currentTarget.duration);
          }}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          playsInline
        />
        <svg
          className="absolute inset-0 w-full h-full"
          style={{ touchAction: drawMode ? "none" : "auto", cursor: drawMode ? "crosshair" : "default" }}
          viewBox={`0 0 ${containerSize.width || 1} ${containerSize.height || 1}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
        >
          {!drawMode &&
            visibleDrawings.map((d) =>
              ((d.layer_data as { shapes: Shape[] })?.shapes ?? []).map((shape, i) => (
                <ShapeElement key={`${d.id}-${i}`} shape={shape} size={containerSize} />
              ))
            )}
          {drawMode &&
            shapes.map((shape, i) => <ShapeElement key={i} shape={shape} size={containerSize} />)}
          {drawMode && currentPoints && (
            <ShapeElement shape={{ type: tool, color, points: currentPoints }} size={containerSize} />
          )}
        </svg>
      </div>

      {drawMode ? (
        <div className="card space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            {(["arrow", "circle", "line", "freehand"] as Tool[]).map((t) => (
              <button
                key={t}
                onClick={() => setTool(t)}
                className={`btn text-xs px-3 py-1.5 min-h-0 ${tool === t ? "btn-primary" : "btn-secondary"}`}
              >
                {toolLabel(t)}
              </button>
            ))}
            <div className="flex items-center gap-1 ml-2">
              {COLORS.map((c) => (
                <button
                  key={c}
                  onClick={() => setColor(c)}
                  className="w-6 h-6 rounded-full border-2"
                  style={{ backgroundColor: c, borderColor: color === c ? "var(--accent)" : "transparent" }}
                />
              ))}
            </div>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => setShapes((prev) => prev.slice(0, -1))}
              disabled={shapes.length === 0}
              className="btn btn-secondary"
            >
              Ångra
            </button>
            <button onClick={saveDrawing} className="btn btn-primary">Spara</button>
            <button onClick={cancelDrawing} className="btn btn-secondary">Avbryt</button>
          </div>
        </div>
      ) : (
        <div className="card space-y-3">
          <div className="flex items-center justify-center gap-3">
            <button onClick={() => stepFrame(-1)} className="btn btn-secondary">◀ Bild</button>
            <button onClick={togglePlay} className="btn btn-primary w-24">
              {playing ? "Pausa" : "Spela"}
            </button>
            <button onClick={() => stepFrame(1)} className="btn btn-secondary">Bild ▶</button>
          </div>

          <div className="space-y-1">
            <div className="relative h-2">
              <input
                type="range"
                min={0}
                max={duration || 0}
                step={0.01}
                value={currentTime}
                onChange={(e) => seekTo(Number(e.target.value))}
                className="w-full"
              />
              <div className="pointer-events-none absolute inset-x-0 -bottom-1 h-2">
                {duration > 0 &&
                  tags.map((t) => (
                    <span
                      key={t.id}
                      className="absolute w-1.5 h-1.5 rounded-full bg-accent"
                      style={{ left: `${(t.timestamp_seconds / duration) * 100}%` }}
                    />
                  ))}
                {duration > 0 &&
                  bookmarks.map((b) => (
                    <span
                      key={b.id}
                      className="absolute w-1.5 h-1.5 rounded-full bg-success"
                      style={{ left: `${(b.timestamp_seconds / duration) * 100}%` }}
                    />
                  ))}
              </div>
            </div>
            <div className="flex justify-between text-xs text-muted">
              <span>{formatTime(currentTime)}</span>
              <span>{formatTime(duration)}</span>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 justify-center pt-1">
            <button onClick={startDrawing} className="btn btn-secondary">Rita</button>
            <button onClick={addBookmark} className="btn btn-secondary">Bokmärke</button>
            {canManage && !trimMode && (
              <button onClick={startTrim} className="btn btn-secondary">Klipp video</button>
            )}
          </div>
        </div>
      )}

      {trimMode && (
        <div className="card space-y-3">
          <h2 className="font-semibold">Klipp video</h2>
          <p className="text-muted text-sm">
            Spela/sök till önskad start och slut, klicka på knapparna nedan för att markera dem.
            Videon ersätts permanent med den klippta versionen. Taggar, bokmärken och ritningar
            utanför intervallet tas bort; kommentarer utanför intervallet mister sin tidsstämpel
            men behålls.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => setTrimStart(currentTime)} className="btn btn-secondary">
              Sätt start vid {formatTime(currentTime)}
            </button>
            <button onClick={() => setTrimEnd(currentTime)} className="btn btn-secondary">
              Sätt slut vid {formatTime(currentTime)}
            </button>
          </div>
          <p className="text-sm">
            Vald del: {trimStart != null ? formatTime(trimStart) : "–"} till{" "}
            {trimEnd != null ? formatTime(trimEnd) : "–"}
          </p>
          {error && <p className="text-sm text-danger">{error}</p>}
          <div className="flex gap-2">
            {trimConfirming ? (
              <>
                <button onClick={confirmTrim} disabled={trimming} className="btn btn-danger">
                  {trimming ? "Klipper…" : "Bekräfta klippning"}
                </button>
                <button onClick={() => setTrimConfirming(false)} disabled={trimming} className="btn btn-secondary">
                  Avbryt
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={() => setTrimConfirming(true)}
                  disabled={trimStart == null || trimEnd == null || trimEnd - trimStart < 0.5}
                  className="btn btn-primary"
                >
                  Klipp
                </button>
                <button onClick={cancelTrim} className="btn btn-secondary">Avbryt</button>
              </>
            )}
          </div>
        </div>
      )}

      {(isCoach || tags.length > 0) && (
        <div className="card space-y-3">
          <h2 className="font-semibold">Taggar</h2>
          {isCoach && (
            <div className="flex gap-2">
              <select
                className="input"
                value={selectedTagType}
                onChange={(e) => setSelectedTagType(e.target.value)}
              >
                {tagTypes.map((t) => (
                  <option key={t.key} value={t.key}>{t.label}</option>
                ))}
              </select>
              <button onClick={addTag} className="btn btn-primary shrink-0">
                Tagga vid {formatTime(currentTime)}
              </button>
            </div>
          )}
          {tags.length > 0 ? (
            <ul className="flex flex-wrap gap-2">
              {tags.map((t) => (
                <li key={t.id}>
                  <button onClick={() => seekTo(t.timestamp_seconds)} className="pill bg-surface-raised border border-border">
                    {formatTime(t.timestamp_seconds)} · {tagLabel(t.tag_type)}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            isCoach && <p className="text-muted text-sm">Inga taggar ännu.</p>
          )}
        </div>
      )}

      {bookmarks.length > 0 && (
        <div className="card space-y-2">
          <h2 className="font-semibold">Bokmärken</h2>
          <ul className="flex flex-wrap gap-2">
            {bookmarks.map((b) => (
              <li key={b.id}>
                <button onClick={() => seekTo(b.timestamp_seconds)} className="pill bg-surface-raised border border-border">
                  {formatTime(b.timestamp_seconds)}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="card space-y-4">
        <h2 className="font-semibold">Kommentarer</h2>

        {comments.length === 0 ? (
          <p className="text-muted text-sm">Inga kommentarer ännu.</p>
        ) : (
          <ul className="space-y-2">
            {comments.map((c) => (
              <li key={c.id} className="bg-surface-raised rounded-lg px-4 py-3 space-y-1">
                <div className="flex items-center justify-between text-xs text-muted">
                  <span>
                    {c.timestamp_seconds != null ? (
                      <button onClick={() => seekTo(c.timestamp_seconds!)} className="text-accent underline">
                        {formatTime(c.timestamp_seconds)}
                      </button>
                    ) : (
                      "Allmän"
                    )}
                  </span>
                  {isCoach && c.created_by === appUserId && (
                    <span className={c.visibility === "shared" ? "text-success" : ""}>
                      {c.visibility === "shared" ? "Delad" : "Privat"}
                    </span>
                  )}
                </div>
                <p className="text-sm">{c.text}</p>
              </li>
            ))}
          </ul>
        )}

        <form onSubmit={addComment} className="space-y-2">
          <textarea
            className="input"
            rows={2}
            placeholder="Skriv en kommentar…"
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
          />
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={attachTimestamp}
                onChange={(e) => setAttachTimestamp(e.target.checked)}
              />
              Koppla till {formatTime(currentTime)}
            </label>
            {isCoach && (
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={commentVisibility === "shared"}
                  onChange={(e) => setCommentVisibility(e.target.checked ? "shared" : "private")}
                />
                Dela med målvakten
              </label>
            )}
            <button type="submit" className="btn btn-primary ml-auto">Lägg till</button>
          </div>
        </form>
      </div>
    </main>
  );
}

function toolLabel(t: Tool) {
  return { arrow: "Pil", circle: "Cirkel", line: "Linje", freehand: "Frihand" }[t];
}

function ShapeElement({ shape, size }: { shape: Shape; size: Size }) {
  const px = (p: [number, number]): [number, number] => [p[0] * size.width, p[1] * size.height];
  const stroke = shape.color;

  if (shape.type === "freehand") {
    const points = shape.points.map((p) => px(p).join(",")).join(" ");
    return <polyline points={points} fill="none" stroke={stroke} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />;
  }

  const [start, end] = [shape.points[0], shape.points[shape.points.length - 1]];
  const [x1, y1] = px(start);
  const [x2, y2] = px(end);

  if (shape.type === "line") {
    return <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={stroke} strokeWidth={3} strokeLinecap="round" />;
  }

  if (shape.type === "circle") {
    const r = Math.hypot(x2 - x1, y2 - y1);
    return <circle cx={x1} cy={y1} r={r} fill="none" stroke={stroke} strokeWidth={3} />;
  }

  // arrow
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const headLength = 14;
  const headAngle = Math.PI / 7;
  const p1: [number, number] = [x2 - headLength * Math.cos(angle - headAngle), y2 - headLength * Math.sin(angle - headAngle)];
  const p2: [number, number] = [x2 - headLength * Math.cos(angle + headAngle), y2 - headLength * Math.sin(angle + headAngle)];

  return (
    <g stroke={stroke} fill={stroke}>
      <line x1={x1} y1={y1} x2={x2} y2={y2} strokeWidth={3} strokeLinecap="round" />
      <polygon points={`${x2},${y2} ${p1[0]},${p1[1]} ${p2[0]},${p2[1]}`} />
    </g>
  );
}
