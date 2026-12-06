import { query, type Queryable, QUEUES, QUEUE_LABEL, championDisplayName } from "@crewstats/shared";
import type { Award, AwardEntry, AwardCategory, PlayerIdentity } from "@crewstats/shared";
import { winrate, NOT_REMAKE_SQL } from "./util.js";
import { getIdentity } from "./modes.js";

interface TopRow {
  puuid: string;
  v: number;
  match_id: string;
  champion_name: string;
  queue_id: number;
  kills: number;
  deaths: number;
  assists: number;
  gold: number;
  cs: number;
  vision_score: number;
}


// Records only count Summoner's Rift (ranked solo + flex). ARAM and Arena are excluded —
// their kills / deaths / damage / time-dead numbers are not comparable to SR games.
const SR_QUEUES = `(${QUEUES.RANKED_SOLO}, ${QUEUES.RANKED_FLEX})`;

/** Each player's single best game for a metric, then the top-N players by that game. */
async function topGames(
  client: Queryable,
  puuids: string[],
  metricSql: string,
  whereExtra = "",
): Promise<TopRow[]> {
  return query<TopRow>(
    `SELECT * FROM (
       SELECT DISTINCT ON (mp.puuid)
         mp.puuid, mp.match_id, (${metricSql})::float AS v, mp.champion_name, m.queue_id,
         mp.kills, mp.deaths, mp.assists, mp.gold, mp.cs, mp.vision_score
       FROM match_participants mp
       JOIN matches m ON m.match_id = mp.match_id
       WHERE mp.puuid = ANY($1) AND m.queue_id IN ${SR_QUEUES} AND ${NOT_REMAKE_SQL} ${whereExtra}
       ORDER BY mp.puuid, v DESC NULLS LAST
     ) best
     ORDER BY best.v DESC NULLS LAST
    `,
    [puuids],
    client,
  );
}

