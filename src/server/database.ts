import fs from "fs";
import path from "path";
import initSqlJs, { SqlJsDatabase } from "sql.js";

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
