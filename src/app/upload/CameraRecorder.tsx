"use client";

import { useEffect, useRef, useState } from "react";

const CANDIDATE_MIME_TYPES = [
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm",
  "video/mp4",
];

function pickMimeType() {
  if (typeof MediaRecorder === "undefined") return null;
  return CANDIDATE_MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type)) ?? null;
}

function extensionFor(mimeType: string) {
  return mimeType.startsWith("video/mp4") ? "mp4" : "webm";
}

type Mode = "idle" | "live" | "recorded";

export default function CameraRecorder({
  onRecorded,
  autoStart = false,
}: {
  onRecorded: (file: File) => void;
  autoStart?: boolean;
}) {
  const [supported, setSupported] = useState(false);
  const [mode, setMode] = useState<Mode>("idle");
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const liveVideoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const blobRef = useRef<Blob | null>(null);
  const autoStartedRef = useRef(false);

  useEffect(() => {
    setSupported(
      typeof navigator !== "undefined" &&
        !!navigator.mediaDevices?.getUserMedia &&
        typeof MediaRecorder !== "undefined" &&
        pickMimeType() !== null
    );
    return () => stopStream();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (autoStart && supported && mode === "idle" && !autoStartedRef.current) {
      autoStartedRef.current = true;
      startCamera();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart, supported]);

  function stopStream() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }

  async function startCamera() {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
        audio: true,
      });
      streamRef.current = stream;
      if (liveVideoRef.current) liveVideoRef.current.srcObject = stream;
      setMode("live");
    } catch {
      setError("Kunde inte starta kameran. Kontrollera att appen har tillåtelse att använda kamera och mikrofon.");
    }
  }

  function startRecording() {
    const stream = streamRef.current;
    const mimeType = pickMimeType();
    if (!stream || !mimeType) return;

    chunksRef.current = [];
    const recorder = new MediaRecorder(stream, { mimeType });
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunksRef.current.push(e.data);
    };
    recorder.onstop = () => {
      const blob = new Blob(chunksRef.current, { type: mimeType });
      blobRef.current = blob;
      setPreviewUrl(URL.createObjectURL(blob));
      setMode("recorded");
      stopStream();
    };
    recorder.start();
    recorderRef.current = recorder;
    setRecording(true);
  }

  function stopRecording() {
    recorderRef.current?.stop();
    setRecording(false);
  }

  function retake() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    blobRef.current = null;
    setMode("idle");
    startCamera();
  }

  function confirmUpload() {
    const blob = blobRef.current;
    if (!blob) return;
    const ext = extensionFor(blob.type);
    const file = new File([blob], `inspelning-${Date.now()}.${ext}`, { type: blob.type });
    onRecorded(file);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    blobRef.current = null;
    setMode("idle");
  }

  function cancel() {
    stopStream();
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    blobRef.current = null;
    setMode("idle");
  }

  if (!supported) return null;

  return (
    <div className="card space-y-3">
      <label className="label">Spela in med kamera</label>
      {error && <p className="text-sm text-danger">{error}</p>}

      {mode === "idle" && (
        <button onClick={startCamera} className="btn btn-secondary">
          Starta kamera
        </button>
      )}

      {mode === "live" && (
        <div className="space-y-3">
          <video
            ref={liveVideoRef}
            autoPlay
            muted
            playsInline
            className="w-full rounded-xl bg-black aspect-video"
          />
          <div className="flex gap-2">
            {recording ? (
              <button onClick={stopRecording} className="btn btn-danger">Stoppa inspelning</button>
            ) : (
              <button onClick={startRecording} className="btn btn-primary">Starta inspelning</button>
            )}
            <button onClick={cancel} className="btn btn-secondary">Avbryt</button>
          </div>
        </div>
      )}

      {mode === "recorded" && previewUrl && (
        <div className="space-y-3">
          <video src={previewUrl} controls playsInline className="w-full rounded-xl bg-black aspect-video" />
          <div className="flex gap-2">
            <button onClick={confirmUpload} className="btn btn-primary">Ladda upp inspelning</button>
            <button onClick={retake} className="btn btn-secondary">Spela in igen</button>
          </div>
        </div>
      )}
    </div>
  );
}
