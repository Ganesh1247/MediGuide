import fs from "fs";
import path from "path";
import dotenv from "dotenv";
import { GoogleGenAI } from "@google/genai";

let envLoaded = false;

export function ensureEnvLoaded(): void {
  if (envLoaded) return;
  envLoaded = true;
  const envPath = fs.existsSync(path.resolve(process.cwd(), ".env.local"))
    ? path.resolve(process.cwd(), ".env.local")
    : fs.existsSync(path.resolve(process.cwd(), "env.local"))
    ? path.resolve(process.cwd(), "env.local")
    : path.resolve(process.cwd(), ".env");
  dotenv.config({ path: envPath });
}

ensureEnvLoaded();

export function hasConfiguredGeminiKey(): boolean {
  ensureEnvLoaded();
  const key = (process.env.GEMINI_API_KEY || "").trim();
  return Boolean(key && key !== "dummy-key" && !key.startsWith("MY_"));
}

export function hasConfiguredGroqKey(): boolean {
  ensureEnvLoaded();
  const key = (process.env.GROQ_API_KEY || "").trim();
  return Boolean(key && !key.startsWith("MY_"));
}

let cachedClient: GoogleGenAI | null = null;
let cachedKey: string | null = null;

export function getAiClient(): GoogleGenAI {
  ensureEnvLoaded();
  const currentKey = (process.env.GEMINI_API_KEY || "dummy-key").trim();
  if (!cachedClient || cachedKey !== currentKey) {
    cachedKey = currentKey;
    cachedClient = new GoogleGenAI({
      apiKey: currentKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return cachedClient;
}

// Keep aiClient proxy for backward compatibility while resolving lazily
export const aiClient = new Proxy({} as GoogleGenAI, {
  get(_target, prop) {
    const client = getAiClient() as any;
    const value = client[prop];
    return typeof value === "function" ? value.bind(client) : value;
  },
});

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
  ensureEnvLoaded();
  const groqKey = (process.env.GROQ_API_KEY || "").trim();
  if (!groqKey || groqKey.startsWith("MY_")) {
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
