import { describe, expect, it } from "vitest";
import { computeWrapped, isNight, type WrappedGameRow, type WrappedPlayer } from "../src/wrapped.js";

const player = (puuid: string, tier?: string, lp = 0): WrappedPlayer => ({
  puuid,
  riotId: puuid.toUpperCase(),
  tag: "EUW",
  region: "euw1",
  profileIcon: null,
  rankSolo: tier ? { tier, rank: "II", lp, wins: 0, losses: 0 } : null,
});

const A = player("a", "GOLD", 10);
const B = player("b", "DIAMOND", 50);
const C = player("c");
const members = [A, B, C];

// Noon in Paris, so games are not "night" unless a test says so.
const NOON = Date.parse("2026-03-10T11:00:00Z");

let seq = 0;
function game(p: WrappedPlayer, o: Partial<WrappedGameRow> = {}): WrappedGameRow {
  return {
    matchId: o.matchId ?? `m${seq++}`,
    puuid: p.puuid,
    queueId: 440,
    start: NOON,
    durationSec: 1800,
    teamId: 100,
    subteamId: null,
    championId: 1,
    championName: "Annie",
    win: true,
    kills: 5,
    deaths: 5,
    assists: 5,
    timeDead: 100,
    missingPings: 0,
    surrendered: false,
    carry: 0.2,
    mvp: false,
    pentas: 0,
    damage: 20000,
    cs: 200,
    vision: 20,
    longestLife: 600,
    spree: 3,
    crit: 0,
    damageTaken: 25000,
    healShield: 0,
    cc: 10,
    steals: 0,
    soloKills: 1,
    teamDamagePct: 0.2,
    dodged: 10,
    placement: null,
    ...o,
  };
}

/** n games where `who` all play together on one team, with the given wins. */
function together(who: WrappedPlayer[], n: number, wins: number, o: Partial<WrappedGameRow> = {}): WrappedGameRow[] {
  const out: WrappedGameRow[] = [];
  for (let i = 0; i < n; i++) {
    const matchId = `t${seq++}`;
    for (const p of who) out.push(game(p, { matchId, win: i < wins, ...o }));
  }
  return out;
}

