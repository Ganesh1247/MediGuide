import fs from "fs";
import path from "path";
import initSqlJs, { SqlJsDatabase } from "sql.js";
import { put, get } from "@vercel/blob";
import { ensureEnvLoaded } from "./aiClients";

let dbInstance: SqlJsDatabase | null = null;
let initPromise: Promise<SqlJsDatabase> | null = null;

function resolveDbPath(): string {
  if (process.env.VERCEL === "1") {
    return "/tmp/medizen.sqlite";
  }
  const dir = path.join(process.cwd(), "data");
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return path.join(dir, "medizen.sqlite");
}

function resolveWasmPath(file: string): string {
  const candidates = [
    path.join(process.cwd(), "node_modules", "sql.js", "dist", file),
  ];
  if (typeof __dirname !== "undefined") {
    candidates.push(
      path.join(__dirname, "..", "node_modules", "sql.js", "dist", file),
      path.join(__dirname, "..", "..", "node_modules", "sql.js", "dist", file)
    );
  }
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return file;
}

export function persistDatabase(): void {
  if (!dbInstance) return;
  try {
    const dbPath = resolveDbPath();
    const data = dbInstance.export();
    fs.writeFileSync(dbPath, Buffer.from(data));
  } catch (err) {
    console.warn("SQLite persistence warning:", err);
  }
}

export async function getDatabase(): Promise<SqlJsDatabase> {
  if (dbInstance) return dbInstance;
  if (!initPromise) {
    initPromise = (async () => {
      const SQL = await initSqlJs({
        locateFile: (file) => resolveWasmPath(file),
      });
      const dbPath = resolveDbPath();
      let db: SqlJsDatabase;
      if (fs.existsSync(dbPath)) {
        const buffer = fs.readFileSync(dbPath);
        db = new SQL.Database(buffer);
      } else {
        db = new SQL.Database();
      }

      db.run(`
        CREATE TABLE IF NOT EXISTS users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id TEXT UNIQUE NOT NULL,
          password_hash TEXT NOT NULL,
          password_salt TEXT NOT NULL,
          full_name TEXT NOT NULL DEFAULT '',
          age INTEGER DEFAULT 0,
          gender TEXT DEFAULT '',
          blood_group TEXT DEFAULT '',
          illnesses TEXT DEFAULT '',
          allergies TEXT DEFAULT '',
          emergency_contact TEXT DEFAULT '',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS symptom_checkups (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id TEXT NOT NULL,
          region TEXT NOT NULL,
          symptoms_json TEXT NOT NULL DEFAULT '[]',
          severity INTEGER NOT NULL DEFAULT 1,
          duration TEXT NOT NULL DEFAULT '',
          custom_notes TEXT DEFAULT '',
          emergency INTEGER NOT NULL DEFAULT 0,
          conditions_json TEXT NOT NULL DEFAULT '[]',
          tips_json TEXT NOT NULL DEFAULT '[]',
          specialties_json TEXT NOT NULL DEFAULT '[]',
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS medicine_scans (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id TEXT NOT NULL,
          medicine_name TEXT NOT NULL,
          generic_name TEXT DEFAULT '',
          dosage TEXT DEFAULT '',
          frequency TEXT DEFAULT '',
          ocr_text TEXT DEFAULT '',
          predicted_brand TEXT DEFAULT '',
          confidence REAL DEFAULT 0,
          source TEXT DEFAULT '',
          notes TEXT DEFAULT '',
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS voice_transcripts (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id TEXT NOT NULL,
          transcript TEXT NOT NULL,
          language TEXT DEFAULT 'English',
          mapped_term TEXT DEFAULT '',
          detected_symptoms_json TEXT NOT NULL DEFAULT '[]',
          suggested_region TEXT DEFAULT '',
          notes TEXT DEFAULT '',
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS fact_checks (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id TEXT NOT NULL,
          claim TEXT NOT NULL,
          verdict TEXT DEFAULT '',
          explanation TEXT DEFAULT '',
          evidence_source TEXT DEFAULT '',
          notes TEXT DEFAULT '',
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS ai_chat_history (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id TEXT NOT NULL,
          user_message TEXT NOT NULL,
          assistant_response TEXT NOT NULL,
          provider TEXT DEFAULT 'clinical-engine',
          notes TEXT DEFAULT '',
          created_at TEXT NOT NULL
        );
      `);

      dbInstance = db;
      persistDatabase();
      return db;
    })();
  }
  return initPromise;
}

