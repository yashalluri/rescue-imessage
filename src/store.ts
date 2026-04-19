import Database from "better-sqlite3";
import path from "node:path";
import fs from "node:fs";
import type { Flavor, Profile, Rescue, RescueStatus } from "./types.js";

interface RescueRow {
  id: number;
  user_chat_id: string;
  requested_at: string;
  fire_at: string;
  flavor: string | null;
  excuse_text: string;
  status: RescueStatus;
  scheduler_job_id: string | null;
  fired_at: string | null;
}

export class Store {
  private db: Database.Database;

  constructor(dbPath: string) {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    this.db = new Database(dbPath);
    this.db.pragma("journal_mode = WAL");
    this.migrate();
  }

  private migrate() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS rescues (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_chat_id TEXT NOT NULL,
        requested_at TEXT NOT NULL,
        fire_at TEXT NOT NULL,
        flavor TEXT,
        excuse_text TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        scheduler_job_id TEXT,
        fired_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_rescues_status ON rescues(status);
      CREATE INDEX IF NOT EXISTS idx_rescues_fire_at ON rescues(fire_at);

      CREATE TABLE IF NOT EXISTS profile (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        context TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
  }

  insertRescue(opts: {
    userChatId: string;
    fireAt: string;
    flavor: Flavor;
    excuseText: string;
  }): number {
    const info = this.db
      .prepare(
        "INSERT INTO rescues (user_chat_id, requested_at, fire_at, flavor, excuse_text) VALUES (?, ?, ?, ?, ?)",
      )
      .run(
        opts.userChatId,
        new Date().toISOString(),
        opts.fireAt,
        opts.flavor,
        opts.excuseText,
      );
    return Number(info.lastInsertRowid);
  }

  setSchedulerJobId(id: number, jobId: string) {
    this.db.prepare("UPDATE rescues SET scheduler_job_id = ? WHERE id = ?").run(jobId, id);
  }

  markFired(id: number) {
    this.db
      .prepare("UPDATE rescues SET status = 'fired', fired_at = ? WHERE id = ?")
      .run(new Date().toISOString(), id);
  }

  markCancelled(id: number) {
    this.db.prepare("UPDATE rescues SET status = 'cancelled' WHERE id = ?").run(id);
  }

  getLatestPending(userChatId: string): Rescue | null {
    const row = this.db
      .prepare(
        "SELECT * FROM rescues WHERE user_chat_id = ? AND status = 'pending' ORDER BY id DESC LIMIT 1",
      )
      .get(userChatId) as RescueRow | undefined;
    return row ? this.toRescue(row) : null;
  }

  listPending(): Rescue[] {
    const rows = this.db
      .prepare("SELECT * FROM rescues WHERE status = 'pending' ORDER BY fire_at ASC")
      .all() as RescueRow[];
    return rows.map((r) => this.toRescue(r));
  }

  recentExcuses(userChatId: string, limit = 5): string[] {
    const rows = this.db
      .prepare(
        "SELECT excuse_text FROM rescues WHERE user_chat_id = ? ORDER BY id DESC LIMIT ?",
      )
      .all(userChatId, limit) as Array<{ excuse_text: string }>;
    return rows.map((r) => r.excuse_text);
  }

  history(userChatId: string, limit = 5): Rescue[] {
    const rows = this.db
      .prepare(
        "SELECT * FROM rescues WHERE user_chat_id = ? ORDER BY id DESC LIMIT ?",
      )
      .all(userChatId, limit) as RescueRow[];
    return rows.map((r) => this.toRescue(r));
  }

  setProfile(context: string) {
    this.db
      .prepare(
        "INSERT OR REPLACE INTO profile (id, context, updated_at) VALUES (1, ?, ?)",
      )
      .run(context, new Date().toISOString());
  }

  getProfile(): Profile | null {
    const row = this.db.prepare("SELECT context, updated_at FROM profile WHERE id = 1").get() as
      | { context: string; updated_at: string }
      | undefined;
    return row ? { context: row.context, updatedAt: row.updated_at } : null;
  }

  private toRescue(r: RescueRow): Rescue {
    return {
      id: r.id,
      userChatId: r.user_chat_id,
      requestedAt: r.requested_at,
      fireAt: r.fire_at,
      flavor: (r.flavor as Flavor) ?? null,
      excuseText: r.excuse_text,
      status: r.status,
      schedulerJobId: r.scheduler_job_id,
      firedAt: r.fired_at,
    };
  }

  close() {
    this.db.close();
  }
}
