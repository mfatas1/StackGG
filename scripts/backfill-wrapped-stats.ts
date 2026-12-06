/**
 * Fill enemy_missing_pings / ended_in_surrender on every stored participant row from
 * matches.raw. Rows are matched by (match, champion), not PUUID: raw JSON keeps the
 * PUUIDs of whichever API key fetched it. Safe to re-run.
 *
 * Runs once per database: it records itself in `script_runs` and skips after that (new
 * games are written correctly by ingest). start-web.mjs calls it on every boot; pass
 * --force to run it again anyway.
 *
 *   npx tsx scripts/backfill-wrapped-stats.ts [--force]
 */
import { config } from "dotenv";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "pg";

config({ path: join(dirname(fileURLToPath(import.meta.url)), "..", ".env") });

async function main() {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  const MARK = "backfill-wrapped-stats-v1";
  await client.query(`CREATE TABLE IF NOT EXISTS script_runs (name text PRIMARY KEY, ran_at timestamptz NOT NULL DEFAULT now())`);
  const done = await client.query(`SELECT 1 FROM script_runs WHERE name = $1`, [MARK]);
  if (done.rowCount && !process.argv.includes("--force")) {
    console.log("wrapped-stats backfill: already done.");
    await client.end();
    return;
  }
  const PAGE = 300;
  let lastId = "";
  let scanned = 0;
  let updated = 0;
  for (;;) {
    const { rows } = await client.query<{ match_id: string; raw: { info?: { participants?: unknown[] } } }>(
      `SELECT match_id, raw FROM matches WHERE raw IS NOT NULL AND match_id > $1 ORDER BY match_id LIMIT $2`,
      [lastId, PAGE],
    );
    if (!rows.length) break;
    const ids: string[] = [], champs: number[] = [], pings: number[] = [], ff: boolean[] = [];
    for (const m of rows) {
      lastId = m.match_id;
      scanned++;
      const ps = m.raw?.info?.participants;
      if (!Array.isArray(ps)) continue;
      for (const p of ps as { championId?: number; enemyMissingPings?: number; gameEndedInSurrender?: boolean }[]) {
        if (typeof p.championId !== "number") continue;
        ids.push(m.match_id);
        champs.push(p.championId);
        pings.push(p.enemyMissingPings ?? 0);
        ff.push(p.gameEndedInSurrender ?? false);
      }
    }
    const r = await client.query(
      `UPDATE match_participants mp
          SET enemy_missing_pings = v.pings, ended_in_surrender = v.ff
         FROM unnest($1::text[], $2::int[], $3::int[], $4::boolean[]) AS v(match_id, champion_id, pings, ff)
        WHERE mp.match_id = v.match_id AND mp.champion_id = v.champion_id`,
      [ids, champs, pings, ff],
    );
    updated += r.rowCount ?? 0;
  }
  await client.query(`INSERT INTO script_runs (name) VALUES ($1) ON CONFLICT (name) DO UPDATE SET ran_at = now()`, [MARK]);
  console.log(`wrapped-stats backfill: ${scanned} matches scanned, ${updated} participant rows updated.`);
  await client.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
