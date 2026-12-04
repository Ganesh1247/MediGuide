export interface UserProfile {
  id: number;
  userId: string;
  fullName: string;
  age: number;
  gender: string;
  bloodGroup: string;
  illnesses: string;
  allergies: string;
  emergencyContact: string;
  createdAt: string;
  updatedAt: string;
}

export interface CheckupHistoryItem {
  id: number;
  region: string;
  symptoms: string[];
  severity: number;
  duration: string;
  customNotes: string;
  emergency: boolean;
  conditions: { name: string; probability: number; explanation?: string; urgency?: string }[];
  tips: string[];
  specialties: string[];
  createdAt: string;
}

export interface MedicineHistoryItem {
  id: number;
  medicineName: string;
  genericName: string;
  dosage: string;
  frequency: string;
  ocrText: string;
  predictedBrand: string;
  confidence: number;
  source: string;
  notes: string;
  createdAt: string;
}

export interface VoiceHistoryItem {
  id: number;
  transcript: string;
  language: string;
  mappedTerm: string;
  detectedSymptoms: string[];
  suggestedRegion: string;
  notes: string;
  createdAt: string;
}

export interface FactHistoryItem {
  id: number;
  claim: string;
  verdict: string;
  explanation: string;
  evidenceSource: string;
  notes: string;
  createdAt: string;
}

export interface ChatHistoryItem {
  id: number;
  userMessage: string;
  assistantResponse: string;
  provider: string;
  notes: string;
  createdAt: string;
}

export interface DashboardSummary {
  user: UserProfile;
  checkups: CheckupHistoryItem[];
  medicines: MedicineHistoryItem[];
  voices: VoiceHistoryItem[];
  factChecks: FactHistoryItem[];
  chats: ChatHistoryItem[];
}

export const TOKEN_STORAGE_KEY = "medizen_ai_auth_token";
const SNAPSHOT_PREFIX = "medizen_ai_snapshot_";

export function getStoredToken(): string {
  return localStorage.getItem(TOKEN_STORAGE_KEY) || "";
}

function authHeaders(): Record<string, string> {
  const token = getStoredToken();
  return token
    ? { "Content-Type": "application/json", Authorization: `Bearer ${token}` }
    : { "Content-Type": "application/json" };
}

function saveLocalSnapshot(summary: DashboardSummary) {
  try {
    localStorage.setItem(`${SNAPSHOT_PREFIX}${summary.user.userId}`, JSON.stringify(summary));
    localStorage.setItem("medizen_ai_last_user", summary.user.userId);
  } catch {
    // ignore storage quota
  }
}

function loadLocalSnapshot(userId?: string): DashboardSummary | null {
  try {
    const uid = userId || localStorage.getItem("medizen_ai_last_user") || "";
    if (!uid) return null;
    const raw = localStorage.getItem(`${SNAPSHOT_PREFIX}${uid}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export async function signupUser(payload: {
  userId: string;
  password: string;
  fullName: string;
  age: number;
  gender: string;
  bloodGroup: string;
  illnesses: string;
  allergies: string;
  emergencyContact: string;
}): Promise<{ token: string; user: UserProfile }> {
  const resp = await fetch("/api/auth/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await resp.json();
  if (!resp.ok) throw new Error(data?.error || "Sign up failed");
  return data;
}

export async function loginUser(userId: string, password: string): Promise<{ token: string; user: UserProfile }> {
  const resp = await fetch("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId, password }),
  });
  const data = await resp.json();
  if (!resp.ok) throw new Error(data?.error || "Login failed");
  return data;
}

export async function fetchCurrentUser(): Promise<UserProfile | null> {
  const token = getStoredToken();
  if (!token) return null;
  let resp = await fetch("/api/auth/me", { headers: authHeaders() });
  if (resp.status === 404) {
    const snap = loadLocalSnapshot();
    if (snap) {
      await fetch("/api/dashboard/restore", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify(snap),
      });
      resp = await fetch("/api/auth/me", { headers: authHeaders() });
    }
  }
  if (!resp.ok) return null;
  const data = await resp.json();
  return data.user || null;
}

export async function fetchDashboardSummary(): Promise<DashboardSummary> {
  let resp = await fetch("/api/dashboard/summary", { headers: authHeaders() });
  if (resp.status === 404) {
    const snap = loadLocalSnapshot();
    if (snap) {
      await fetch("/api/dashboard/restore", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify(snap),
      });
      resp = await fetch("/api/dashboard/summary", { headers: authHeaders() });
    }
  }
  const data = await resp.json();
  if (!resp.ok) throw new Error(data?.error || "Failed to load dashboard");
  saveLocalSnapshot(data);
  return data;
}

export async function updateUserProfile(profile: Partial<UserProfile>): Promise<UserProfile> {
  const resp = await fetch("/api/dashboard/profile", {
    method: "PUT",
    headers: authHeaders(),
    body: JSON.stringify(profile),
  });
  const data = await resp.json();
  if (!resp.ok) throw new Error(data?.error || "Profile update failed");
  return data.user;
}

// ── Activity Loggers (called seamlessly across modules) ───────────────────────
async function postAuth(url: string, body: any) {
  if (!getStoredToken()) return;
  try {
    await fetch(url, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify(body),
    });
    // Refresh snapshot silently
    fetchDashboardSummary().catch(() => {});
  } catch {
    // non-blocking logging
  }
}

export const logSymptomCheckup = (payload: Omit<CheckupHistoryItem, "id" | "createdAt">) =>
  postAuth("/api/dashboard/checkups", payload);

export const logMedicineScan = (payload: Omit<MedicineHistoryItem, "id" | "createdAt">) =>
  postAuth("/api/dashboard/medicines", payload);

export const logVoiceTranscript = (payload: Omit<VoiceHistoryItem, "id" | "createdAt">) =>
  postAuth("/api/dashboard/voices", payload);

export const logFactCheck = (payload: Omit<FactHistoryItem, "id" | "createdAt">) =>
  postAuth("/api/dashboard/facts", payload);

export const logAiChat = (payload: Omit<ChatHistoryItem, "id" | "createdAt">) =>
  postAuth("/api/dashboard/chats", payload);

// ── Edit & Delete History Items ───────────────────────────────────────────────
export async function updateHistoryItem(
  kind: "checkups" | "medicines" | "voices" | "facts" | "chats",
  id: number,
  body: Record<string, any>
) {
  const resp = await fetch(`/api/dashboard/${kind}/${id}`, {
    method: "PUT",
    headers: authHeaders(),
    body: JSON.stringify(body),
  });
  if (!resp.ok) throw new Error("Failed to update record");
}

export async function deleteHistoryItem(
  kind: "checkups" | "medicines" | "voices" | "facts" | "chats",
  id: number
) {
  const resp = await fetch(`/api/dashboard/${kind}/${id}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  if (!resp.ok) throw new Error("Failed to delete record");
}
