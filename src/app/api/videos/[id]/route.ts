import { NextResponse } from "next/server";
import { DeleteObjectCommand } from "@aws-sdk/client-s3";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createR2Client, R2_BUCKET } from "@/lib/r2/client";
import { authorizeVideoAction } from "@/lib/video/authorize";

// Raderar en video: tar bort både databasraden (kaskad till taggar/kommentarer/
// bokmärken/ritningar) och filen i R2. Endast uppladdaren själv eller
// tränaren för målvakten får radera.
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();

  const auth = await authorizeVideoAction(supabase, id);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const admin = createAdminClient();
  const { error: deleteError } = await admin.from("videos").delete().eq("id", id);
  if (deleteError) {
    return NextResponse.json({ error: deleteError.message }, { status: 500 });
  }

  const r2 = createR2Client();
  await r2
    .send(new DeleteObjectCommand({ Bucket: R2_BUCKET, Key: auth.video.r2_key }))
    .catch(() => {
      // DB-raden är redan borta (källan till sanning för appen). Ett kvarblivet
      // R2-objekt är bara bortkastad lagring, inte ett korrekthetsproblem.
    });

  return NextResponse.json({ ok: true });
}
