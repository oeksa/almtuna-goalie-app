import { NextResponse } from "next/server";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createClient } from "@/lib/supabase/server";
import { createR2Client, R2_BUCKET } from "@/lib/r2/client";

const UPLOAD_URL_TTL_SECONDS = 15 * 60;

function sanitizeFileName(name: string) {
  return name.replace(/[^a-zA-Z0-9_.-]/g, "_").slice(-100);
}

// Skapar en presignerad PUT-URL mot R2. Kallas antingen med
// { trainingSessionId, fileName, contentType } för att registrera en ny
// video, eller med { videoId } för att försöka igen på en befintlig rad.
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Inte inloggad" }, { status: 401 });
  }

  const { data: appUser } = await supabase
    .from("users")
    .select("id")
    .eq("auth_id", user.id)
    .single();

  if (!appUser) {
    return NextResponse.json({ error: "Användare hittades inte" }, { status: 404 });
  }

  const body = await request.json();
  const r2 = createR2Client();

  if (body.videoId) {
    // Försök igen: hämta befintlig rad (RLS avgör om caller får se den).
    const { data: video, error } = await supabase
      .from("videos")
      .select("id, r2_key, uploaded_by")
      .eq("id", body.videoId)
      .single();

    if (error || !video) {
      return NextResponse.json({ error: "Video hittades inte" }, { status: 404 });
    }
    if (video.uploaded_by !== appUser.id) {
      return NextResponse.json({ error: "Inte behörig" }, { status: 403 });
    }

    const uploadUrl = await getSignedUrl(
      r2,
      new PutObjectCommand({ Bucket: R2_BUCKET, Key: video.r2_key }),
      { expiresIn: UPLOAD_URL_TTL_SECONDS }
    );

    await supabase.from("videos").update({ upload_status: "uploading" }).eq("id", video.id);

    return NextResponse.json({ videoId: video.id, uploadUrl });
  }

  const { trainingSessionId, fileName, contentType } = body as {
    trainingSessionId?: string;
    fileName?: string;
    contentType?: string;
  };

  if (!trainingSessionId || !fileName) {
    return NextResponse.json({ error: "Saknar fält" }, { status: 400 });
  }

  // RLS avgör om caller har åtkomst till detta träningspass.
  const { data: session, error: sessionError } = await supabase
    .from("training_sessions")
    .select("id")
    .eq("id", trainingSessionId)
    .single();

  if (sessionError || !session) {
    return NextResponse.json({ error: "Träningspass hittades inte" }, { status: 404 });
  }

  const r2Key = `videos/${trainingSessionId}/${crypto.randomUUID()}-${sanitizeFileName(fileName)}`;

  const { data: video, error: insertError } = await supabase
    .from("videos")
    .insert({
      training_session_id: trainingSessionId,
      uploaded_by: appUser.id,
      r2_key: r2Key,
      upload_status: "uploading",
    })
    .select("id")
    .single();

  if (insertError || !video) {
    return NextResponse.json({ error: insertError?.message ?? "Kunde inte skapa video" }, { status: 500 });
  }

  const uploadUrl = await getSignedUrl(
    r2,
    new PutObjectCommand({ Bucket: R2_BUCKET, Key: r2Key, ContentType: contentType }),
    { expiresIn: UPLOAD_URL_TTL_SECONDS }
  );

  return NextResponse.json({ videoId: video.id, uploadUrl });
}
