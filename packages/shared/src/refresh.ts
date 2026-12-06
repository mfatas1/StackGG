import { getPool, query, type Queryable } from "./db.js";
import { resolveAndUpsertAccount, refreshAccountRanks } from "./accounts.js";
import { backfillMember, seasonStartDays, accountsMissingSeason } from "./ingest.js";
import { getRiotClient, RiotApiError } from "./riot/client.js";

export interface MemberRefreshResult {
  puuid: string;
  riotId: string;
  newGames: number;
  /** Steps that failed for this member (others still ran). */
  errors: string[];
}

export interface CrewRefreshResult {
  members: MemberRefreshResult[];
  newGames: number;
  failedMembers: number;
  /**
   * Members whose stored history doesn't reach the season start. An incremental refresh
   * can't fill that gap, so the caller should queue a full-season backfill for each.
   */
  needsSeason: { puuid: string; region: string }[];
}

/**
 * Bring every member of a stack fully up to date: Riot ID (renames), profile icon,
 * solo/flex rank, and games. Each step runs independently per member, so a failed game
 * pull still refreshes the rank (and vice versa). Winrate, game counts, records etc.
 * are all derived from the stored games, so they follow automatically.
 *
 * - `full: false` (the Refresh button): fetch every game newer than the last sync.
 * - `full: true` (re-pull): walk the whole season's match list for every member and
 *   fetch anything missing — fills gaps left while the worker was off. Already-stored
 *   matches are never re-downloaded (dedup), so this is safe to re-run.
 *
 * All Riot calls go through the shared rate-limited RiotClient.
 */
export async function refreshCrew(
  crewId: string,
  opts: { full?: boolean; db?: Queryable; log?: (msg: string) => void } = {},
): Promise<CrewRefreshResult> {
  const db = opts.db ?? getPool();
  const log = opts.log ?? (() => {});
  const members = await query<{ puuid: string; riot_id: string; tag: string; region: string }>(
    `SELECT ra.puuid, ra.riot_id, ra.tag, COALESCE(ra.region, 'euw1') AS region
       FROM crew_members cm JOIN riot_accounts ra ON ra.puuid = cm.puuid
      WHERE cm.crew_id = $1
      ORDER BY ra.riot_id`,
    [crewId],
    db,
  );

  // 1. Identity first (sequential — cheap, and a PUUID heal must land before games are
  //    stored so shared games attach to the current PUUIDs).
  const current: { puuid: string; riotId: string; region: string; errors: string[] }[] = [];
  for (const m of members) {
    const errors: string[] = [];
    let puuid = m.puuid;
    let riotId = `${m.riot_id}#${m.tag}`;
    try {
      const updated = await refreshIdentity(m.puuid, m.riot_id, m.tag, m.region, db);
      puuid = updated.puuid;
      riotId = `${updated.riotId}#${updated.tag}`;
    } catch (err) {
      errors.push(`name: ${(err as Error).message}`);
    }
    current.push({ puuid, riotId, region: m.region, errors });
  }
  const tracked = new Set(current.map((c) => c.puuid));

  // 2. Rank/icon and games per member, members in parallel (the RiotClient limiter
  //    still enforces the global rate cap; parallelism only overlaps latency).
  const results = await Promise.all(
    current.map(async (c): Promise<MemberRefreshResult> => {
      let newGames = 0;
      await refreshAccountRanks(c.puuid, c.region, db).catch((err: Error) => {
        c.errors.push(`rank: ${err.message}`);
      });
      try {
        const res = await backfillMember({
          puuid: c.puuid,
          platform: c.region,
          days: seasonStartDays(),
          incremental: !opts.full,
          storeRaw: true,
          trackedPuuids: tracked,
          db,
        });
        newGames = res.fetched;
      } catch (err) {
        c.errors.push(`games: ${(err as Error).message}`);
      }
      log(`${c.riotId}: +${newGames} games${c.errors.length ? ` (failed: ${c.errors.join("; ")})` : ""}`);
      return { puuid: c.puuid, riotId: c.riotId, newGames, errors: c.errors };
    }),
  );

  const missing = new Set(await accountsMissingSeason([...tracked], db));
  return {
    members: results,
    newGames: results.reduce((n, r) => n + r.newGames, 0),
    failedMembers: results.filter((r) => r.errors.length > 0).length,
    needsSeason: current.filter((c) => missing.has(c.puuid)).map((c) => ({ puuid: c.puuid, region: c.region })),
  };
}

/**
 * Update a member's Riot ID from their PUUID (picks up renames). If Riot no longer
 * recognises the stored PUUID (it was re-minted after an API key change), fall back to
 * looking them up by name, which migrates their history onto the new PUUID.
 */
async function refreshIdentity(
  puuid: string,
  riotId: string,
  tag: string,
  region: string,
  db: Queryable,
): Promise<{ puuid: string; riotId: string; tag: string }> {
  try {
    const acc = await getRiotClient().getAccountByPuuid(puuid, region);
    const name = acc.gameName ?? riotId;
    const tagLine = acc.tagLine ?? tag;
    await db.query(`UPDATE riot_accounts SET riot_id = $2, tag = $3, is_stale = false WHERE puuid = $1`, [
      puuid,
      name,
      tagLine,
    ]);
    return { puuid, riotId: name, tag: tagLine };
  } catch (err) {
    const keyMismatch = err instanceof RiotApiError && (err.status === 400 || err.status === 404);
    if (!keyMismatch) throw err;
    // Mark stale so the name lookup asks Riot instead of returning the saved row.
    await db.query(`UPDATE riot_accounts SET is_stale = true WHERE puuid = $1`, [puuid]);
    const row = await resolveAndUpsertAccount(`${riotId}#${tag}`, region, db);
    return { puuid: row.puuid, riotId: row.riot_id, tag: row.tag };
  }
}
