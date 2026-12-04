import { GoogleGenAI } from "@google/genai";

export const aiClient = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || "dummy-key",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

export function hasConfiguredGeminiKey(): boolean {
  const key = process.env.GEMINI_API_KEY;
  return Boolean(key && key !== "dummy-key" && key !== "MY_GEMINI_API_KEY");
}

const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";
const GROQ_MODEL = process.env.GROQ_MODEL || "llama-3.3-70b-versatile";

export function extractJsonObject(text: string): any {
  const trimmed = (text || "").trim();
  if (!trimmed) return {};
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1));
    }
    throw new Error("No JSON object found in model output.");
  }
}

export async function groqChat(messages: any[], temperature = 0.2): Promise<string> {
  const groqKey = process.env.GROQ_API_KEY;
  if (!groqKey || groqKey === "MY_GROQ_API_KEY") {
    throw new Error("GROQ_API_KEY missing.");
  }

  const response = await fetch(GROQ_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${groqKey}`,
    },
    body: JSON.stringify({
      model: GROQ_MODEL,
      temperature,
      messages,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Groq error ${response.status}: ${errorText}`);
  }

  const data: any = await response.json();
  return data?.choices?.[0]?.message?.content || "";
}

export async function groqJsonFallback(systemInstruction: string, userPrompt: string) {
  const content = await groqChat(
    [
      {
        role: "system",
        content: `${systemInstruction}\nReturn strictly valid JSON only. Do not wrap with markdown fences.`,
      },
      { role: "user", content: userPrompt },
    ],
    0.2
  );
  return extractJsonObject(content);
}

export async function fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs = 9000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}
