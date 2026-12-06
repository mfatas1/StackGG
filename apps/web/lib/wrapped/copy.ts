import type { MetricKey, CardStat, WrappedCard } from "@crewstats/stats";
import { championDisplayName as championName } from "@crewstats/shared/champions";

/*
 * Every joke in Wrapped lives here, so tone can be tuned without touching layout.
 * Rule: roast the stat, never the person's worth; every claim is backed by a number
 * shown on the same slide.
 */

/** Stable pick: the same stack always gets the same line, different stacks vary. */
export function pick<T>(seed: string, slot: string, options: readonly T[]): T {
  let h = 2166136261;
  for (const ch of `${seed}:${slot}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return options[Math.abs(h) % options.length]!;
}

export const hoursQuips = (hours: number): readonly string[] => {
  const days = Math.floor(hours / 24);
  if (days >= 2)
    return [
      `That's ${days} full days. Your families miss you.`,
      `${days} days of your lives. No refunds.`,
      `That's ${days} days you'll never get back. Worth it? Probably.`,
    ];
  if (days === 1) return ["That's a full day. Sunlight sold separately.", "A whole day of your lives. No refunds."];
  return ["That's a work shift. Unpaid.", "Basically a part-time job. Unpaid."];
};

export const grinderQuips = (name: string) =>
  [`Someone check on ${name}.`, `${name}, the sun is still out there.`, `${name} doesn't play League. League plays ${name}.`] as const;

export const lastPlaceQuips = (name: string) =>
  [`${name} isn't hardstuck, they're load-bearing.`, `${name} is holding the ladder up for everyone.`, `Somebody has to be last. Sorry, ${name}.`] as const;

export const cursedDuoQuips = [
  "Never let them queue together again.",
  "Same team, different games.",
  "The enemy team's favourite duo.",
] as const;

export const bestDuoQuips = ["Book them a wedding venue.", "Dynamic duo. Disgustingly so.", "Statistically, never queue apart."] as const;

export const greyQuips = (hours: number) =>
  [
    `${hours} hours of grey screen. That's a part-time job.`,
    `${hours} hours spent respawning. Great view of the shop though.`,
    `${hours} hours staring at the death timer.`,
  ] as const;

export const flamerQuips = ["Their ? key is worn smooth.", "Every ping a love letter.", "Communication: technically."] as const;
export const whiteFlagQuips = ["Their games end at 15 more than anyone's.", "The vote passes. Again.", "Gone before the second dragon."] as const;
export const intQuips = ["The enemy jungler sends their thanks.", "Riot sent a welfare check.", 'Some call it inting. They call it "making space".'] as const;
export const goyQuips = ["Still bringing this up at dinner.", "Peak. Never to be repeated.", "This one's going in the group chat forever."] as const;
export const curseQuips = (champ: string) => [`Let ${champ} go.`, `${champ} is not the problem. Or is it?`, `Maybe ${champ} isn't your champ.`] as const;
export const nightQuips = ["Sleep is for people who aren't one win from promotion.", "One more game. Then one more.", "The 3am queue knows them by name."] as const;

/** Card titles by the metric that defines a player and which end of it they lead. */
export const TITLES: Record<MetricKey, { high?: string; low?: string }> = {
  games: { high: "The Grinder", low: "The Weekend Warrior" },
  winrate: { high: "The Smurf", low: "The Cursed One" },
  kda: { high: "The KDA Player", low: "The Sacrifice" },
  deaths: { high: "The Inter", low: "The Survivor" },
  timeDead: { high: "Grey Screen Enjoyer", low: "Unkillable" },
  pings: { high: "The Question Mark" },
  mvpRate: { high: "The Carry", low: "The Passenger" },
  night: { high: "The Night Owl" },
  surrender: { high: "The White Flag", low: "Plays It Out" },
  oneTrick: { high: "The One-Trick" },
  pool: { high: "The Collector" },
  kills: { high: "The Bloodthirsty" },
  assists: { high: "The Enabler" },
  damage: { high: "The DPS Check" },
  teamDamage: { high: "The Main Character" },
  soloKills: { high: "The Duelist" },
  tank: { high: "The Frontline" },
  healer: { high: "The Babysitter" },
  cc: { high: "The Jailer" },
  cs: { high: "The Farmer" },
  vision: { high: "The Lighthouse" },
  dodged: { high: "Matrix Mode" },
  streak: { high: "The Heater" },
  arenaPlace: { low: "The Gladiator" },
  arenaWins: { high: "Arena Royalty" },
  maxKills: { high: "The Bloodbath" },
  maxSpree: { high: "The Unstoppable" },
  maxCrit: { high: "The Crit Machine" },
  maxLife: { high: "The Immortal" },
  maxDamage: { high: "The Nuke" },
  pentas: { high: "The Penta Hunter" },
  steals: { high: "The Thief" },
};

/** A card's title: the stat they lead the stack in, or their main when they lead nothing. */
export function titleFor(c: WrappedCard): string {
  const main = c.main ? `The ${championName(c.main.championName)} Enjoyer` : "The Wildcard";
  if (c.title.key === "main") return main;
  return TITLES[c.title.key][c.title.side] ?? main;
}

