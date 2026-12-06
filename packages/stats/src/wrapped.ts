import { query, type Queryable, QUEUES, TRACKED_QUEUE_IDS } from "@crewstats/shared";
import type { RankInfo } from "@crewstats/shared";
import { NOT_REMAKE_SQL, kda } from "./util.js";

/*
 * Season Wrapped for a stack. One query pulls every member's games for the season;
 * everything else is pure functions over those rows (computeWrapped), so each number
 * is unit-testable without a database. Copy/roasts live in the web app — this module
 * only decides WHO wins WHAT, with sample sizes so the UI never over-claims.
 */

export interface WrappedPlayer {
  puuid: string;
  riotId: string;
  tag: string;
  region: string;
  profileIcon: number | null;
  rankSolo: RankInfo | null;
}

/** One member's row in one game. */
export interface WrappedGameRow {
  matchId: string;
  puuid: string;
  queueId: number;
  start: number; // epoch ms
  durationSec: number;
  teamId: number;
  subteamId: number | null;
  championId: number;
  championName: string;
  win: boolean;
  kills: number;
  deaths: number;
  assists: number;
  timeDead: number; // seconds
  missingPings: number; // the "?" ping
  surrendered: boolean; // game ended in a surrender (either side)
  carry: number | null;
  mvp: boolean;
  pentas: number;
  damage: number; // to champions
  cs: number;
  vision: number;
  longestLife: number; // seconds
  spree: number; // largest killing spree
  crit: number; // largest critical strike
  damageTaken: number; // taken + self-mitigated
  healShield: number; // heals + shields on teammates
  cc: number; // seconds of crowd control dealt
  steals: number; // objectives stolen
  soloKills: number;
  teamDamagePct: number | null; // 0..1
  dodged: number; // skillshots dodged
  placement: number | null; // Arena finish, 1..8
}

export interface Ranked {
  player: WrappedPlayer;
  value: number;
  /** Games behind the value, so the UI can show "over N games". */
  games: number;
}

/** A single award: the winner plus the full ranking (for the runner-up bars). */
export interface Award {
  winner: Ranked;
  ranking: Ranked[];
}

export interface WrappedDuo {
  a: WrappedPlayer;
  b: WrappedPlayer;
  games: number;
  wins: number;
  winrate: number;
}

export interface WrappedGame {
  player: WrappedPlayer;
  matchId: string;
  championName: string;
  queueId: number;
  start: number;
  durationSec: number;
  kills: number;
  deaths: number;
  assists: number;
  pentas: number;
  win: boolean;
}

export interface WrappedChamp {
  player: WrappedPlayer;
  championName: string;
  games: number;
  wins: number;
  winrate: number;
}

/** Stack-relative metrics used for each member's personal card + title. */
export type MetricKey =
  // season rates
  | "games"
  | "winrate"
  | "kda"
  | "deaths"
  | "timeDead"
  | "pings"
  | "mvpRate"
  | "night"
  | "surrender"
  | "oneTrick"
  | "kills"
  | "assists"
  | "damage"
  | "teamDamage"
  | "soloKills"
  | "tank"
  | "healer"
  | "cc"
  | "cs"
  | "vision"
  | "dodged"
  | "pool"
  | "streak"
  | "arenaPlace"
  | "arenaWins"
  // single-game records and season totals
  | "maxKills"
  | "maxSpree"
  | "maxCrit"
  | "maxLife"
  | "maxDamage"
  | "pentas"
  | "steals";

export interface CardStat {
  key: MetricKey;
  value: number;
  /** 1 = furthest along `side` in the stack. */
  place: number;
  /** Which end of the stack they're at ("high" = most, "low" = least). */
  side: "high" | "low";
  z: number;
  /** Stack mean and how many members were compared, for "2nd of 8 · avg 3.1". */
  avg: number;
  of: number;
  /** When they lead: the runner-up's value ("next best 21"). */
  next: number | null;
}

export interface WrappedCard {
  player: WrappedPlayer;
  games: number;
  wins: number;
  hours: number;
  main: WrappedChamp | null;
  /** The stat they lead the stack in (drives their title); "main" when they lead nothing. */
  title: { key: MetricKey | "main"; side: "high" | "low" };
  stats: CardStat[]; // top 3 standout stats, strongest first
}

