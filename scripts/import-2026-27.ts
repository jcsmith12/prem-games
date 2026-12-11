// Usage: node scripts/import-2026-27.ts [--force | --fix-pab] > import.sql
// Prints the SQL that imports the 2026-27 season so far; paste it into the
// Supabase SQL editor after the full fixture sync has run.
import { readFileSync } from "node:fs";
import { buildImportSql, type Seed } from "../lib/import/season-sql.ts";

const seed = JSON.parse(
  readFileSync(new URL("../data/seed-2026-27.json", import.meta.url), "utf8"),
) as Seed;
process.stdout.write(
  buildImportSql(seed, {
    force: process.argv.includes("--force"),
    pabOnly: process.argv.includes("--fix-pab"),
  }),
);
