import crypto from "crypto";
import express, { Request, Response, NextFunction } from "express";
import {
  getDatabase,
  queryAll,
  queryOne,
  runSql,
  syncUserToCloud,
  ensureUserLoadedFromCloud,
} from "./database";

const AUTH_SECRET = process.env.AUTH_SECRET || "medizen-ai-clinical-sql-secret-2026";
const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, actualSalt, 64).toString("hex");
  return { hash: derived, salt: actualSalt };
}

function verifyPassword(password: string, storedHash: string, storedSalt: string): boolean {
  const { hash } = hashPassword(password, storedSalt);
  const a = Buffer.from(hash, "hex");
  const b = Buffer.from(storedHash, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function signToken(userId: string): string {
  const payload = Buffer.from(
    JSON.stringify({ userId, exp: Date.now() + TOKEN_TTL_MS }),
    "utf-8"
  ).toString("base64url");
  const sig = crypto.createHmac("sha256", AUTH_SECRET).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

function verifyToken(token: string): string | null {
  try {
    const [payload, sig] = token.split(".");
    if (!payload || !sig) return null;
    const expected = crypto.createHmac("sha256", AUTH_SECRET).update(payload).digest("base64url");
    if (sig.length !== expected.length) return null;
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf-8"));
    if (!parsed?.userId || (parsed.exp && Date.now() > parsed.exp)) return null;
    return String(parsed.userId);
  } catch {
    return null;
  }
}

function formatUserRow(row: Record<string, any>) {
  return {
    id: Number(row.id),
    userId: String(row.user_id),
    fullName: String(row.full_name || ""),
    age: Number(row.age || 0),
    gender: String(row.gender || ""),
    bloodGroup: String(row.blood_group || ""),
    illnesses: String(row.illnesses || ""),
    allergies: String(row.allergies || ""),
    emergencyContact: String(row.emergency_contact || ""),
    createdAt: String(row.created_at || ""),
    updatedAt: String(row.updated_at || ""),
  };
}

function safeJsonParse(raw: any, fallback: any) {
  try {
    return JSON.parse(String(raw));
  } catch {
    return fallback;
  }
}

async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = String(req.headers.authorization || "");
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  const userId = verifyToken(token);
  if (!userId) {
    return res.status(401).json({ error: "Authentication required. Please sign in." });
  }
  (req as any).authUserId = userId;
  next();
}

export function createAuthDashboardRouter() {
  const router = express.Router();

  // ── Sign Up (First-time user with User ID, Password, & Basic Health Details) ──
  router.post(["/api/auth/signup", "/auth/signup"], async (req, res) => {
    try {
      const {
        userId,
        password,
        fullName = "",
        age = 0,
        gender = "",
        bloodGroup = "",
        illnesses = "",
        allergies = "",
        emergencyContact = "",
      } = req.body || {};

      const cleanId = String(userId || "").trim().toLowerCase();
      const cleanPass = String(password || "");
      if (cleanId.length < 3) {
        return res.status(400).json({ error: "User ID / Username must be at least 3 characters." });
      }
      if (cleanPass.length < 4) {
        return res.status(400).json({ error: "Password must be at least 4 characters." });
      }

      const db = await getDatabase();
      await ensureUserLoadedFromCloud(db, cleanId, true);
      const existing = queryOne(db, "SELECT id FROM users WHERE user_id = ?", [cleanId]);
      if (existing) {
        return res.status(409).json({ error: `User ID "${cleanId}" is already registered. Please sign in.` });
      }

      const now = new Date().toISOString();
      const { hash, salt } = hashPassword(cleanPass);
      runSql(
        db,
        `INSERT INTO users (user_id, password_hash, password_salt, full_name, age, gender, blood_group, illnesses, allergies, emergency_contact, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          cleanId,
          hash,
          salt,
          String(fullName || cleanId).trim(),
          Math.max(0, Number(age) || 0),
          String(gender || "").trim(),
          String(bloodGroup || "").trim(),
          String(illnesses || "").trim(),
          String(allergies || "").trim(),
          String(emergencyContact || "").trim(),
          now,
          now,
        ]
      );

      await syncUserToCloud(db, cleanId);
      const userRow = queryOne(db, "SELECT * FROM users WHERE user_id = ?", [cleanId]);
      const token = signToken(cleanId);
      return res.status(201).json({
        token,
        user: userRow ? formatUserRow(userRow) : null,
      });
    } catch (err: any) {
      console.error("Signup error:", err);
      return res.status(500).json({ error: "Failed to register account." });
    }
  });

  // ── Login (Existing User with User ID / Username & Password) ────────────────
  router.post(["/api/auth/login", "/auth/login"], async (req, res) => {
    try {
      const { userId, password } = req.body || {};
      const cleanId = String(userId || "").trim().toLowerCase();
      const cleanPass = String(password || "");

      if (!cleanId || !cleanPass) {
        return res.status(400).json({ error: "User ID and password are required." });
      }

      const db = await getDatabase();
      await ensureUserLoadedFromCloud(db, cleanId, true);
      const userRow = queryOne(db, "SELECT * FROM users WHERE user_id = ?", [cleanId]);
      if (!userRow) {
        return res.status(401).json({ error: `No account found for User ID "${cleanId}". Please sign up first.` });
      }
      if (!verifyPassword(cleanPass, String(userRow.password_hash), String(userRow.password_salt))) {
        return res.status(401).json({ error: "Incorrect password for this User ID. Please try again." });
      }

      const token = signToken(cleanId);
      return res.json({ token, user: formatUserRow(userRow) });
    } catch (err: any) {
      console.error("Login error:", err);
      return res.status(500).json({ error: "Login failed." });
    }
  });

  // ── Session Check ───────────────────────────────────────────────────────────
  router.get(["/api/auth/me", "/auth/me"], requireAuth, async (req, res) => {
    const userId = (req as any).authUserId as string;
    const db = await getDatabase();
    await ensureUserLoadedFromCloud(db, userId);
    const userRow = queryOne(db, "SELECT * FROM users WHERE user_id = ?", [userId]);
    if (!userRow) {
      return res.status(404).json({ error: "User record not found in SQL store." });
    }
    return res.json({ user: formatUserRow(userRow) });
  });

  // ── Full Dashboard Summary (Profile + All Saved History) ────────────────────
  router.get(["/api/dashboard/summary", "/dashboard/summary"], requireAuth, async (req, res) => {
    const userId = (req as any).authUserId as string;
    const db = await getDatabase();
    await ensureUserLoadedFromCloud(db, userId);
    const userRow = queryOne(db, "SELECT * FROM users WHERE user_id = ?", [userId]);
    if (!userRow) {
      return res.status(404).json({ error: "User profile not found." });
    }

    const checkups = queryAll(
      db,
      "SELECT * FROM symptom_checkups WHERE user_id = ? ORDER BY created_at DESC, id DESC",
      [userId]
    ).map((r) => ({
      id: Number(r.id),
      region: String(r.region),
      symptoms: safeJsonParse(r.symptoms_json, []),
      severity: Number(r.severity),
      duration: String(r.duration),
      customNotes: String(r.custom_notes || ""),
      emergency: Boolean(r.emergency),
      conditions: safeJsonParse(r.conditions_json, []),
      tips: safeJsonParse(r.tips_json, []),
      specialties: safeJsonParse(r.specialties_json, []),
      createdAt: String(r.created_at),
    }));

    const medicines = queryAll(
      db,
      "SELECT * FROM medicine_scans WHERE user_id = ? ORDER BY created_at DESC, id DESC",
      [userId]
    ).map((r) => ({
      id: Number(r.id),
      medicineName: String(r.medicine_name),
      genericName: String(r.generic_name || ""),
      dosage: String(r.dosage || ""),
      frequency: String(r.frequency || ""),
      ocrText: String(r.ocr_text || ""),
      predictedBrand: String(r.predicted_brand || ""),
      confidence: Number(r.confidence || 0),
      source: String(r.source || ""),
      notes: String(r.notes || ""),
      createdAt: String(r.created_at),
    }));

    const voices = queryAll(
      db,
      "SELECT * FROM voice_transcripts WHERE user_id = ? ORDER BY created_at DESC, id DESC",
      [userId]
    ).map((r) => ({
      id: Number(r.id),
      transcript: String(r.transcript),
      language: String(r.language || "English"),
      mappedTerm: String(r.mapped_term || ""),
      detectedSymptoms: safeJsonParse(r.detected_symptoms_json, []),
      suggestedRegion: String(r.suggested_region || ""),
      notes: String(r.notes || ""),
      createdAt: String(r.created_at),
    }));

    const factChecks = queryAll(
      db,
      "SELECT * FROM fact_checks WHERE user_id = ? ORDER BY created_at DESC, id DESC",
      [userId]
    ).map((r) => ({
      id: Number(r.id),
      claim: String(r.claim),
      verdict: String(r.verdict || ""),
      explanation: String(r.explanation || ""),
      evidenceSource: String(r.evidence_source || ""),
      notes: String(r.notes || ""),
      createdAt: String(r.created_at),
    }));

    const chats = queryAll(
      db,
      "SELECT * FROM ai_chat_history WHERE user_id = ? ORDER BY created_at DESC, id DESC",
      [userId]
    ).map((r) => ({
      id: Number(r.id),
      userMessage: String(r.user_message),
      assistantResponse: String(r.assistant_response),
      provider: String(r.provider || "clinical-engine"),
      notes: String(r.notes || ""),
      createdAt: String(r.created_at),
    }));

    return res.json({
      user: formatUserRow(userRow),
      checkups,
      medicines,
      voices,
      factChecks,
      chats,
    });
  });

  // ── Restore Snapshot (handles ephemeral /tmp resets on serverless) ──────────
  router.post(["/api/dashboard/restore", "/dashboard/restore"], requireAuth, async (req, res) => {
    const userId = (req as any).authUserId as string;
    const { user, checkups = [], medicines = [], voices = [], factChecks = [], chats = [] } = req.body || {};
    const db = await getDatabase();
    await ensureUserLoadedFromCloud(db, userId, true);
    const existing = queryOne(db, "SELECT id FROM users WHERE user_id = ?", [userId]);
    if (existing) {
      return res.json({ restored: false });
    }

    const now = new Date().toISOString();
    const { hash, salt } = hashPassword(crypto.randomBytes(16).toString("hex"));
    runSql(
      db,
      `INSERT INTO users (user_id, password_hash, password_salt, full_name, age, gender, blood_group, illnesses, allergies, emergency_contact, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        hash,
        salt,
        String(user?.fullName || userId),
        Number(user?.age || 0),
        String(user?.gender || ""),
        String(user?.bloodGroup || ""),
        String(user?.illnesses || ""),
        String(user?.allergies || ""),
        String(user?.emergencyContact || ""),
        String(user?.createdAt || now),
        now,
      ]
    );

    for (const c of checkups) {
      runSql(
        db,
        `INSERT INTO symptom_checkups (user_id, region, symptoms_json, severity, duration, custom_notes, emergency, conditions_json, tips_json, specialties_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          userId,
          String(c.region || ""),
          JSON.stringify(c.symptoms || []),
          Number(c.severity || 0),
          String(c.duration || ""),
          String(c.customNotes || ""),
          c.emergency ? 1 : 0,
          JSON.stringify(c.conditions || []),
          JSON.stringify(c.tips || []),
          JSON.stringify(c.specialties || []),
          String(c.createdAt || now),
        ]
      );
    }
    for (const m of medicines) {
      runSql(
        db,
        `INSERT INTO medicine_scans (user_id, medicine_name, generic_name, dosage, frequency, ocr_text, predicted_brand, confidence, source, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          userId,
          String(m.medicineName || ""),
          String(m.genericName || ""),
          String(m.dosage || ""),
          String(m.frequency || ""),
          String(m.ocrText || ""),
          String(m.predictedBrand || ""),
          Number(m.confidence || 0),
          String(m.source || ""),
          String(m.notes || ""),
          String(m.createdAt || now),
        ]
      );
    }
    for (const v of voices) {
      runSql(
        db,
        `INSERT INTO voice_transcripts (user_id, transcript, language, mapped_term, detected_symptoms_json, suggested_region, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          userId,
          String(v.transcript || ""),
          String(v.language || "English"),
          String(v.mappedTerm || ""),
          JSON.stringify(v.detectedSymptoms || []),
          String(v.suggestedRegion || ""),
          String(v.notes || ""),
          String(v.createdAt || now),
        ]
      );
    }
    for (const f of factChecks) {
      runSql(
        db,
        `INSERT INTO fact_checks (user_id, claim, verdict, explanation, evidence_source, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          userId,
          String(f.claim || ""),
          String(f.verdict || ""),
          String(f.explanation || ""),
          String(f.evidenceSource || ""),
          String(f.notes || ""),
          String(f.createdAt || now),
        ]
      );
    }
    for (const ch of chats) {
      runSql(
        db,
        `INSERT INTO ai_chat_history (user_id, user_message, assistant_response, provider, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          userId,
          String(ch.userMessage || ""),
          String(ch.assistantResponse || ""),
          String(ch.provider || "clinical-engine"),
          String(ch.notes || ""),
          String(ch.createdAt || now),
        ]
      );
    }
    await syncUserToCloud(db, userId);
    return res.json({ restored: true });
  });

  // ── Update User Health Profile ──────────────────────────────────────────────
  router.put(["/api/dashboard/profile", "/dashboard/profile"], requireAuth, async (req, res) => {
    const userId = (req as any).authUserId as string;
    const { fullName, age, gender, bloodGroup, illnesses, allergies, emergencyContact } = req.body || {};
    const db = await getDatabase();
    await ensureUserLoadedFromCloud(db, userId);
    const now = new Date().toISOString();

    runSql(
      db,
      `UPDATE users SET full_name = ?, age = ?, gender = ?, blood_group = ?, illnesses = ?, allergies = ?, emergency_contact = ?, updated_at = ? WHERE user_id = ?`,
      [
        String(fullName || "").trim(),
        Math.max(0, Number(age) || 0),
        String(gender || "").trim(),
        String(bloodGroup || "").trim(),
        String(illnesses || "").trim(),
        String(allergies || "").trim(),
        String(emergencyContact || "").trim(),
        now,
        userId,
      ]
    );
    await syncUserToCloud(db, userId);
    const updated = queryOne(db, "SELECT * FROM users WHERE user_id = ?", [userId]);
    return res.json({ user: updated ? formatUserRow(updated) : null });
  });

  // ── Symptom Checkups CRUD ───────────────────────────────────────────────────
  router.post(["/api/dashboard/checkups", "/dashboard/checkups"], requireAuth, async (req, res) => {
    const userId = (req as any).authUserId as string;
    const { region, symptoms, severity, duration, customNotes, emergency, conditions, tips, specialties } = req.body || {};
    const db = await getDatabase();
    await ensureUserLoadedFromCloud(db, userId);
    const now = new Date().toISOString();
    const id = runSql(
      db,
      `INSERT INTO symptom_checkups (user_id, region, symptoms_json, severity, duration, custom_notes, emergency, conditions_json, tips_json, specialties_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        String(region || "General"),
        JSON.stringify(symptoms || []),
        Number(severity || 0),
        String(duration || ""),
        String(customNotes || ""),
        emergency ? 1 : 0,
        JSON.stringify(conditions || []),
        JSON.stringify(tips || []),
        JSON.stringify(specialties || []),
        now,
      ]
    );
    await syncUserToCloud(db, userId);
    return res.status(201).json({ id, createdAt: now });
  });

  router.put(["/api/dashboard/checkups/:id", "/dashboard/checkups/:id"], requireAuth, async (req, res) => {
    const userId = (req as any).authUserId as string;
    const id = Number(req.params.id);
    const { region, severity, duration, customNotes } = req.body || {};
    const db = await getDatabase();
    await ensureUserLoadedFromCloud(db, userId);
    runSql(
      db,
      `UPDATE symptom_checkups SET region = ?, severity = ?, duration = ?, custom_notes = ? WHERE id = ? AND user_id = ?`,
      [String(region || "General"), Number(severity || 0), String(duration || ""), String(customNotes || ""), id, userId]
    );
    await syncUserToCloud(db, userId);
    return res.json({ ok: true });
  });

  router.delete(["/api/dashboard/checkups/:id", "/dashboard/checkups/:id"], requireAuth, async (req, res) => {
    const userId = (req as any).authUserId as string;
    const db = await getDatabase();
    await ensureUserLoadedFromCloud(db, userId);
    runSql(db, "DELETE FROM symptom_checkups WHERE id = ? AND user_id = ?", [Number(req.params.id), userId]);
    await syncUserToCloud(db, userId);
    return res.json({ ok: true });
  });

  // ── Medicine Scans & Transcripts CRUD ───────────────────────────────────────
  router.post(["/api/dashboard/medicines", "/dashboard/medicines"], requireAuth, async (req, res) => {
    const userId = (req as any).authUserId as string;
    const { medicineName, genericName, dosage, frequency, ocrText, predictedBrand, confidence, source, notes } = req.body || {};
    const db = await getDatabase();
    await ensureUserLoadedFromCloud(db, userId);
    const now = new Date().toISOString();
    const id = runSql(
      db,
      `INSERT INTO medicine_scans (user_id, medicine_name, generic_name, dosage, frequency, ocr_text, predicted_brand, confidence, source, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        String(medicineName || ""),
        String(genericName || ""),
        String(dosage || ""),
        String(frequency || ""),
        String(ocrText || ""),
        String(predictedBrand || ""),
        Number(confidence || 0),
        String(source || ""),
        String(notes || ""),
        now,
      ]
    );
    await syncUserToCloud(db, userId);
    return res.status(201).json({ id, createdAt: now });
  });

  router.put(["/api/dashboard/medicines/:id", "/dashboard/medicines/:id"], requireAuth, async (req, res) => {
    const userId = (req as any).authUserId as string;
    const id = Number(req.params.id);
    const { medicineName, genericName, dosage, frequency, ocrText, notes } = req.body || {};
    const db = await getDatabase();
    await ensureUserLoadedFromCloud(db, userId);
    runSql(
      db,
      `UPDATE medicine_scans SET medicine_name = ?, generic_name = ?, dosage = ?, frequency = ?, ocr_text = ?, notes = ? WHERE id = ? AND user_id = ?`,
      [
        String(medicineName || ""),
        String(genericName || ""),
        String(dosage || ""),
        String(frequency || ""),
        String(ocrText || ""),
        String(notes || ""),
        id,
        userId,
      ]
    );
    await syncUserToCloud(db, userId);
    return res.json({ ok: true });
  });

  router.delete(["/api/dashboard/medicines/:id", "/dashboard/medicines/:id"], requireAuth, async (req, res) => {
    const userId = (req as any).authUserId as string;
    const db = await getDatabase();
    await ensureUserLoadedFromCloud(db, userId);
    runSql(db, "DELETE FROM medicine_scans WHERE id = ? AND user_id = ?", [Number(req.params.id), userId]);
    await syncUserToCloud(db, userId);
    return res.json({ ok: true });
  });

  // ── Voice Transcripts CRUD ──────────────────────────────────────────────────
  router.post(["/api/dashboard/voices", "/dashboard/voices"], requireAuth, async (req, res) => {
    const userId = (req as any).authUserId as string;
    const { transcript, language, mappedTerm, detectedSymptoms, suggestedRegion, notes } = req.body || {};
    const db = await getDatabase();
    await ensureUserLoadedFromCloud(db, userId);
    const now = new Date().toISOString();
    const id = runSql(
      db,
      `INSERT INTO voice_transcripts (user_id, transcript, language, mapped_term, detected_symptoms_json, suggested_region, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        String(transcript || ""),
        String(language || "English"),
        String(mappedTerm || ""),
        JSON.stringify(detectedSymptoms || []),
        String(suggestedRegion || ""),
        String(notes || ""),
        now,
      ]
    );
    await syncUserToCloud(db, userId);
    return res.status(201).json({ id, createdAt: now });
  });

  router.put(["/api/dashboard/voices/:id", "/dashboard/voices/:id"], requireAuth, async (req, res) => {
    const userId = (req as any).authUserId as string;
    const id = Number(req.params.id);
    const { transcript, suggestedRegion, notes } = req.body || {};
    const db = await getDatabase();
    await ensureUserLoadedFromCloud(db, userId);
    runSql(
      db,
      `UPDATE voice_transcripts SET transcript = ?, suggested_region = ?, notes = ? WHERE id = ? AND user_id = ?`,
      [String(transcript || ""), String(suggestedRegion || ""), String(notes || ""), id, userId]
    );
    await syncUserToCloud(db, userId);
    return res.json({ ok: true });
  });

  router.delete(["/api/dashboard/voices/:id", "/dashboard/voices/:id"], requireAuth, async (req, res) => {
    const userId = (req as any).authUserId as string;
    const db = await getDatabase();
    await ensureUserLoadedFromCloud(db, userId);
    runSql(db, "DELETE FROM voice_transcripts WHERE id = ? AND user_id = ?", [Number(req.params.id), userId]);
    await syncUserToCloud(db, userId);
    return res.json({ ok: true });
  });

  // ── Fact Checks CRUD ────────────────────────────────────────────────────────
  router.post(["/api/dashboard/facts", "/dashboard/facts"], requireAuth, async (req, res) => {
    const userId = (req as any).authUserId as string;
    const { claim, verdict, explanation, evidenceSource, notes } = req.body || {};
    const db = await getDatabase();
    await ensureUserLoadedFromCloud(db, userId);
    const now = new Date().toISOString();
    const id = runSql(
      db,
      `INSERT INTO fact_checks (user_id, claim, verdict, explanation, evidence_source, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [userId, String(claim || ""), String(verdict || ""), String(explanation || ""), String(evidenceSource || ""), String(notes || ""), now]
    );
    await syncUserToCloud(db, userId);
    return res.status(201).json({ id, createdAt: now });
  });

  router.put(["/api/dashboard/facts/:id", "/dashboard/facts/:id"], requireAuth, async (req, res) => {
    const userId = (req as any).authUserId as string;
    const id = Number(req.params.id);
    const { claim, notes } = req.body || {};
    const db = await getDatabase();
    await ensureUserLoadedFromCloud(db, userId);
    runSql(db, `UPDATE fact_checks SET claim = ?, notes = ? WHERE id = ? AND user_id = ?`, [
      String(claim || ""),
      String(notes || ""),
      id,
      userId,
    ]);
    await syncUserToCloud(db, userId);
    return res.json({ ok: true });
  });

  router.delete(["/api/dashboard/facts/:id", "/dashboard/facts/:id"], requireAuth, async (req, res) => {
    const userId = (req as any).authUserId as string;
    const db = await getDatabase();
    await ensureUserLoadedFromCloud(db, userId);
    runSql(db, "DELETE FROM fact_checks WHERE id = ? AND user_id = ?", [Number(req.params.id), userId]);
    await syncUserToCloud(db, userId);
    return res.json({ ok: true });
  });

  // ── Clinical AI Chat History CRUD ───────────────────────────────────────────
  router.post(["/api/dashboard/chats", "/dashboard/chats"], requireAuth, async (req, res) => {
    const userId = (req as any).authUserId as string;
    const { userMessage, assistantResponse, provider, notes } = req.body || {};
    const db = await getDatabase();
    await ensureUserLoadedFromCloud(db, userId);
    const now = new Date().toISOString();
    const id = runSql(
      db,
      `INSERT INTO ai_chat_history (user_id, user_message, assistant_response, provider, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [userId, String(userMessage || ""), String(assistantResponse || ""), String(provider || "clinical-engine"), String(notes || ""), now]
    );
    await syncUserToCloud(db, userId);
    return res.status(201).json({ id, createdAt: now });
  });

  router.put(["/api/dashboard/chats/:id", "/dashboard/chats/:id"], requireAuth, async (req, res) => {
    const userId = (req as any).authUserId as string;
    const id = Number(req.params.id);
    const { notes } = req.body || {};
    const db = await getDatabase();
    await ensureUserLoadedFromCloud(db, userId);
    runSql(db, `UPDATE ai_chat_history SET notes = ? WHERE id = ? AND user_id = ?`, [String(notes || ""), id, userId]);
    await syncUserToCloud(db, userId);
    return res.json({ ok: true });
  });

  router.delete(["/api/dashboard/chats/:id", "/dashboard/chats/:id"], requireAuth, async (req, res) => {
    const userId = (req as any).authUserId as string;
    const db = await getDatabase();
    await ensureUserLoadedFromCloud(db, userId);
    runSql(db, "DELETE FROM ai_chat_history WHERE id = ? AND user_id = ?", [Number(req.params.id), userId]);
    await syncUserToCloud(db, userId);
    return res.json({ ok: true });
  });

  return router;
}
