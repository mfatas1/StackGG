import { getPool, getRiotClient, RiotApiError, seasonStartMs, TRACKED_QUEUE_IDS } from "@crewstats/shared";

/*
 * One-off repair for the Wrapped "Tribunal" columns (migration 011). Games stored before
 * that migration only kept a slimmed (or no) raw payload, so enemy_missing_pings and
 * ended_in_surrender couldn't be backfilled from the DB and read as zero. This re-fetches
 * each affected season game once and writes just those two columns.
 *
 * Runs in the background whenever the worker starts and there are rows to fix; it is
 * idempotent (it only looks at NULL rows), so a restart simply resumes. Bigger stacks go
 * first. Requests are spaced out so it uses about half the Riot budget and live Refresh /
 * polling keep the rest.
 */

const GAP_MS = Number(process.env.STATS_REFETCH_GAP_MS ?? 2400); // ~25 req/min of the 50/min budget
const BATCH = 50;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Platform from a match id ("EUW1_123" → "euw1"), which picks the regional host. */
const platformOf = (matchId: string) => matchId.split("_")[0]!.toLowerCase();

async function nextBatch(skip: string[]): Promise<string[]> {
  const { rows } = await getPool().query<{ match_id: string }>(
    `WITH sizes AS (SELECT crew_id, count(*) AS size FROM crew_members GROUP BY crew_id)
     SELECT mp.match_id
       FROM match_participants mp
       JOIN matches m ON m.match_id = mp.match_id
       JOIN crew_members cm ON cm.puuid = mp.puuid
       JOIN sizes s ON s.crew_id = cm.crew_id
      WHERE mp.enemy_missing_pings IS NULL
        AND m.queue_id = ANY($1::int[])
        AND m.game_start >= to_timestamp($2::double precision / 1000)
        AND NOT (mp.match_id = ANY($3::text[]))
      GROUP BY mp.match_id
      ORDER BY max(s.size) DESC, max(m.game_start) DESC
      LIMIT $4`,
    [[...TRACKED_QUEUE_IDS], seasonStartMs(), skip, BATCH],
  );
  return rows.map((r) => r.match_id);
}

/** Write the two columns for every stored row of this match (matched by champion, not PUUID). */
async function write(matchId: string, values: { championId: number; pings: number; ff: boolean }[]) {
  await getPool().query(
    `UPDATE match_participants mp
        SET enemy_missing_pings = v.pings, ended_in_surrender = v.ff
       FROM unnest($2::int[], $3::int[], $4::boolean[]) AS v(champion_id, pings, ff)
      WHERE mp.match_id = $1 AND mp.champion_id = v.champion_id AND mp.enemy_missing_pings IS NULL`,
    [matchId, values.map((v) => v.championId), values.map((v) => v.pings), values.map((v) => v.ff)],
  );
}

export async function runStatsRefetch(): Promise<void> {
  const client = getRiotClient();
  const seen: string[] = []; // tried this run (a failure is retried after the next restart)
  let done = 0;
  let failed = 0;
  for (;;) {
    const batch = await nextBatch(seen);
    if (!batch.length) break;
    for (const matchId of batch) {
      seen.push(matchId);
      try {
        const m = await client.getMatch(matchId, platformOf(matchId));
        await write(
          matchId,
          m.info.participants.map((p) => ({ championId: p.championId, pings: p.enemyMissingPings, ff: p.gameEndedInSurrender })),
        );
      } catch (err) {
        if (err instanceof RiotApiError && err.status === 404) {
          // Riot no longer has it: record zeros so we don't ask again.
          await getPool().query(
            `UPDATE match_participants SET enemy_missing_pings = 0, ended_in_surrender = false
              WHERE match_id = $1 AND enemy_missing_pings IS NULL`,
            [matchId],
          );
        } else {
          failed++;
          console.error(`[stats-refetch] ${matchId}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
      done++;
      if (done % 250 === 0) console.log(`[stats-refetch] ${done} games filled…`);
      await sleep(GAP_MS);
    }
  }
  if (done) console.log(`[stats-refetch] done: ${done} games (${failed} failed, retried next restart).`);
}