/** Crew superlatives / records. Each award carries the full top-N leaderboard. */
export async function getCrewAwards(client: Queryable, puuids: string[]): Promise<Award[]> {
  if (puuids.length === 0) return [];
  const awards: Award[] = [];

  // Memoise identity lookups — the same members recur across every record.
  const idCache = new Map<string, PlayerIdentity | null>();
  const ident = async (puuid: string) => {
    if (!idCache.has(puuid)) idCache.set(puuid, await getIdentity(client, puuid));
    return idCache.get(puuid)!;
  };

  // Records are grouped into three tabs on the records page; `category` is set before
  // each block below and stamped onto every award the push() helper builds.
  let category: AwardCategory = "pergame";

  // Build an award from already-ranked rows + a per-row {value, sub} formatter.
  const push = async <T extends { puuid: string }>(
    key: string,
    label: string,
    rows: T[],
    fmt: (r: T) => { value: string; sub: string } | null,
  ) => {
    const entries: AwardEntry[] = [];
    for (const r of rows) {
      const f = fmt(r);
      if (!f) continue;
      const holder = await ident(r.puuid);
      if (!holder) continue;
      // Per-game / per-minute rows (TopRow) carry the source match, so the row can open the
      // full scoreboard. All-time aggregates (career sums, streaks) don't — they span games.
      const g = r as { match_id?: string; queue_id?: number };
      const game = g.match_id
        ? { matchId: g.match_id, queueSlug: g.queue_id === QUEUES.RANKED_FLEX ? "flex" : "ranked" }
        : {};
      entries.push({ rank: entries.length + 1, holder, value: f.value, sub: f.sub, ...game });
    }
    if (!entries.length) return;
    const top = entries[0]!;
    awards.push({ key, label, value: top.value, holder: top.holder, sub: top.sub, matchId: top.matchId, queueSlug: top.queueSlug, ranking: entries, category });
  };

  const kda = (r: TopRow) => `${r.kills}/${r.deaths}/${r.assists}`;
  const q = (r: TopRow) => QUEUE_LABEL[r.queue_id] ?? "Game";
  const ctx = (r: TopRow) => `${championDisplayName(r.champion_name)} · ${kda(r)} · ${q(r)}`;
  const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`;
  const num = (n: number) => Math.round(n).toLocaleString("en-US");

  // ---- Per-game records (each player's best game, ranked). Ordered for a fun mix. ----
  await push("kills", "Most kills in a game", await topGames(client, puuids, "mp.kills"), (r) =>
    r.v ? { value: String(r.kills), sub: ctx(r) } : null,
  );
  await push("deadtime", "Most time spent dead (one game)", await topGames(client, puuids, "mp.time_dead"), (r) =>
    r.v ? { value: mmss(r.v), sub: ctx(r) } : null,
  );
  await push(
    "kda",
    "Best KDA game",
    await topGames(client, puuids, "(mp.kills + mp.assists)::float / GREATEST(mp.deaths,1)", "AND mp.kills + mp.assists >= 8"),
    (r) => (r.v ? { value: ((r.kills + r.assists) / Math.max(r.deaths, 1)).toFixed(1), sub: ctx(r) } : null),
  );
  await push("damage", "Most damage in a game", await topGames(client, puuids, "mp.damage"), (r) =>
    r.v ? { value: num(r.v), sub: ctx(r) } : null,
  );
  await push("spree", "Longest killing spree", await topGames(client, puuids, "mp.killing_spree"), (r) =>
    r.v ? { value: String(Math.round(r.v)), sub: ctx(r) } : null,
  );
  await push("tanked", "Most damage tanked", await topGames(client, puuids, "mp.damage_taken"), (r) =>
    r.v ? { value: num(r.v), sub: ctx(r) } : null,
  );
  await push("assists", "Most assists in a game", await topGames(client, puuids, "mp.assists"), (r) =>
    r.v ? { value: String(r.assists), sub: ctx(r) } : null,
  );
  await push("gold", "Most gold in a game", await topGames(client, puuids, "mp.gold"), (r) =>
    r.v ? { value: num(r.v), sub: ctx(r) } : null,
  );
  await push("cs", "Most CS in a game", await topGames(client, puuids, "mp.cs"), (r) =>
    r.v ? { value: String(r.cs), sub: ctx(r) } : null,
  );
  await push("mitigated", "Most damage self-mitigated", await topGames(client, puuids, "mp.self_mitigated"), (r) =>
    r.v ? { value: num(r.v), sub: ctx(r) } : null,
  );
  await push("healing", "Most healing for teammates", await topGames(client, puuids, "mp.heal_teammates"), (r) =>
    r.v ? { value: num(r.v), sub: ctx(r) } : null,
  );
  await push("shielding", "Most shielding for teammates", await topGames(client, puuids, "mp.shield_teammates"), (r) =>
    r.v ? { value: num(r.v), sub: ctx(r) } : null,
  );
  await push("cc", "Most crowd control (one game)", await topGames(client, puuids, "mp.cc_time"), (r) =>
    r.v ? { value: `${Math.round(r.v)}s`, sub: ctx(r) } : null,
  );
  await push("crit", "Biggest critical strike", await topGames(client, puuids, "mp.largest_crit"), (r) =>
    r.v ? { value: num(r.v), sub: ctx(r) } : null,
  );
  await push("vision", "Highest vision score", await topGames(client, puuids, "mp.vision_score"), (r) =>
    r.v ? { value: String(r.vision_score), sub: ctx(r) } : null,
  );
  await push("alive", "Longest life (one game)", await topGames(client, puuids, "mp.longest_life"), (r) =>
    r.v ? { value: mmss(r.v), sub: ctx(r) } : null,
  );
  await push("int", "Biggest int (most deaths)", await topGames(client, puuids, "mp.deaths"), (r) =>
    r.v ? { value: String(r.deaths), sub: ctx(r) } : null,
  );

  // ---- All-time totals + aggregate records (per player, ranked) ----
  category = "alltime";
  const careerSum = async (key: string, label: string, col: string, unit: string) => {
    const rows = await query<{ puuid: string; total: string }>(
      `SELECT mp.puuid, sum(mp.${col})::text AS total
       FROM match_participants mp JOIN matches m ON m.match_id = mp.match_id
       WHERE mp.puuid = ANY($1) AND m.queue_id IN ${SR_QUEUES} AND ${NOT_REMAKE_SQL} AND mp.${col} IS NOT NULL
       GROUP BY mp.puuid HAVING sum(mp.${col}) > 0
       ORDER BY sum(mp.${col}) DESC`,
      [puuids],
      client,
    );
    await push(key, label, rows, (r) => ({ value: num(Number(r.total)), sub: unit }));
  };
  await careerSum("pentas", "Most pentakills", "pentakills", "pentakills · all games");
  await careerSum("steals", "Most objective steals", "objectives_stolen", "Baron / Dragon steals");
  await careerSum("solokills", "Most solo kills", "solo_kills", "solo kills · all games");

  // ---- Aggregate records (per player, ranked) ----
  // Longest win streak (best consecutive-win run per player, SR only).
  const streak = await query<{ puuid: string; streak: string }>(
    `WITH seq AS (
       SELECT mp.puuid, mp.win,
         row_number() OVER (PARTITION BY mp.puuid ORDER BY m.game_start)
         - row_number() OVER (PARTITION BY mp.puuid, mp.win ORDER BY m.game_start) AS grp
       FROM match_participants mp JOIN matches m ON m.match_id = mp.match_id
       WHERE mp.puuid = ANY($1) AND m.queue_id IN ${SR_QUEUES} AND ${NOT_REMAKE_SQL}
     ),
     runs AS (SELECT puuid, count(*) AS streak FROM seq WHERE win GROUP BY puuid, grp),
     best AS (SELECT puuid, max(streak) AS best_streak FROM runs GROUP BY puuid)
     SELECT puuid, best_streak::text AS streak FROM best ORDER BY best_streak DESC`,
    [puuids],
    client,
  );
  await push("streak", "Longest win streak", streak, (r) =>
    Number(r.streak) >= 3 ? { value: `${r.streak}W`, sub: "consecutive wins" } : null,
  );

  // The grinder (most SR games tracked).
  const grind = await query<{ puuid: string; games: string }>(
    `SELECT mp.puuid, count(*)::text AS games
     FROM match_participants mp JOIN matches m ON m.match_id = mp.match_id
     WHERE mp.puuid = ANY($1) AND m.queue_id IN ${SR_QUEUES} AND ${NOT_REMAKE_SQL}
     GROUP BY mp.puuid ORDER BY count(*) DESC`,
    [puuids],
    client,
  );
  await push("grind", "The grinder", grind, (r) => ({ value: r.games, sub: "SR games tracked" }));

  // ---- Per-minute records (best single game's rate; ≥10-min games so short games
  // don't inflate the rate). ----
  category = "perminute";
  const perMin = (col: string) => `${col}::float / GREATEST(m.game_duration, 1) * 60`;
  const longGame = "AND m.game_duration >= 600";
  const fixed = (d: number) => (r: TopRow) => (r.v ? { value: r.v.toFixed(d), sub: ctx(r) } : null);
  await push("dmgmin", "Most damage / min", await topGames(client, puuids, perMin("mp.damage"), longGame), fixed(0));
  await push("deathsmin", "Most deaths / min", await topGames(client, puuids, perMin("mp.deaths"), longGame), fixed(2));
  await push("killsmin", "Most kills / min", await topGames(client, puuids, perMin("mp.kills"), longGame), fixed(2));
  await push("goldmin", "Most gold / min", await topGames(client, puuids, perMin("mp.gold"), longGame), fixed(0));
  await push("csmin", "Most CS / min", await topGames(client, puuids, perMin("mp.cs"), longGame), fixed(1));
  await push("tankedmin", "Most damage tanked / min", await topGames(client, puuids, perMin("mp.damage_taken"), longGame), fixed(0));
  await push("healmin", "Most healing / min", await topGames(client, puuids, perMin("mp.heal_teammates"), longGame), fixed(0));
  await push("visionmin", "Highest vision / min", await topGames(client, puuids, perMin("mp.vision_score"), longGame), fixed(2));

  return awards;
}
