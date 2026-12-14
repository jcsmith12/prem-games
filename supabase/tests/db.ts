import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Client, types } from "pg";

// bigint ids and counts as numbers (all well within 2^53 here).
types.setTypeParser(20, Number);

const ROOT = join(__dirname, "..");
const files = [
  join(ROOT, "tests", "supabase-shim.sql"),
  join(ROOT, "migrations", "20261210000001_schema.sql"),
  join(ROOT, "migrations", "20261211000002_pab_entries_in.sql"),
  join(ROOT, "migrations", "20261211000003_notifications.sql"),
  join(ROOT, "migrations", "20261212000001_per_club_lock.sql"),
  join(ROOT, "migrations", "20261214000001_push.sql"),
  join(ROOT, "seed.sql"),
];

/** Creates a throwaway database with the shim, migrations and seed applied. */
export async function createTestDatabase(adminUrl: string) {
  const name = `prem_test_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  const admin = new Client({ connectionString: adminUrl });
  await admin.connect();
  await admin.query(`create database ${name}`);

  const url = new URL(adminUrl);
  url.pathname = `/${name}`;
  const db = new Client({ connectionString: url.toString() });
  await db.connect();
  // Roles are cluster-wide, so test files setting up in parallel would race to
  // create them in the shim. Serialise setup with an advisory lock taken in the
  // shared admin database (advisory locks are per database).
  await admin.query("select pg_advisory_lock(727001)");
  try {
    for (const f of files) await db.query(readFileSync(f, "utf8"));
  } finally {
    await admin.query("select pg_advisory_unlock(727001)");
    await admin.end();
  }

  return {
    db,
    async drop() {
      await db.end();
      const a = new Client({ connectionString: adminUrl });
      await a.connect();
      await a.query(`drop database if exists ${name} with (force)`);
      await a.end();
    },
  };
}

export interface Caller {
  sub: string;
  email: string;
}

/**
 * Runs `fn` as a signed-in end user (role `authenticated`, like PostgREST),
 * inside a transaction that is always rolled back.
 */
export async function asUser<T>(db: Client, who: Caller, fn: () => Promise<T>): Promise<T> {
  await db.query("begin");
  try {
    await db.query("select set_config('request.jwt.claim.sub', $1, true)", [who.sub]);
    await db.query("select set_config('request.jwt.claim.email', $1, true)", [who.email]);
    await db.query("set local role authenticated");
    return await fn();
  } finally {
    await db.query("rollback");
  }
}
