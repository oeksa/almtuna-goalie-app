import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { authorizeVideoAction } from "@/lib/video/authorize";
import { downloadObject, uploadObject, createR2Client, R2_BUCKET } from "@/lib/r2/client";
import { trimVideo } from "@/lib/video/trim";
import { DeleteObjectCommand } from "@aws-sdk/client-s3";

const MIN_CLIP_SECONDS = 0.5;

// Klipper bort allt utanför [start, end] och kodar om till en ny, kortare
// mp4-fil som ersätter originalet permanent i R2. Taggar/bokmärken/ritningar
// utanför intervallet tas bort; kommentarer utanför intervallet behåller sin
// text men mister sin tidsstämpel. Kvarvarande tidsstämplar skiftas så de
// stämmer mot den nya, kortare tidslinjen.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();

  const auth = await authorizeVideoAction(supabase, id);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await request.json().catch(() => ({}));
  const start = Number(body.start);
  const end = Number(body.end);

  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end - start < MIN_CLIP_SECONDS) {
    return NextResponse.json({ error: "Ogiltigt tidsintervall" }, { status: 400 });
  }

  const admin = createAdminClient();

  let trimmedBuffer: Buffer;
  try {
    const original = await downloadObject(auth.video.r2_key);
    trimmedBuffer = await trimVideo(original, start, end);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Kunde inte klippa videon" },
      { status: 500 }
    );
  }

  const folder = auth.video.r2_key.split("/").slice(0, -1).join("/");
  const newKey = `${folder}/trimmed-${crypto.randomUUID()}.mp4`;

  await uploadObject(newKey, trimmedBuffer, "video/mp4");

  const { error: updateError } = await admin
    .from("videos")
    .update({ r2_key: newKey })
    .eq("id", id);

  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }

  const oldKey = auth.video.r2_key;
  const r2 = createR2Client();
  await r2.send(new DeleteObjectCommand({ Bucket: R2_BUCKET, Key: oldKey })).catch(() => {});

  await adjustAnnotations(admin, id, start, end);

  return NextResponse.json({ ok: true });
}

async function adjustAnnotations(admin: SupabaseClient, videoId: string, start: number, end: number) {
  // Taggar, bokmärken och ritningar existerar bara i kraft av sin
  // tidsstämpel – de utanför intervallet raderas, resten skiftas.
  for (const table of ["tags", "bookmarks", "drawings"] as const) {
    const { data: rows } = await admin.from(table).select("id, timestamp_seconds").eq("video_id", videoId);
    if (!rows) continue;

    const toDelete = rows.filter((r) => r.timestamp_seconds < start || r.timestamp_seconds > end);
    const toShift = rows.filter((r) => r.timestamp_seconds >= start && r.timestamp_seconds <= end);

    if (toDelete.length) {
      await admin.from(table).delete().in("id", toDelete.map((r) => r.id));
    }
    await Promise.all(
      toShift.map((r) =>
        admin.from(table).update({ timestamp_seconds: r.timestamp_seconds - start }).eq("id", r.id)
      )
    );
  }

  // Kommentarers text har värde oavsett tidsstämpel – de utanför intervallet
  // görs om till allmänna kommentarer istället för att raderas.
  const { data: comments } = await admin
    .from("comments")
    .select("id, timestamp_seconds")
    .eq("video_id", videoId)
    .not("timestamp_seconds", "is", null);

  if (comments) {
    const toGeneralize = comments.filter(
      (c) => c.timestamp_seconds! < start || c.timestamp_seconds! > end
    );
    const toShift = comments.filter(
      (c) => c.timestamp_seconds! >= start && c.timestamp_seconds! <= end
    );

    if (toGeneralize.length) {
      await admin.from("comments").update({ timestamp_seconds: null }).in(
        "id",
        toGeneralize.map((c) => c.id)
      );
    }
    await Promise.all(
      toShift.map((c) =>
        admin.from("comments").update({ timestamp_seconds: c.timestamp_seconds! - start }).eq("id", c.id)
      )
    );
  }
}
