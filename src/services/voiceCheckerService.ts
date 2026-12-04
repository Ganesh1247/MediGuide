import { BodyRegion, VoiceMappingResult } from "../types";

export function isSpeechRecognitionAvailable(): boolean {
  return Boolean(
    typeof window !== "undefined" &&
      ((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition)
  );
}

export async function analyzeVoiceTranscript(
  transcript: string,
  language: string
): Promise<VoiceMappingResult> {
  const resp = await fetch("/api/voice-input", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ transcript, language }),
  });
  if (!resp.ok) {
    throw new Error(`Voice symptom mapping failed (${resp.status})`);
  }
  return await resp.json();
}

export function matchSuggestedRegion(
  suggestedRegion: string,
  regions: BodyRegion[]
): BodyRegion {
  const norm = (suggestedRegion || "").toLowerCase().trim().replace(/\s+/g, "_");
  const exact = regions.find((r) => r.id === norm);
  if (exact) return exact;

  const partial = regions.find(
    (r) =>
      r.id.includes(norm) ||
      norm.includes(r.id) ||
      r.label.toLowerCase().includes(suggestedRegion.toLowerCase())
  );
  return partial || regions[0];
}