export function queryAll(db: SqlJsDatabase, sql: string, params: any[] = []): Record<string, any>[] {
  const stmt = db.prepare(sql);
  if (params.length > 0) stmt.bind(params);
  const rows: Record<string, any>[] = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject());
  }
  stmt.free();
  return rows;
}

export function queryOne(db: SqlJsDatabase, sql: string, params: any[] = []): Record<string, any> | null {
  const rows = queryAll(db, sql, params);
  return rows[0] || null;
}

export function runSql(db: SqlJsDatabase, sql: string, params: any[] = []): number {
  db.run(sql, params);
  const idRow = queryOne(db, "SELECT last_insert_rowid() AS id");
  persistDatabase();
  return Number(idRow?.id || 0);
}

function hasBlobStorage(): boolean {
  ensureEnvLoaded();
  return Boolean((process.env.BLOB_READ_WRITE_TOKEN || "").trim());
}

function getUserBlobPathname(rawUserId: string): string {
  const cleanId = rawUserId.trim().toLowerCase();
  const encoded = Buffer.from(cleanId, "utf8").toString("hex");
  return `medizen-users/${encoded}.json`;
}

/**
 * Persists a user's complete SQLite row + all 5 activity tables to private Vercel Blob storage
 * so logins, edits, and checkups work seamlessly across sign-outs, cold starts, and different devices.
 */
export async function syncUserToCloud(db: SqlJsDatabase, rawUserId: string): Promise<void> {
  if (!hasBlobStorage()) return;
  const cleanId = rawUserId.trim().toLowerCase();
  if (!cleanId) return;

  try {
    const userRow = queryOne(db, "SELECT * FROM users WHERE user_id = ?", [cleanId]);
    if (!userRow) return;

    const payload = {
      version: 1,
      syncedAt: new Date().toISOString(),
      user: userRow,
      checkups: queryAll(db, "SELECT * FROM symptom_checkups WHERE user_id = ?", [cleanId]),
      medicines: queryAll(db, "SELECT * FROM medicine_scans WHERE user_id = ?", [cleanId]),
      voices: queryAll(db, "SELECT * FROM voice_transcripts WHERE user_id = ?", [cleanId]),
      factChecks: queryAll(db, "SELECT * FROM fact_checks WHERE user_id = ?", [cleanId]),
      chats: queryAll(db, "SELECT * FROM ai_chat_history WHERE user_id = ?", [cleanId]),
    };

    await put(getUserBlobPathname(cleanId), JSON.stringify(payload), {
      access: "private",
      allowOverwrite: true,
      addRandomSuffix: false,
      contentType: "application/json",
    });
  } catch (err: any) {
    console.warn("Cloud blob user sync warning:", err?.message || err);
  }
}

/**
 * Hydrates a user's SQLite rows from Vercel Blob into the active SQLite database instance
 * whenever the user logs in from another mobile device or a fresh serverless container starts.
 */
