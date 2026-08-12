import { S3Client, GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

// Cloudflare R2 – S3-kompatibelt API. Endast för användning på servern
// (Route Handlers). R2 tar inte betalt för egress, vilket är avgörande
// eftersom video ska strömmas/laddas ner ofta.
export function createR2Client() {
  return new S3Client({
    region: "auto",
    endpoint: process.env.R2_ENDPOINT_URL!,
    credentials: {
      accessKeyId: process.env.R2_ACCESS_KEY_ID!,
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
    },
  });
}

export const R2_BUCKET = process.env.R2_BUCKET_NAME!;

// Signerad, tillfällig GET-länk för uppspelning – bucketen är privat så att
// delningsinställningar respekteras (aldrig publikt öppna länkar).
export async function getSignedPlaybackUrl(r2Key: string, expiresInSeconds = 2 * 60 * 60) {
  const client = createR2Client();
  return getSignedUrl(
    client,
    new GetObjectCommand({ Bucket: R2_BUCKET, Key: r2Key }),
    { expiresIn: expiresInSeconds }
  );
}

export async function downloadObject(r2Key: string): Promise<Buffer> {
  const client = createR2Client();
  const result = await client.send(new GetObjectCommand({ Bucket: R2_BUCKET, Key: r2Key }));
  const bytes = await result.Body!.transformToByteArray();
  return Buffer.from(bytes);
}

export async function uploadObject(r2Key: string, body: Buffer, contentType: string) {
  const client = createR2Client();
  await client.send(
    new PutObjectCommand({ Bucket: R2_BUCKET, Key: r2Key, Body: body, ContentType: contentType })
  );
}