describe("computeWrapped", () => {
  it("counts games together only when 2+ members share a side", () => {
    const rows = [
      ...together([A, B], 3, 2), // together
      game(A, { matchId: "x1", teamId: 100 }),
      game(C, { matchId: "x1", teamId: 200 }), // same game, opposite teams: NOT together
      game(C, { matchId: "solo" }),
    ];
    const w = computeWrapped(members, rows, { from: 0, minGames: 1 });
    expect(w.cover.games).toBe(5);
    expect(w.cover.gamesTogether).toBe(3);
    expect(w.cover.hoursTogether).toBeCloseTo(1.5); // 3 × 30 min
  });

  it("uses the Arena subteam, not the team, for 'together'", () => {
    const rows = [
      game(A, { matchId: "ar", queueId: 1700, teamId: 0, subteamId: 2 }),
      game(B, { matchId: "ar", queueId: 1700, teamId: 0, subteamId: 5 }),
    ];
    expect(computeWrapped(members, rows, { from: 0, minGames: 1 }).cover.gamesTogether).toBe(0);
  });

  it("picks best and worst duo by winrate, honouring the min-games ladder", () => {
    const rows = [...together([A, B], 6, 5), ...together([A, C], 6, 1), ...together([B, C], 2, 2)];
    const w = computeWrapped(members, rows, { from: 0, minGames: 1 });
    expect(w.duos?.minGames).toBe(5); // nobody reaches 15 or 30
    expect([w.duos?.best.a.puuid, w.duos?.best.b.puuid].sort()).toEqual(["a", "b"]);
    expect(w.duos?.best.winrate).toBeCloseTo(5 / 6);
    expect([w.duos?.worst?.a.puuid, w.duos?.worst?.b.puuid].sort()).toEqual(["a", "c"]);
    // B+C is 2-0 but under 5 games, so it can't be "best".
  });

  it("excludes members under minGames from rate awards but not from the grinder", () => {
    const rows = [
      ...Array.from({ length: 10 }, () => game(A, { missingPings: 1 })),
      ...Array.from({ length: 10 }, () => game(B, { missingPings: 3 })),
      ...Array.from({ length: 2 }, () => game(C, { missingPings: 50 })),
    ];
    const w = computeWrapped(members, rows, { from: 0, minGames: 5 });
    expect(w.flamer?.winner.player.puuid).toBe("b"); // C pings more but only 2 games
    expect(w.flamer?.winner.value).toBe(3);
    expect(w.grinder?.ranking.map((r) => r.player.puuid)).toEqual(["a", "b", "c"]);
  });

  it("white flag = share of LOSSES that ended in a surrender", () => {
    const rows = [
      ...Array.from({ length: 10 }, (_, i) => game(A, { win: false, surrendered: i < 5 })),
      ...Array.from({ length: 10 }, () => game(A, { win: true, surrendered: true })), // enemy FF'd: ignored
      ...Array.from({ length: 10 }, (_, i) => game(B, { win: false, surrendered: i < 2 })),
    ];
    const w = computeWrapped(members, rows, { from: 0, minGames: 5 });
    expect(w.whiteFlag?.winner.player.puuid).toBe("a");
    expect(w.whiteFlag?.winner.value).toBeCloseTo(0.5);
  });

  it("game of the year prefers a pentakill; inting of the year is most deaths", () => {
    const rows = [
      game(A, { kills: 20, deaths: 0, assists: 10, championName: "Jinx" }),
      game(B, { kills: 12, deaths: 6, assists: 5, pentas: 1, championName: "Katarina" }),
      game(C, { kills: 1, deaths: 18, assists: 2, championName: "Yasuo" }),
      game(A, { kills: 30, deaths: 0, assists: 30, queueId: 1700 }), // Arena: excluded
    ];
    const w = computeWrapped(members, rows, { from: 0, minGames: 1 });
    expect(w.gameOfYear?.championName).toBe("Katarina");
    expect(w.intOfYear?.championName).toBe("Yasuo");
    expect(w.intOfYear?.deaths).toBe(18);
  });

  it("curse needs 10+ games on the champion", () => {
    const rows = [
      ...Array.from({ length: 3 }, () => game(A, { championName: "Teemo", win: false })),
      ...Array.from({ length: 10 }, (_, i) => game(B, { championName: "Thresh", win: i < 2 })),
    ];
    const w = computeWrapped(members, rows, { from: 0, minGames: 1 });
    expect(w.curse?.championName).toBe("Thresh");
    expect(w.curse?.winrate).toBeCloseTo(0.2);
  });

  it("orders standings by solo rank, unranked last", () => {
    const w = computeWrapped(members, [], { from: 0 });
    expect(w.standings.map((p) => p.puuid)).toEqual(["b", "a", "c"]);
  });

  it("gives each eligible member a card with up to 3 stats and distinct titles where possible", () => {
    const rows = [
      ...Array.from({ length: 30 }, () => game(A, { timeDead: 600 })),
      ...Array.from({ length: 20 }, () => game(B, { missingPings: 9 })),
      ...Array.from({ length: 25 }, () => game(C, { win: false })),
    ];
    const w = computeWrapped(members, rows, { from: 0, minGames: 10 });
    expect(w.cards).toHaveLength(3);
    for (const c of w.cards) expect(c.stats.length).toBeLessThanOrEqual(3);
    const titles = w.cards.map((c) => `${c.title.key}:${c.title.side}`);
    expect(new Set(titles).size).toBe(3);
    // A leads games, time dead and win streak; the title goes to the most impressive lead.
    expect(w.cards.find((c) => c.player.puuid === "a")?.title.key).toBe("streak");
  });
});

describe("computeWrapped: player cards", () => {
  const D = player("d");
  const E = player("e");
  const five = [A, B, C, D, E];
  // Everyone is distinct on several feats, so the picker has room to vary the cards.
  const rows = [
    ...Array.from({ length: 30 }, (_, i) => game(A, { kills: 12, damage: 40000, win: i % 3 !== 0 })),
    ...Array.from({ length: 25 }, (_, i) => game(B, { assists: 20, healShield: 30000, cc: 60, win: i % 2 === 0 })),
    ...Array.from({ length: 22 }, (_, i) => game(C, { deaths: 2, timeDead: 30, longestLife: 1500, win: i % 2 === 0 })),
    ...Array.from({ length: 21 }, (_, i) => game(D, { cs: 320, vision: 50, pentas: i === 0 ? 2 : 0, win: i % 4 === 0 })),
    ...Array.from({ length: 20 }, (_, i) => game(E, { soloKills: 5, crit: 1800, steals: i < 3 ? 1 : 0, win: i % 2 === 1 })),
  ];
  const w = computeWrapped(five, rows, { from: 0, minGames: 10 });
  const of = (p: WrappedPlayer) => w.cards.find((c) => c.player.puuid === p.puuid)!;

  it("leads with each member's own standout feats", () => {
    expect(of(A).stats.map((s) => s.key)).toEqual(expect.arrayContaining(["kills"]));
    expect(of(D).stats.map((s) => s.key)).toContain("pentas");
    expect(of(E).stats.some((s) => ["soloKills", "maxCrit", "steals"].includes(s.key))).toBe(true);
  });

  it("doesn't repeat the same stat across most cards", () => {
    const counts = new Map<string, number>();
    for (const c of w.cards) for (const s of c.stats) counts.set(s.key, (counts.get(s.key) ?? 0) + 1);
    expect(Math.max(...counts.values())).toBeLessThanOrEqual(2);
  });

  it("measures every line against the stack", () => {
    const pentas = of(D).stats.find((s) => s.key === "pentas")!;
    expect(pentas).toMatchObject({ value: 2, place: 1, side: "high", next: 0, of: 5 });
    expect(pentas.avg).toBeCloseTo(0.4);
  });
});