export async function ensureUserLoadedFromCloud(
  db: SqlJsDatabase,
  rawUserId: string,
  forceRefresh = false
): Promise<boolean> {
  const cleanId = rawUserId.trim().toLowerCase();
  if (!cleanId) return false;

  const existingLocal = queryOne(db, "SELECT id FROM users WHERE user_id = ?", [cleanId]);
  if (existingLocal && !forceRefresh) {
    return true;
  }

  if (!hasBlobStorage()) {
    return Boolean(existingLocal);
  }

  try {
    const blobRes = await get(getUserBlobPathname(cleanId), {
      access: "private",
      useCache: false,
    });
    if (!blobRes || blobRes.statusCode !== 200 || !blobRes.stream) {
      return Boolean(existingLocal);
    }

    const rawText = await new Response(blobRes.stream).text();
    const bundle = JSON.parse(rawText);
    const u = bundle?.user;
    if (!u || String(u.user_id || "").toLowerCase() !== cleanId) {
      return Boolean(existingLocal);
    }

    // Replace local rows atomically with authoritative cloud snapshot (preserving IDs & scrypt hashes)
    db.run("DELETE FROM symptom_checkups WHERE user_id = ?", [cleanId]);
    db.run("DELETE FROM medicine_scans WHERE user_id = ?", [cleanId]);
    db.run("DELETE FROM voice_transcripts WHERE user_id = ?", [cleanId]);
    db.run("DELETE FROM fact_checks WHERE user_id = ?", [cleanId]);
    db.run("DELETE FROM ai_chat_history WHERE user_id = ?", [cleanId]);
    db.run("DELETE FROM users WHERE user_id = ?", [cleanId]);

    db.run(
      `INSERT INTO users (user_id, password_hash, password_salt, full_name, age, gender, blood_group, illnesses, allergies, emergency_contact, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        cleanId,
        String(u.password_hash || ""),
        String(u.password_salt || ""),
        String(u.full_name || ""),
        Number(u.age || 0),
        String(u.gender || ""),
        String(u.blood_group || ""),
        String(u.illnesses || ""),
        String(u.allergies || ""),
        String(u.emergency_contact || ""),
        String(u.created_at || new Date().toISOString()),
        String(u.updated_at || new Date().toISOString()),
      ]
    );

    for (const c of bundle.checkups || []) {
      db.run(
        `INSERT OR REPLACE INTO symptom_checkups (id, user_id, region, symptoms_json, severity, duration, custom_notes, emergency, conditions_json, tips_json, specialties_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          Number(c.id),
          cleanId,
          String(c.region || "General"),
          String(c.symptoms_json || "[]"),
          Number(c.severity || 1),
          String(c.duration || ""),
          String(c.custom_notes || ""),
          Number(c.emergency || 0),
          String(c.conditions_json || "[]"),
          String(c.tips_json || "[]"),
          String(c.specialties_json || "[]"),
          String(c.created_at || new Date().toISOString()),
        ]
      );
    }
    for (const m of bundle.medicines || []) {
      db.run(
        `INSERT OR REPLACE INTO medicine_scans (id, user_id, medicine_name, generic_name, dosage, frequency, ocr_text, predicted_brand, confidence, source, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          Number(m.id),
          cleanId,
          String(m.medicine_name || ""),
          String(m.generic_name || ""),
          String(m.dosage || ""),
          String(m.frequency || ""),
          String(m.ocr_text || ""),
          String(m.predicted_brand || ""),
          Number(m.confidence || 0),
          String(m.source || ""),
          String(m.notes || ""),
          String(m.created_at || new Date().toISOString()),
        ]
      );
    }
    for (const v of bundle.voices || []) {
      db.run(
        `INSERT OR REPLACE INTO voice_transcripts (id, user_id, transcript, language, mapped_term, detected_symptoms_json, suggested_region, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          Number(v.id),
          cleanId,
          String(v.transcript || ""),
          String(v.language || "English"),
          String(v.mapped_term || ""),
          String(v.detected_symptoms_json || "[]"),
          String(v.suggested_region || ""),
          String(v.notes || ""),
          String(v.created_at || new Date().toISOString()),
        ]
      );
    }
    for (const f of bundle.factChecks || []) {
      db.run(
        `INSERT OR REPLACE INTO fact_checks (id, user_id, claim, verdict, explanation, evidence_source, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          Number(f.id),
          cleanId,
          String(f.claim || ""),
          String(f.verdict || ""),
          String(f.explanation || ""),
          String(f.evidence_source || ""),
          String(f.notes || ""),
          String(f.created_at || new Date().toISOString()),
        ]
      );
    }
    for (const ch of bundle.chats || []) {
      db.run(
        `INSERT OR REPLACE INTO ai_chat_history (id, user_id, user_message, assistant_response, provider, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          Number(ch.id),
          cleanId,
          String(ch.user_message || ""),
          String(ch.assistant_response || ""),
          String(ch.provider || "clinical-engine"),
          String(ch.notes || ""),
          String(ch.created_at || new Date().toISOString()),
        ]
      );
    }

    persistDatabase();
    return true;
  } catch (err: any) {
    // 404/BlobNotFoundError simply means user hasn't registered yet in cloud store
    if (!String(err?.message || "").toLowerCase().includes("not found")) {
      console.warn("Cloud blob hydration note:", err?.message || err);
    }
    return Boolean(existingLocal);
  }
}