export interface WrappedData {
  season: { from: number; to: number };
  members: WrappedPlayer[];
  cover: { games: number; gamesTogether: number; hoursTogether: number };
  grinder: Award | null;
  standings: WrappedPlayer[]; // by solo rank, best first (unranked last)
  duos: { best: WrappedDuo; worst: WrappedDuo | null; minGames: number } | null;
  mvp: Award | null; // highest share of 5v5 games as team MVP
  passenger: Award | null; // lowest share of 5v5 games as team MVP
  grey: Award | null; // most seconds dead per game (total = value × games)
  flamer: Award | null; // most "?" pings per game
  whiteFlag: Award | null; // share of losses that ended in a surrender
  gameOfYear: WrappedGame | null;
  intOfYear: WrappedGame | null;
  mains: WrappedChamp[];
  curse: WrappedChamp | null; // the champion someone kept losing on
  nightOwl: Award | null; // share of games started between midnight and 5am (value = rate, games = all games)
  cards: WrappedCard[];
}

export interface WrappedOptions {
  from: number; // epoch ms, season start
  to?: number; // epoch ms, default now
  /** IANA zone for the night-owl hours. */
  timeZone?: string;
  /** Min games for a per-game award (rates are meaningless on a handful of games). */
  minGames?: number;
}

export async function getWrapped(
  client: Queryable,
  members: WrappedPlayer[],
  opts: WrappedOptions,
): Promise<WrappedData> {
  const to = opts.to ?? Date.now();
  const rows = members.length
    ? await query<{
        match_id: string;
        puuid: string;
        queue_id: number;
        start_ms: string;
        game_duration: number;
        team_id: number;
        subteam_id: number | null;
        champion_id: number;
        champion_name: string;
        win: boolean;
        kills: number;
        deaths: number;
        assists: number;
        time_dead: number | null;
        enemy_missing_pings: number | null;
        ended_in_surrender: boolean | null;
        carry_score: number | null;
        is_team_mvp: boolean | null;
        pentakills: number | null;
        damage: number;
        cs: number;
        vision_score: number;
        longest_life: number | null;
        killing_spree: number | null;
        largest_crit: number | null;
        damage_taken: number | null;
        self_mitigated: number | null;
        heal_teammates: number | null;
        shield_teammates: number | null;
        cc_time: number | null;
        objectives_stolen: number | null;
        solo_kills: number | null;
        team_damage_pct: number | null;
        skillshots_dodged: number | null;
        placement: number | null;
      }>(
        `SELECT mp.match_id, mp.puuid, m.queue_id, (extract(epoch FROM m.game_start) * 1000)::bigint AS start_ms,
                m.game_duration, mp.team_id, mp.subteam_id, mp.champion_id, mp.champion_name, mp.win,
                mp.kills, mp.deaths, mp.assists, mp.time_dead, mp.enemy_missing_pings, mp.ended_in_surrender,
                mp.carry_score, mp.is_team_mvp, mp.pentakills, mp.damage, mp.cs, mp.vision_score,
                mp.longest_life, mp.killing_spree, mp.largest_crit, mp.damage_taken, mp.self_mitigated,
                mp.heal_teammates, mp.shield_teammates, mp.cc_time, mp.objectives_stolen, mp.solo_kills,
                mp.team_damage_pct, mp.skillshots_dodged, mp.placement
           FROM match_participants mp
           JOIN matches m ON m.match_id = mp.match_id
          WHERE mp.puuid = ANY($1) AND m.queue_id = ANY($2::int[]) AND ${NOT_REMAKE_SQL}
            AND m.game_start >= to_timestamp($3 / 1000.0) AND m.game_start <= to_timestamp($4 / 1000.0)`,
        [members.map((m) => m.puuid), [...TRACKED_QUEUE_IDS], opts.from, to],
        client,
      )
    : [];

  const games: WrappedGameRow[] = rows.map((r) => ({
    matchId: r.match_id,
    puuid: r.puuid,
    queueId: r.queue_id,
    start: Number(r.start_ms),
    durationSec: r.game_duration,
    teamId: r.team_id,
    subteamId: r.subteam_id,
    championId: r.champion_id,
    championName: r.champion_name,
    win: r.win,
    kills: r.kills,
    deaths: r.deaths,
    assists: r.assists,
    timeDead: r.time_dead ?? 0,
    missingPings: r.enemy_missing_pings ?? 0,
    surrendered: r.ended_in_surrender ?? false,
    carry: r.carry_score,
    mvp: r.is_team_mvp ?? false,
    pentas: r.pentakills ?? 0,
    damage: r.damage,
    cs: r.cs,
    vision: r.vision_score,
    longestLife: r.longest_life ?? 0,
    spree: r.killing_spree ?? 0,
    crit: r.largest_crit ?? 0,
    damageTaken: (r.damage_taken ?? 0) + (r.self_mitigated ?? 0),
    healShield: (r.heal_teammates ?? 0) + (r.shield_teammates ?? 0),
    cc: r.cc_time ?? 0,
    steals: r.objectives_stolen ?? 0,
    soloKills: r.solo_kills ?? 0,
    teamDamagePct: r.team_damage_pct,
    dodged: r.skillshots_dodged ?? 0,
    placement: r.placement,
  }));

  return computeWrapped(members, games, { ...opts, to });
}