describe("computeWrapped: review fixes", () => {
  it("keeps Arena out of per-game rates (time dead) but counts it for the grinder", () => {
    const rows = [
      ...Array.from({ length: 20 }, () => game(A, { timeDead: 200 })),
      ...Array.from({ length: 20 }, () => game(A, { queueId: 1700, teamId: 0, subteamId: 1, timeDead: 1000 })),
      ...Array.from({ length: 20 }, () => game(B, { timeDead: 300 })),
    ];
    const w = computeWrapped(members, rows, { from: 0, minGames: 10 });
    expect(w.grey?.winner.player.puuid).toBe("b");
    expect(w.grey?.ranking.find((r) => r.player.puuid === "a")?.value).toBe(200);
    expect(w.grinder?.winner.player.puuid).toBe("a");
    expect(w.grinder?.winner.value).toBe(40);
  });

  it("only titles a card after a stat the member leads, and agrees with the award slide", () => {
    const rows = [
      ...Array.from({ length: 20 }, () => game(A, { timeDead: 600, missingPings: 5 })),
      ...Array.from({ length: 20 }, () => game(B, { timeDead: 500, missingPings: 9 })),
      ...Array.from({ length: 20 }, () => game(C, { timeDead: 100, missingPings: 1 })),
    ];
    const w = computeWrapped(members, rows, { from: 0, minGames: 10 });
    for (const c of w.cards) {
      if (c.title.key === "main") continue;
      const s = c.stats.find((x) => x.key === c.title.key && x.side === c.title.side);
      expect(s?.place).toBe(1);
    }
    expect(w.cards.find((c) => c.player.puuid === "a")?.title).toEqual({ key: "timeDead", side: "high" });
    expect(w.grey?.winner.player.puuid).toBe("a");
  });

  it("night owl is a share of games, not a raw count", () => {
    const late = Date.parse("2026-03-10T01:30:00Z"); // 02:30 Paris
    const rows = [
      ...Array.from({ length: 100 }, (_, i) => game(A, { start: i < 10 ? late : NOON })), // 10%
      ...Array.from({ length: 20 }, (_, i) => game(B, { start: i < 8 ? late : NOON })), // 40%
    ];
    const w = computeWrapped(members, rows, { from: 0, minGames: 10 });
    expect(w.nightOwl?.winner.player.puuid).toBe("b");
    expect(w.nightOwl?.winner.value).toBeCloseTo(0.4);
  });

  it("no curse unless the champion is actually losing; no inting crown from ARAM", () => {
    const rows = [
      ...Array.from({ length: 10 }, (_, i) => game(A, { championName: "Thresh", win: i < 5 })), // 50%
      game(B, { queueId: 450, deaths: 30, championName: "Sona" }),
      game(C, { deaths: 12, championName: "Yasuo" }),
    ];
    const w = computeWrapped(members, rows, { from: 0, minGames: 1 });
    expect(w.curse).toBeNull();
    expect(w.intOfYear?.championName).toBe("Yasuo");
  });
});

describe("isNight", () => {
  it("is midnight to 5am in the given zone", () => {
    expect(isNight(Date.parse("2026-03-10T01:30:00Z"), "Europe/Paris")).toBe(true); // 02:30 Paris
    expect(isNight(Date.parse("2026-03-10T04:30:00Z"), "Europe/Paris")).toBe(false); // 05:30 Paris
    expect(isNight(Date.parse("2026-03-10T22:59:00Z"), "Europe/Paris")).toBe(false); // 23:59 Paris
  });
});
