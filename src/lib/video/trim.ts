import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import ffmpegPath from "@ffmpeg-installer/ffmpeg";

const execFileAsync = promisify(execFile);

// Klipper en videofil till [startSeconds, endSeconds] och kodar om till mp4
// (h264/aac) så resultatet blir en riktig, kortare fil oavsett indataformat.
// Görs synkront i denna process – fungerar utmärkt lokalt, men långa klipp
// kan bli för långsamma för Netlifys vanliga funktionsgräns (se README-notis
// när appen ska driftsättas).
export async function trimVideo(
  inputBuffer: Buffer,
  startSeconds: number,
  endSeconds: number
): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), "almtuna-trim-"));
  const inputPath = join(dir, "input");
  const outputPath = join(dir, "output.mp4");

  try {
    await writeFile(inputPath, inputBuffer);

    // -ss/-to placeras EFTER -i (output-seeking): entydigt tolkade som
    // start/slut på originalets tidslinje. Långsammare att söka i än
    // input-seeking, men klippen är korta och korrekthet väger tyngre.
    await execFileAsync(ffmpegPath.path, [
      "-y",
      "-i", inputPath,
      "-ss", String(startSeconds),
      "-to", String(endSeconds),
      "-c:v", "libx264",
      "-preset", "veryfast",
      "-crf", "23",
      "-c:a", "aac",
      "-movflags", "+faststart",
      outputPath,
    ]);

    return await readFile(outputPath);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