/** Pure: every award from the season's rows. Exported for tests. */
export function computeWrapped(members: WrappedPlayer[], games: WrappedGameRow[], opts: WrappedOptions): WrappedData {
  const to = opts.to ?? Date.now();
  const minGames = opts.minGames ?? 20;
  const tz = opts.timeZone ?? "Europe/Paris";
  const byId = new Map(members.map((m) => [m.puuid, m]));
  // Arena is 2v2v2v2: "win" is a top-half finish, deaths/time dead run 4-5x higher, there
  // are no surrenders and MVP is computed per (meaningless) teamId. So every per-game rate
  // below uses 5v5 games only (solo, flex, ARAM); Arena still counts for games and hours.
  const is5v5 = (g: WrappedGameRow) => g.queueId !== QUEUES.ARENA;

  // ---- per-member aggregates
  const agg = members.map((m) => {
    const all = games.filter((g) => g.puuid === m.puuid);
    const g = all.filter(is5v5);
    const n = g.length;
    const losses = g.filter((x) => !x.win);
    const champs = new Map<string, { games: number; wins: number }>();
    for (const x of g) {
      const c = champs.get(x.championName) ?? { games: 0, wins: 0 };
      c.games++;
      if (x.win) c.wins++;
      champs.set(x.championName, c);
    }
    const sum = (f: (x: WrappedGameRow) => number) => g.reduce((s, x) => s + f(x), 0);
    const max = (f: (x: WrappedGameRow) => number) => g.reduce((s, x) => Math.max(s, f(x)), 0);
    const sr = g.filter((x) => x.queueId === QUEUES.RANKED_SOLO || x.queueId === QUEUES.RANKED_FLEX);
    const arena = all.filter((x) => x.queueId === QUEUES.ARENA && x.placement != null);
    const tdp = g.filter((x) => x.teamDamagePct != null);
    let streak = 0;
    let run = 0;
    for (const x of [...g].sort((p, q) => p.start - q.start)) {
      run = x.win ? run + 1 : 0;
      streak = Math.max(streak, run);
    }
    const top = [...champs.entries()].sort((a, b) => b[1].games - a[1].games || b[1].wins - a[1].wins)[0];
    return {
      player: m,
      /** Every tracked game, Arena included (the grinder, hours). */
      allGames: all.length,
      seconds: all.reduce((s, x) => s + x.durationSec, 0),
      allNight: all.filter((x) => isNight(x.start, tz)).length,
      /** 5v5 games: the denominator for every rate. */
      games: n,
      wins: g.filter((x) => x.win).length,
      kills: sum((x) => x.kills),
      deaths: sum((x) => x.deaths),
      assists: sum((x) => x.assists),
      timeDead: sum((x) => x.timeDead),
      pings: sum((x) => x.missingPings),
      mvpGames: g.filter((x) => x.mvp).length,
      losses: losses.length,
      surrenderLosses: losses.filter((x) => x.surrendered).length,
      champs,
      top: top ? { name: top[0], ...top[1] } : null,
      minutes: sum((x) => x.durationSec) / 60,
      damage: sum((x) => x.damage),
      damageTaken: sum((x) => x.damageTaken),
      healShield: sum((x) => x.healShield),
      cc: sum((x) => x.cc),
      soloKills: sum((x) => x.soloKills),
      dodged: sum((x) => x.dodged),
      teamDamage: tdp.length ? tdp.reduce((s, x) => s + x.teamDamagePct!, 0) / tdp.length : null,
      srGames: sr.length,
      srMinutes: sr.reduce((s, x) => s + x.durationSec, 0) / 60,
      srCs: sr.reduce((s, x) => s + x.cs, 0),
      srVision: sr.reduce((s, x) => s + x.vision, 0),
      arenaGames: arena.length,
      arenaPlaceSum: arena.reduce((s, x) => s + x.placement!, 0),
      arenaFirsts: arena.filter((x) => x.placement === 1).length,
      streak,
      maxKills: max((x) => x.kills),
      maxSpree: max((x) => x.spree),
      maxCrit: max((x) => x.crit),
      maxLife: max((x) => x.longestLife),
      maxDamage: max((x) => x.damage),
      pentas: all.reduce((s, x) => s + x.pentas, 0),
      steals: all.reduce((s, x) => s + x.steals, 0),
    };
  });
  type Agg = (typeof agg)[number];
  const eligible = agg.filter((a) => a.games >= minGames);

  const award = (pool: Agg[], value: (a: Agg) => number | null, dir: "high" | "low", games: (a: Agg) => number = (a) => a.games): Award | null => {
    const ranking = pool
      .map((a) => ({ player: a.player, value: value(a), games: games(a) }))
      .filter((r): r is Ranked => r.value != null && Number.isFinite(r.value))
      .sort((x, y) => (dir === "high" ? y.value - x.value : x.value - y.value) || y.games - x.games);
    return ranking.length ? { winner: ranking[0]!, ranking } : null;
  };

  // ---- cover: games where 2+ members were on the same side (any queue)
  type Side = { matchId: string; queueId: number; durationSec: number; win: boolean; puuids: string[] };
  const sides = new Map<string, Side>();
  for (const g of games) {
    const key = `${g.matchId}:${sideOf(g)}`;
    const s = sides.get(key) ?? { matchId: g.matchId, queueId: g.queueId, durationSec: g.durationSec, win: g.win, puuids: [] };
    s.puuids.push(g.puuid);
    sides.set(key, s);
  }
  const together = [...sides.values()].filter((s) => s.puuids.length >= 2);
  const togetherMatches = new Map(together.map((s) => [s.matchId, s.durationSec]));
  const cover = {
    games: new Set(games.map((g) => g.matchId)).size,
    gamesTogether: togetherMatches.size,
    hoursTogether: [...togetherMatches.values()].reduce((s, d) => s + d, 0) / 3600,
  };

  // ---- duos (same side, same 5v5 game)
  const pairs = new Map<string, { a: string; b: string; games: number; wins: number }>();
  for (const s of together) {
    if (s.queueId === QUEUES.ARENA) continue;
    const ps = [...s.puuids].sort();
    for (let i = 0; i < ps.length; i++)
      for (let j = i + 1; j < ps.length; j++) {
        const k = `${ps[i]}|${ps[j]}`;
        const p = pairs.get(k) ?? { a: ps[i]!, b: ps[j]!, games: 0, wins: 0 };
        p.games++;
        if (s.win) p.wins++;
        pairs.set(k, p);
      }
  }
  // Highest sample-size bar that still leaves something to compare (3+ pairs), so a
  // single 30-game pair doesn't hide a cursed duo that exists at 15.
  let duos: WrappedData["duos"] = null;
  const ladder = [30, 15, 5];
  const min = ladder.find((m) => [...pairs.values()].filter((p) => p.games >= m).length >= 3) ?? ladder.find((m) => [...pairs.values()].some((p) => p.games >= m));
  if (min != null) {
    const toDuo = (p: { a: string; b: string; games: number; wins: number }): WrappedDuo => ({
      a: byId.get(p.a)!,
      b: byId.get(p.b)!,
      games: p.games,
      wins: p.wins,
      winrate: p.wins / p.games,
    });
    const sorted = [...pairs.values()].filter((p) => p.games >= min).sort((x, y) => y.wins / y.games - x.wins / x.games || y.games - x.games);
    const best = sorted[0]!;
    const worst = sorted.length > 1 ? sorted[sorted.length - 1]! : null;
    // "Best" must actually win more than it loses; "cursed" must actually lose more.
    if (best.wins / best.games > 0.5) {
      duos = { best: toDuo(best), worst: worst && worst.wins / worst.games < 0.5 ? toDuo(worst) : null, minGames: min };
    }
  }

  // ---- single games
  const toGame = (g: WrappedGameRow): WrappedGame => ({
    player: byId.get(g.puuid)!,
    matchId: g.matchId,
    championName: g.championName,
    queueId: g.queueId,
    start: g.start,
    durationSec: g.durationSec,
    kills: g.kills,
    deaths: g.deaths,
    assists: g.assists,
    pentas: g.pentas,
    win: g.win,
  });
  const goyScore = (g: WrappedGameRow) => g.pentas * 100 + kda(g.kills, g.deaths, g.assists) + g.kills / 5 + (g.win ? 2 : 0);
  const goy = games.filter((g) => g.kills + g.assists >= 15 && is5v5(g)).sort((a, b) => goyScore(b) - goyScore(a))[0];
  // ARAM deaths are routine, so the inting crown is Summoner's Rift only.
  const int = games
    .filter((g) => is5v5(g) && g.queueId !== QUEUES.ARAM)
    .sort((a, b) => b.deaths - a.deaths || kda(a.kills, a.deaths, a.assists) - kda(b.kills, b.deaths, b.assists))[0];

  // ---- champions
  const MAIN_MIN = 15;
  const mains: WrappedChamp[] = agg
    .filter((a) => a.top && a.top.games >= MAIN_MIN)
    .map((a) => ({ player: a.player, championName: a.top!.name, games: a.top!.games, wins: a.top!.wins, winrate: a.top!.wins / a.top!.games }))
    .sort((x, y) => y.games - x.games);
  const curse =
    agg
      .flatMap((a) =>
        [...a.champs.entries()]
          .filter(([, c]) => c.games >= 10 && c.wins / c.games < 0.4)
          .map(([name, c]) => ({ player: a.player, championName: name, games: c.games, wins: c.wins, winrate: c.wins / c.games })),
      )
      .sort((x, y) => x.winrate - y.winrate || y.games - x.games)[0] ?? null;

  // ---- standings by solo rank
  const standings = [...members].sort((a, b) => rankValue(b.rankSolo) - rankValue(a.rankSolo));

  // ---- personal cards: each member's standout feats, ranked against the rest of the stack.
  // A metric lists the ends worth showing and how much each is worth: the impressive end
  // scores highest, the roast end (most deaths, fewest games...) lower, so a card leans on
  // what someone is actually good at and only falls back to the jokes.
  const per = (n: number, d: number) => (d ? n / d : null);
  const metrics: { key: MetricKey; val: (a: Agg) => number | null; high?: number; low?: number }[] = [
    { key: "games", val: (a) => a.allGames, high: 0.9, low: 0.3 },
    { key: "winrate", val: (a) => per(a.wins, a.games), high: 1, low: 0.4 },
    { key: "kda", val: (a) => kda(a.kills, a.deaths, a.assists), high: 1, low: 0.4 },
    { key: "deaths", val: (a) => per(a.deaths, a.games), high: 0.5, low: 0.9 },
    { key: "timeDead", val: (a) => per(a.timeDead, a.games), high: 0.5, low: 0.6 },
    { key: "pings", val: (a) => per(a.pings, a.games), high: 0.6 },
    { key: "mvpRate", val: (a) => per(a.mvpGames, a.games), high: 1, low: 0.4 },
    { key: "night", val: (a) => per(a.allNight, a.allGames), high: 0.6 },
    { key: "surrender", val: (a) => (a.losses >= 10 ? a.surrenderLosses / a.losses : null), high: 0.5, low: 0.4 },
    { key: "oneTrick", val: (a) => (a.top && a.games ? a.top.games / a.games : null), high: 0.8 },
    { key: "pool", val: (a) => a.champs.size, high: 0.8 },
    { key: "kills", val: (a) => per(a.kills, a.games), high: 1 },
    { key: "assists", val: (a) => per(a.assists, a.games), high: 0.9 },
    { key: "damage", val: (a) => per(a.damage, a.minutes), high: 1 },
    { key: "teamDamage", val: (a) => a.teamDamage, high: 1 },
    { key: "soloKills", val: (a) => per(a.soloKills, a.games), high: 1 },
    { key: "tank", val: (a) => per(a.damageTaken, a.minutes), high: 0.9 },
    { key: "healer", val: (a) => per(a.healShield, a.games), high: 0.9 },
    { key: "cc", val: (a) => per(a.cc, a.games), high: 0.9 },
    { key: "cs", val: (a) => (a.srGames >= 10 ? a.srCs / a.srMinutes : null), high: 0.9 },
    { key: "vision", val: (a) => (a.srGames >= 10 ? a.srVision / a.srMinutes : null), high: 0.9 },
    { key: "dodged", val: (a) => per(a.dodged, a.games), high: 0.8 },
    { key: "streak", val: (a) => a.streak, high: 1 },
    { key: "arenaPlace", val: (a) => (a.arenaGames >= 10 ? a.arenaPlaceSum / a.arenaGames : null), low: 1 },
    { key: "arenaWins", val: (a) => (a.arenaGames ? a.arenaFirsts : null), high: 0.8 },
    { key: "maxKills", val: (a) => a.maxKills, high: 1 },
    { key: "maxSpree", val: (a) => a.maxSpree, high: 0.9 },
    { key: "maxCrit", val: (a) => a.maxCrit, high: 0.8 },
    { key: "maxLife", val: (a) => a.maxLife, high: 0.8 },
    { key: "maxDamage", val: (a) => a.maxDamage, high: 1 },
    { key: "pentas", val: (a) => a.pentas, high: 1.2 },
    { key: "steals", val: (a) => a.steals, high: 1 },
  ];
  type Cand = CardStat & { score: number };
  const placeBonus = (p: number) => (p === 1 ? 3 : p === 2 ? 1.6 : p === 3 ? 0.9 : 0);
  const stats = new Map<string, Cand[]>();
  for (const met of metrics) {
    const vals = eligible.map((a) => ({ a, v: met.val(a) })).filter((x): x is { a: Agg; v: number } => x.v != null && Number.isFinite(x.v));
    if (vals.length < 2) continue;
    const mean = vals.reduce((s, x) => s + x.v, 0) / vals.length;
    const sd = Math.sqrt(vals.reduce((s, x) => s + (x.v - mean) ** 2, 0) / vals.length);
    // Averages of equal decimals differ by float noise; that's a tie, not a standout.
    if (sd <= 1e-9 * Math.max(1, Math.abs(mean))) continue;
    for (const { a, v } of vals) {
      const z = (v - mean) / sd;
      const side = z >= 0 ? "high" : "low";
      const weight = met[side];
      if (!weight) continue;
      // Ties share a place: 1 + how many are strictly further along this side.
      const ahead = (x: number) => (side === "high" ? x > v : x < v);
      const place = 1 + vals.filter((x) => ahead(x.v)).length;
      const others = vals.filter((x) => x.a !== a).map((x) => x.v);
      const next = place === 1 ? (side === "high" ? Math.max(...others) : Math.min(...others)) : null;
      const list = stats.get(a.player.puuid) ?? [];
      list.push({ key: met.key, value: v, place, side, z, avg: mean, of: vals.length, next, score: weight * (placeBonus(place) + Math.min(Math.abs(z), 3) * 0.6) });
      stats.set(a.player.puuid, list);
    }
  }
  // Titles only come from a stat the member LEADS the stack in (place 1, either end),
  // so a card never contradicts an award slide: their most impressive lead (the same score
  // as the lines below, so a feat beats a roast), rarest first, nobody sharing a title if
  // avoidable; members who lead nothing are named after their main.
  // The other card lines are their strongest feats, preferring ones no other card shows yet,
  // so ten cards don't all read "Winrate / KDA / Dead per game".
  const taken = new Set<string>();
  const shown = new Map<MetricKey, number>();
  const order = (s: Cand[]) => [...s].sort((x, y) => x.place - y.place || y.score - x.score);
  const strip = ({ score: _score, ...c }: Cand): CardStat => c;
  const cards: WrappedCard[] = eligible
    .map((a) => ({ a, s: order(stats.get(a.player.puuid) ?? []) }))
    .sort((x, y) => x.s.filter((t) => t.place === 1).length - y.s.filter((t) => t.place === 1).length)
    .map(({ a, s }) => {
      const leads = s.filter((x) => x.place === 1);
      const pick = leads.find((x) => !taken.has(`${x.key}:${x.side}`)) ?? leads[0] ?? null;
      const main = mains.find((m) => m.player.puuid === a.player.puuid) ?? (a.top ? { player: a.player, championName: a.top.name, games: a.top.games, wins: a.top.wins, winrate: a.top.wins / a.top.games } : null);
      const title: WrappedCard["title"] = pick ? { key: pick.key, side: pick.side } : { key: "main", side: "high" };
      if (pick) taken.add(`${pick.key}:${pick.side}`);
      const chosen: Cand[] = pick ? [pick] : [];
      const fresh = (c: Cand) => c.score - 1.5 * (shown.get(c.key) ?? 0);
      while (chosen.length < 3) {
        const best = s.filter((c) => !chosen.includes(c)).sort((x, y) => fresh(y) - fresh(x))[0];
        if (!best) break;
        chosen.push(best);
      }
      for (const c of chosen) shown.set(c.key, (shown.get(c.key) ?? 0) + 1);
      return {
        player: a.player,
        games: a.allGames,
        wins: a.wins,
        hours: a.seconds / 3600,
        main,
        title,
        stats: chosen.map(strip),
      };
    })
    .sort((x, y) => members.indexOf(x.player) - members.indexOf(y.player));

  const mvpRate = (a: Agg) => (a.games ? a.mvpGames / a.games : null);
  return {
    season: { from: opts.from, to },
    members,
    cover,
    grinder: award(agg.filter((a) => a.allGames > 0), (a) => a.allGames, "high", (a) => a.allGames),
    standings,
    duos,
    mvp: award(eligible, mvpRate, "high"),
    passenger: award(eligible, mvpRate, "low"),
    grey: award(eligible, (a) => (a.games ? a.timeDead / a.games : null), "high"),
    flamer: award(eligible, (a) => (a.games ? a.pings / a.games : null), "high"),
    whiteFlag: award(
      eligible.filter((a) => a.losses >= 10),
      (a) => a.surrenderLosses / a.losses,
      "high",
      (a) => a.losses,
    ),
    gameOfYear: goy ? toGame(goy) : null,
    intOfYear: int ? toGame(int) : null,
    mains,
    curse,
    // Share of their games started after midnight (a raw count would just crown the grinder).
    nightOwl: award(
      agg.filter((a) => a.allGames >= minGames && a.allNight >= 5),
      (a) => a.allNight / a.allGames,
      "high",
      (a) => a.allGames,
    ),
    cards,
  };
}

/** Which side of the game a member was on: team for 5v5, 2-player subteam in Arena. */
function sideOf(g: WrappedGameRow): string {
  return g.queueId === QUEUES.ARENA ? `s${g.subteamId ?? g.puuid}` : `t${g.teamId}`;
}

/** Midnight to 5am in the stack's timezone. */
export function isNight(epochMs: number, timeZone: string): boolean {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone }).format(new Date(epochMs)));
  return h >= 0 && h < 5;
}

const TIERS = ["IRON", "BRONZE", "SILVER", "GOLD", "PLATINUM", "EMERALD", "DIAMOND", "MASTER", "GRANDMASTER", "CHALLENGER"];
const DIVS: Record<string, number> = { IV: 0, III: 1, II: 2, I: 3 };
function rankValue(r: RankInfo | null): number {
  if (!r) return -1;
  const t = TIERS.indexOf(r.tier.toUpperCase());
  if (t < 0) return -1;
  return t * 10_000 + (t >= 7 ? 0 : (DIVS[r.rank] ?? 0) * 1_000) + r.lp;
}
