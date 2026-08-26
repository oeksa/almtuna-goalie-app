import type { SupabaseClient } from "@supabase/supabase-js";

// Enkel "en fil, en gång"-uppladdning, återanvänd av funktioner som skapar
// en ny video direkt (t.ex. narrerad analysinspelning) utan att behöva hela
// kö/retry-gränssnittet i uppladdningssidan.
export async function uploadVideoFile(
  supabase: SupabaseClient,
  trainingSessionId: string,
  file: File,
  onProgress?: (percent: number) => void
): Promise<{ videoId: string } | { error: string }> {
  const presignRes = await fetch("/api/videos/presign", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      trainingSessionId,
      fileName: file.name,
      contentType: file.type,
    }),
  });

  if (!presignRes.ok) {
    const body = await presignRes.json().catch(() => ({}));
    return { error: body.error ?? "Kunde inte förbereda uppladdning" };
  }

  const { videoId, uploadUrl } = await presignRes.json();

  try {
    await new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("PUT", uploadUrl);
      xhr.setRequestHeader("Content-Type", file.type);
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && onProgress) {
          onProgress(Math.round((event.loaded / event.total) * 100));
        }
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) resolve();
        else reject(new Error(`R2 svarade med status ${xhr.status}`));
      };
      xhr.onerror = () => reject(new Error("Nätverksfel under uppladdning"));
      xhr.send(file);
    });
  } catch (err) {
    await supabase.from("videos").update({ upload_status: "failed" }).eq("id", videoId);
    return { error: err instanceof Error ? err.message : "Uppladdning misslyckades" };
  }

  await supabase.from("videos").update({ upload_status: "done" }).eq("id", videoId);
  return { videoId };
}
