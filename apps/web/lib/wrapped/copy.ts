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

/** Card titles by the metric that defines a player and which end of it they're on. */
export const TITLES: Record<MetricKey, { high: string; low: string }> = {
  games: { high: "The Grinder", low: "The Weekend Warrior" },
  winrate: { high: "The Smurf", low: "The Cursed One" },
  kda: { high: "The KDA Player", low: "The Sacrifice" },
  deaths: { high: "The Inter", low: "The Survivor" },
  timeDead: { high: "Grey Screen Enjoyer", low: "Unkillable" },
  pings: { high: "The Question Mark", low: "The Silent Type" },
  mvpRate: { high: "The Carry", low: "The Passenger" },
  night: { high: "The Night Owl", low: "In Bed by Midnight" },
  surrender: { high: "The White Flag", low: "Plays It Out" },
  oneTrick: { high: "The One-Trick", low: "The Fill Player" },
};

/** A card's title: the stat they lead the stack in, or their main when they lead nothing. */
export function titleFor(c: WrappedCard): string {
  if (c.title.key === "main") return c.main ? `The ${championName(c.main.championName)} Enjoyer` : "The Wildcard";
  return TITLES[c.title.key][c.title.side];
}

const nth = (n: number) => (n === 1 ? "" : n === 2 ? "2nd " : n === 3 ? "3rd " : `${n}th `);

/** How each stat reads at its two ends ("most games", "lowest winrate"). */
const WORDS: Record<MetricKey, [high: string, low: string]> = {
  games: ["most", "fewest"],
  winrate: ["highest", "lowest"],
  kda: ["highest", "lowest"],
  deaths: ["most", "fewest"],
  timeDead: ["most", "least"],
  pings: ["most", "fewest"],
  mvpRate: ["highest", "lowest"],
  night: ["highest", "lowest"],
  surrender: ["highest", "lowest"],
  oneTrick: ["highest", "lowest"],
};

/** One line per standout stat on a player's card, e.g. "Dead per game · 6:18 · Most in the stack". */
export function cardStatLine(s: CardStat): { label: string; value: string; place: string } {
  const word = WORDS[s.key][s.side === "high" ? 0 : 1];
  const where = `${nth(s.place)}${word} in the stack`;
  const place = where.charAt(0).toUpperCase() + where.slice(1);
  const p = (f: number) => `${Math.round(f * 100)}%`;
  switch (s.key) {
    case "games":
      return { label: "Games played", value: Math.round(s.value).toLocaleString("en"), place };
    case "winrate":
      return { label: "Winrate", value: p(s.value), place };
    case "kda":
      return { label: "KDA", value: s.value.toFixed(2), place };
    case "deaths":
      return { label: "Deaths per game", value: s.value.toFixed(1), place };
    case "timeDead":
      return { label: "Dead per game", value: mmss(s.value), place };
    case "pings":
      return { label: "\u201c?\u201d pings per game", value: s.value.toFixed(1), place };
    case "mvpRate":
      return { label: "Team MVP", value: `${p(s.value)} of games`, place };
    case "night":
      return { label: "Games after midnight", value: p(s.value), place };
    case "surrender":
      return { label: "Losses by surrender", value: p(s.value), place };
    case "oneTrick":
      return { label: "Games on their main", value: p(s.value), place };
  }
}

export function mmss(seconds: number): string {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export const QUEUE_NAME: Record<number, string> = { 420: "Ranked Solo", 440: "Ranked Flex", 450: "ARAM", 1700: "Arena" };
