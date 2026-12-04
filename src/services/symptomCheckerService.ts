import { SymptomAnalysisResult } from "../types";

export interface SymptomCheckRequest {
  region: string;
  symptoms: string[];
  severity: number;
  duration: string;
  customSymptom?: string;
  language: string;
}

export async function runSymptomAnalysis(
  payload: SymptomCheckRequest
): Promise<SymptomAnalysisResult> {
  const resp = await fetch("/api/analyze-symptoms", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    throw new Error(err.error || `Symptom analysis failed (${resp.status})`);
  }
  return await resp.json();
}