const nth = (n: number) => (n === 2 ? "2nd" : n === 3 ? "3rd" : `${n}th`);
const pct = (f: number) => `${Math.round(f * 100)}%`;
const int = (n: number) => Math.round(n).toLocaleString("en");
const k = (n: number) => (n >= 10_000 ? `${(n / 1000).toFixed(1)}k` : int(n));

/** Label, how a value reads, and the words for each end ("most" / "fewest"). Records lead as "Stack record". */
const STAT: Record<MetricKey, { label: string; fmt: (v: number) => string; high: string; low: string; record?: true }> = {
  games: { label: "Games played", fmt: int, high: "most", low: "fewest" },
  winrate: { label: "Winrate", fmt: pct, high: "highest", low: "lowest" },
  kda: { label: "KDA", fmt: (v) => v.toFixed(2), high: "highest", low: "lowest" },
  deaths: { label: "Deaths per game", fmt: (v) => v.toFixed(1), high: "most", low: "fewest" },
  timeDead: { label: "Dead per game", fmt: (v) => mmss(v), high: "most", low: "least" },
  pings: { label: "\u201c?\u201d pings per game", fmt: (v) => v.toFixed(1), high: "most", low: "fewest" },
  mvpRate: { label: "Team MVP rate", fmt: pct, high: "highest", low: "lowest" },
  night: { label: "Games after midnight", fmt: pct, high: "most", low: "fewest" },
  surrender: { label: "Losses by surrender", fmt: pct, high: "most", low: "fewest" },
  oneTrick: { label: "Games on their main", fmt: pct, high: "most", low: "fewest" },
  pool: { label: "Champions played", fmt: int, high: "most", low: "fewest" },
  kills: { label: "Kills per game", fmt: (v) => v.toFixed(1), high: "most", low: "fewest" },
  assists: { label: "Assists per game", fmt: (v) => v.toFixed(1), high: "most", low: "fewest" },
  damage: { label: "Damage per minute", fmt: int, high: "most", low: "least" },
  teamDamage: { label: "Share of team damage", fmt: pct, high: "biggest", low: "smallest" },
  soloKills: { label: "Solo kills per game", fmt: (v) => v.toFixed(2), high: "most", low: "fewest" },
  tank: { label: "Damage soaked per minute", fmt: int, high: "most", low: "least" },
  healer: { label: "Heals & shields per game", fmt: k, high: "most", low: "least" },
  cc: { label: "Crowd control per game", fmt: (v) => `${Math.round(v)}s`, high: "most", low: "least" },
  cs: { label: "CS per minute", fmt: (v) => v.toFixed(1), high: "most", low: "fewest" },
  vision: { label: "Vision score per minute", fmt: (v) => v.toFixed(2), high: "highest", low: "lowest" },
  dodged: { label: "Skillshots dodged per game", fmt: (v) => v.toFixed(1), high: "most", low: "fewest" },
  streak: { label: "Longest win streak", fmt: (v) => `${int(v)} wins`, high: "longest", low: "shortest" },
  arenaPlace: { label: "Average Arena finish", fmt: (v) => v.toFixed(1), high: "worst", low: "best" },
  arenaWins: { label: "Arena 1st places", fmt: int, high: "most", low: "fewest" },
  maxKills: { label: "Most kills in one game", fmt: int, high: "most", low: "fewest", record: true },
  maxSpree: { label: "Longest killing spree", fmt: int, high: "longest", low: "shortest", record: true },
  maxCrit: { label: "Biggest crit", fmt: int, high: "biggest", low: "smallest", record: true },
  maxLife: { label: "Longest life", fmt: (v) => mmss(v), high: "longest", low: "shortest", record: true },
  maxDamage: { label: "Most damage in one game", fmt: int, high: "most", low: "least", record: true },
  pentas: { label: "Pentakills", fmt: int, high: "most", low: "fewest" },
  steals: { label: "Objectives stolen", fmt: int, high: "most", low: "fewest" },
};

/**
 * One line per standout stat on a player's card, always measured against the stack:
 * "Kills per game · 9.4 · Most in the stack, next 7.1" or "KDA · 3.12 · 2nd highest of 8, avg 2.60".
 */
export function cardStatLine(s: CardStat): { label: string; value: string; place: string } {
  const m = STAT[s.key];
  const word = s.side === "high" ? m.high : m.low;
  const lead = m.record && s.side === "high" ? "Stack record" : `${word.charAt(0).toUpperCase()}${word.slice(1)} in the stack`;
  const tied = s.next != null && m.fmt(s.next) === m.fmt(s.value);
  const place =
    s.place === 1
      ? `${lead}${tied ? ", tied" : s.next != null ? `, next ${m.fmt(s.next)}` : ""}`
      : `${nth(s.place)} ${word} of ${s.of}, avg ${m.fmt(s.avg)}`;
  return { label: m.label, value: m.fmt(s.value), place };
}

export function mmss(seconds: number): string {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export const QUEUE_NAME: Record<number, string> = { 420: "Ranked Solo", 440: "Ranked Flex", 450: "ARAM", 1700: "Arena" };
