"use client";
import Link from "next/link";
import type { WrappedData, WrappedCard, WrappedPlayer, WrappedDuo } from "@crewstats/stats";
import { champName, tierCrest, rankString } from "@/lib/format";
import * as C from "@/lib/wrapped/copy";
import { Slide, Kicker, Huge, Name, Quip, Rise, CountUp, Face, ChampFace, Splash, Bars, THEMES, type ThemeName } from "./kit";

export interface SlideDef {
  id: string;
  label: string;
  theme: ThemeName;
  /** How long the slide stays up before auto-advancing. */
  ms?: number;
  /** Interactive slides (card picker, outro) don't auto-advance. */
  interactive?: boolean;
  render: (ctx: SlideCtx) => React.ReactNode;
}

/** State and actions the story owns, so the on-screen slide and its exported copy match. */
export interface SlideCtx {
  card: number;
  setCard: (i: number) => void;
  share: () => void;
  shareLabel: string;
  goTo: (id: string) => void;
  copyLink: () => void;
  copied: boolean;
}

const nf = (n: number) => Math.round(n).toLocaleString("en");
const pct = (f: number) => `${Math.round(f * 100)}%`;

/** Turn the season's numbers into the ordered list of slides (skipping empty ones). */
export function buildSlides(d: WrappedData, stack: string, seed: string, year: number): SlideDef[] {
  const out: SlideDef[] = [];
  const add = (s: SlideDef) => out.push(s);
  const S = (theme: ThemeName, shape: Parameters<typeof Slide>[0]["shape"], label: string, body: React.ReactNode) => (
    <Slide theme={theme} shape={shape} stack={stack} label={label}>
      {body}
    </Slide>
  );

  // 1. Cover
  add({
    id: "cover",
    label: "Cover",
    theme: "teal",
    ms: 5000,
    render: () =>
      S("teal", "hex", "Cover", (
        <div className="flex flex-1 flex-col justify-between">
          <Rise>
            <Kicker color={THEMES.teal.accent}>StackGG Wrapped</Kicker>
          </Rise>
          <div>
            <Rise i={1}>
              <Huge size={34}>{year}</Huge>
            </Rise>
            <Rise i={2}>
              <p className="mt-[4cqw] text-[9cqw] font-extrabold leading-none tracking-[-0.03em]">{stack}</p>
            </Rise>
            <Rise i={3} className="mt-[5cqw]">
              <FaceRow players={d.members} ring={THEMES.teal.bg} />
            </Rise>
            <Rise i={4}>
              <p className="mt-[4cqw] text-[4.6cqw] font-semibold opacity-80">
                {d.members.length} friends. One season. Every receipt.
              </p>
            </Rise>
          </div>
          <Rise i={5}>
            <p className="text-[4cqw] font-semibold opacity-70">Tap to start →</p>
          </Rise>
        </div>
      )),
  });

  // 2. Hours together
  if (d.cover.gamesTogether > 0) {
    add({
      id: "hours",
      label: "Hours together",
      theme: "coral",
      ms: 6500,
      render: () =>
        S("coral", "sun", "Hours together", (
          <div className="flex flex-1 flex-col justify-center">
            <Rise>
              <Kicker>You spent</Kicker>
            </Rise>
            <Rise i={1}>
              <Huge size={30}>
                <CountUp value={d.cover.hoursTogether} />
              </Huge>
            </Rise>
            <Rise i={2}>
              <p className="mt-[2cqw] text-[8cqw] font-extrabold leading-none tracking-[-0.03em]">hours on the Rift together</p>
            </Rise>
            <Rise i={3} className="mt-[8cqw]">
              <p className="text-[4.6cqw] font-semibold opacity-80">across {nf(d.cover.gamesTogether)} games with 2+ of you on the same team.</p>
              <div className="mt-[3cqw]">
                <Quip>{C.pick(seed, "hours", C.hoursQuips(d.cover.hoursTogether))}</Quip>
              </div>
            </Rise>
          </div>
        )),
    });
  }

  // 3. The grinder
  if (d.grinder) {
    const g = d.grinder;
    const w = g.winner.player;
    add({
      id: "grinder",
      label: "The grinder",
      theme: "lime",
      render: () =>
        S("lime", "rings", "The grinder", (
          <div className="flex flex-1 flex-col justify-center">
            <Rise>
              <Kicker>The grinder</Kicker>
            </Rise>
            <Rise i={1} className="mt-[6cqw] flex min-w-0 items-center gap-[4cqw]">
              <Face id={w.profileIcon} name={w.riotId} size={20} ring={THEMES.lime.accent} />
              <Name max={14} room={74}>{w.riotId}</Name>
            </Rise>
            <Rise i={2} className="mt-[5cqw]">
              <p className="text-[13cqw] font-extrabold leading-none tracking-[-0.04em]" style={{ color: THEMES.lime.accent }}>
                <CountUp value={g.winner.value} /> games
              </p>
              <p className="mt-[2cqw] text-[4.6cqw] font-semibold">{C.pick(seed, "grind", C.grinderQuips(w.riotId))}</p>
            </Rise>
            <Rise i={3} className="mt-[12cqw]">
              <Bars
                rows={g.ranking.map((r) => ({ name: r.player.riotId, value: r.value, label: nf(r.value) }))}
                color={THEMES.lime.accent}
                track="rgba(30,26,77,.12)"
              />
            </Rise>
          </div>
        )),
    });
  }

  // 4. Final standings (top 9 + whoever is actually last, if the stack is big)
  const ranked = d.standings.filter((p) => p.rankSolo);
  if (ranked.length >= 2) {
    const rows = ranked.length <= 10 ? ranked.map((p, i) => ({ p, place: i + 1 })) : [...ranked.slice(0, 9).map((p, i) => ({ p, place: i + 1 })), { p: ranked[ranked.length - 1]!, place: ranked.length }];
    const last = ranked[ranked.length - 1]!;
    add({
      id: "standings",
      label: "Final standings",
      theme: "navy",
      ms: 11000,
      render: () =>
        S("navy", undefined, "Final standings", (
          <div className="flex flex-1 flex-col">
            <Rise>
              <Kicker color={THEMES.navy.accent}>Final standings · Solo queue</Kicker>
            </Rise>
            <Rise i={1} className="mt-[5cqw]">
              <Huge size={12}>Who climbed highest</Huge>
            </Rise>
            <ol className="mt-[6cqw] space-y-[2.2cqw]">
              {rows.map(({ p, place }, i) => (
                <Rise key={p.puuid} i={2 + i * 0.3}>
                  <li className="flex items-center gap-[3cqw]">
                    <span className="w-[7cqw] text-[5cqw] font-extrabold tabular-nums" style={{ color: place === 1 ? THEMES.navy.accent : undefined }}>
                      {place}
                    </span>
                    <Face id={p.profileIcon} name={p.riotId} size={9} />
                    <span className="min-w-0 flex-1 truncate text-[5cqw] font-bold">{p.riotId}</span>
                    <Crest tier={p.rankSolo!.tier} />
                    <span className="shrink-0 text-[3.8cqw] font-semibold opacity-80">{rankString(p.rankSolo)}</span>
                  </li>
                </Rise>
              ))}
            </ol>
            <Rise i={6} className="mt-auto pt-[4cqw]">
              <Quip>{C.pick(seed, "last", C.lastPlaceQuips(last.riotId))}</Quip>
            </Rise>
          </div>
        )),
    });
  }

  // 5. Best duo
  if (d.duos) {
    const { best, minGames } = d.duos;
    add({
      id: "duo",
      label: "Best duo",
      theme: "violet",
      ms: 7500,
      render: () =>
        S("violet", "half", "Best duo", (
          <div className="flex flex-1 flex-col justify-center">
            <Rise>
              <Kicker color={THEMES.violet.accent}>Best duo</Kicker>
            </Rise>
            <Rise i={1} className="mt-[6cqw]">
              <DuoFaces duo={best} ring={THEMES.violet.accent} size={24} />
            </Rise>
            <Rise i={2} className="mt-[5cqw]">
              <p className="text-[7.5cqw] font-extrabold leading-tight tracking-[-0.03em]">
                {best.a.riotId} <span className="opacity-60">+</span> {best.b.riotId}
              </p>
              <p className="mt-[3cqw] text-[26cqw] font-extrabold leading-[0.9] tracking-[-0.05em]" style={{ color: THEMES.violet.accent }}>
                {pct(best.winrate)}
              </p>
              <p className="mt-[1cqw] text-[4.6cqw] font-semibold">
                winrate together · {best.wins}–{best.games - best.wins} in {best.games} games
              </p>
            </Rise>
            <Rise i={3} className="mt-[6cqw]">
              <Quip>{C.pick(seed, "bestduo", C.bestDuoQuips)}</Quip>
              <p className="mt-[3cqw] text-[3.4cqw] font-semibold opacity-60">Pairs with {minGames}+ games on the same team.</p>
            </Rise>
          </div>
        )),
    });

    // 6. Cursed duo: the best joke in the whole thing gets its own slide
    const worst = d.duos.worst;
    if (worst) {
      add({
        id: "cursed",
        label: "Cursed duo",
        theme: "ink",
        ms: 7500,
        render: () =>
          S("ink", "stripes", "Cursed duo", (
            <div className="flex flex-1 flex-col justify-center">
              <Rise>
                <Kicker color={THEMES.ink.accent}>And the cursed duo</Kicker>
              </Rise>
              <Rise i={1} className="mt-[6cqw]">
                <DuoFaces duo={worst} size={24} grey />
              </Rise>
              <Rise i={2} className="mt-[5cqw]">
                <p className="text-[7.5cqw] font-extrabold leading-tight tracking-[-0.03em]">
                  {worst.a.riotId} <span className="opacity-60">+</span> {worst.b.riotId}
                </p>
                <p className="mt-[3cqw] text-[26cqw] font-extrabold leading-[0.9] tracking-[-0.05em]" style={{ color: THEMES.ink.accent }}>
                  {pct(worst.winrate)}
                </p>
                <p className="mt-[1cqw] text-[4.6cqw] font-semibold">
                  winrate together · {worst.wins}–{worst.games - worst.wins} in {worst.games} games
                </p>
              </Rise>
              <Rise i={3} className="mt-[6cqw]">
                <Quip>{C.pick(seed, "cursed", C.cursedDuoQuips)}</Quip>
              </Rise>
            </div>
          )),
      });
    }
  }

  // 7. The carry vs the passenger (same measure for both: share of games as team MVP)
  if (d.mvp && d.passenger && d.mvp.winner.player.puuid !== d.passenger.winner.player.puuid) {
    const m = d.mvp.winner;
    const p = d.passenger.winner;
    add({
      id: "carry",
      label: "The carry and the passenger",
      theme: "cream",
      render: () =>
        S("cream", undefined, "The carry and the passenger", (
          <div className="flex flex-1 flex-col justify-center">
            <Rise>
              <Kicker color={THEMES.cream.accent}>The carry</Kicker>
              <div className="mt-[3cqw] flex min-w-0 items-center gap-[4cqw]">
                <Face id={m.player.profileIcon} name={m.player.riotId} size={15} ring={THEMES.cream.accent} />
                <Name max={11} room={79}>{m.player.riotId}</Name>
              </div>
              <p className="mt-[3cqw] text-[20cqw] font-extrabold leading-[0.9] tracking-[-0.05em]" style={{ color: THEMES.cream.accent }}>
                {pct(m.value)}
              </p>
              <p className="mt-[1cqw] text-[4.6cqw] font-bold">of their {nf(m.games)} games as team MVP. Most in the stack.</p>
            </Rise>
            <div className="my-[7cqw] h-px w-full bg-current opacity-15" />
            <Rise i={2}>
              <Kicker>The passenger</Kicker>
              <div className="mt-[3cqw] flex min-w-0 items-center gap-[4cqw]">
                <Face id={p.player.profileIcon} name={p.player.riotId} size={15} />
                <Name max={11} room={79}>{p.player.riotId}</Name>
              </div>
              <p className="mt-[3cqw] text-[20cqw] font-extrabold leading-[0.9] tracking-[-0.05em] opacity-90">{pct(p.value)}</p>
              <p className="mt-[1cqw] text-[4.6cqw] font-bold">of {nf(p.games)} games as MVP. Thanks for the company.</p>
            </Rise>
            <p className="mt-[7cqw] text-[3.3cqw] font-semibold opacity-55">
              MVP = the highest carry score on the team that game (damage, kills, objectives, vision). Arena not counted.
            </p>
          </div>
        )),
    });
  }

  // 8. Grey screen: the number IS the slide
  if (d.grey) {
    const g = d.grey.winner;
    const totalHours = (g.value * g.games) / 3600;
    add({
      id: "grey",
      label: "Most time dead",
      theme: "ink",
      ms: 7500,
      render: () =>
        S("ink", undefined, "Most time dead", (
          <div className="flex flex-1 flex-col justify-center">
            <Rise>
              <Kicker color={THEMES.ink.accent}>Grey screen award</Kicker>
            </Rise>
            <Rise i={1} className="mt-[4cqw]">
              <p className="text-[46cqw] font-extrabold leading-[0.82] tracking-[-0.07em]" style={{ color: THEMES.ink.accent }}>
                <CountUp value={totalHours} />h
              </p>
              <p className="mt-[3cqw] text-[7cqw] font-extrabold leading-tight tracking-[-0.02em]">spent dead this season.</p>
            </Rise>
            <Rise i={2} className="mt-[6cqw]">
              <p className="text-[5.4cqw] font-bold">
                That&rsquo;s <span style={{ color: THEMES.ink.accent }}>{g.player.riotId}</span>.
              </p>
              <p className="mt-[1cqw] text-[4.2cqw] font-semibold opacity-75">
                {C.mmss(g.value)} per game, over {nf(g.games)} games. Most in the stack.
              </p>
            </Rise>
            <Rise i={3} className="mt-[6cqw]">
              <Quip>{C.pick(seed, "grey", C.greyQuips(Math.round(totalHours)))}</Quip>
            </Rise>
          </div>
        )),
    });
  }

  // 9. The Tribunal: whoever "?" pings most and whoever's losses end in a surrender most.
  // Both are always called out, however tame the stack is; only an all-zero stat is skipped.
  const flamer = d.flamer && d.flamer.winner.value > 0 ? d.flamer : null;
  const whiteFlag = d.whiteFlag && d.whiteFlag.winner.value > 0 ? d.whiteFlag : null;
  if (flamer || whiteFlag) {
    add({
      id: "tribunal",
      label: "The Tribunal",
      theme: "pink",
      ms: whiteFlag && flamer ? 10000 : 7500,
      render: () =>
        S("pink", "burst", "The Tribunal", (
          <div className="flex flex-1 flex-col justify-center">
            <Rise>
              <Kicker>The Tribunal finds…</Kicker>
            </Rise>
            {flamer && (
              <Rise i={1} className="mt-[7cqw]">
                <Verdict
                  player={flamer.winner.player}
                  big={flamer.winner.value.toFixed(1)}
                  unit={"“?” pings per game"}
                  line={`${nf(flamer.winner.value * flamer.winner.games)} in total. ${C.pick(seed, "flame", C.flamerQuips)}`}
                />
              </Rise>
            )}
            {whiteFlag && (
              <Rise i={2} className="mt-[9cqw]">
                <Verdict
                  player={whiteFlag.winner.player}
                  big={pct(whiteFlag.winner.value)}
                  unit="of their losses ended in a surrender"
                  line={`${nf(whiteFlag.winner.value * whiteFlag.winner.games)} of ${nf(whiteFlag.winner.games)} losses. ${C.pick(seed, "ff", C.whiteFlagQuips)}`}
                />
              </Rise>
            )}
          </div>
        )),
    });
  }

  // 10. Game of the year
  if (d.gameOfYear) {
    const g = d.gameOfYear;
    add({
      id: "goty",
      label: "Game of the year",
      theme: "navy",
      render: () => (
        <Slide
          theme="navy"
          stack={stack}
          label="Game of the year"
          backdrop={<Splash champion={g.championName} tint={THEMES.navy.bg} className="absolute inset-x-0 top-0 h-[105cqw]" />}
        >
          <div className="flex flex-1 flex-col">
            <Rise>
              <Kicker color={THEMES.navy.accent}>Game of the year</Kicker>
            </Rise>
            <div className="mt-auto">
              <Rise i={1}>
                {g.pentas > 0 && (
                  <span className="mb-[3cqw] inline-block rounded-full px-[3.5cqw] py-[1.2cqw] text-[3.8cqw] font-extrabold uppercase tracking-[0.12em]" style={{ background: THEMES.navy.accent, color: THEMES.navy.bg }}>
                    Pentakill
                  </span>
                )}
                <Name max={13}>{g.player.riotId}</Name>
                <p className="mt-[2cqw] text-[6cqw] font-bold">on {champName(g.championName)}</p>
              </Rise>
              <Rise i={2} className="mt-[5cqw]">
                <p className="text-[18cqw] font-extrabold leading-none tracking-[-0.04em]" style={{ color: THEMES.navy.accent }}>
                  {g.kills}/{g.deaths}/{g.assists}
                </p>
              </Rise>
              <Rise i={3}>
                <p className="mt-[2cqw] text-[4.2cqw] font-semibold opacity-80">
                  {C.QUEUE_NAME[g.queueId] ?? "Game"} · {Math.round(g.durationSec / 60)} min · {g.win ? "Victory" : "Defeat"} · {shortDate(g.start)}
                </p>
                <p className="mt-[3cqw] text-[5cqw] font-bold">{C.pick(seed, "goty", C.goyQuips)}</p>
              </Rise>
            </div>
          </div>
        </Slide>
      ),
    });
  }

  // 11. Inting of the year
  if (d.intOfYear) {
    const g = d.intOfYear;
    add({
      id: "int",
      label: "Inting of the year",
      theme: "ink",
      render: () => (
        <Slide
          theme="ink"
          stack={stack}
          label="Inting of the year"
          backdrop={<Splash champion={g.championName} tint={THEMES.ink.bg} className="absolute inset-x-0 top-0 h-[97cqw] grayscale" />}
        >
          <div className="flex flex-1 flex-col">
            <Rise>
              <Kicker color={THEMES.ink.accent}>Inting of the year</Kicker>
            </Rise>
            <div className="mt-auto">
              <Rise i={1}>
                <p className="text-[42cqw] font-extrabold leading-[0.8] tracking-[-0.06em]" style={{ color: THEMES.ink.accent }}>
                  {g.deaths}
                </p>
                <p className="text-[7cqw] font-extrabold">deaths. One game.</p>
              </Rise>
              <Rise i={2} className="mt-[4cqw]">
                <p className="text-[5.4cqw] font-bold">
                  {g.player.riotId} on {champName(g.championName)}, {g.kills}/{g.deaths}/{g.assists}
                </p>
                <p className="mt-[1cqw] text-[4.2cqw] font-semibold opacity-75">
                  {C.QUEUE_NAME[g.queueId] ?? "Game"} · {Math.round(g.durationSec / 60)} min · {g.win ? "somehow a win" : "a loss, shockingly"} · {shortDate(g.start)}
                </p>
              </Rise>
              <Rise i={3} className="mt-[4cqw]">
                <Quip>{C.pick(seed, "int", C.intQuips)}</Quip>
              </Rise>
            </div>
          </div>
        </Slide>
      ),
    });
  }

  // 12. Mains + the curse
  if (d.mains.length) {
    add({
      id: "mains",
      label: "Mains and curses",
      theme: "teal",
      ms: 11000,
      render: () =>
        S("teal", undefined, "Mains and curses", (
          <div className="flex flex-1 flex-col justify-center">
            <Rise>
              <Kicker color={THEMES.teal.accent}>Everyone&rsquo;s main</Kicker>
            </Rise>
            <div className="mt-[5cqw] grid grid-cols-2 gap-x-[4cqw] gap-y-[3.2cqw]">
              {d.mains.slice(0, 10).map((m, i) => (
                <Rise key={m.player.puuid} i={1 + i * 0.25} className="flex min-w-0 items-center gap-[2.5cqw]">
                  <ChampFace name={m.championName} size={11} />
                  <div className="min-w-0">
                    <p className="truncate text-[3.9cqw] font-extrabold leading-tight">{champName(m.championName)}</p>
                    <p className="truncate text-[3.2cqw] font-semibold opacity-75">
                      {m.player.riotId} · {m.games}g
                    </p>
                  </div>
                </Rise>
              ))}
            </div>
            {d.curse && (
              <Rise i={5} className="mt-[10cqw]">
                <div className="rounded-[5cqw] p-[5cqw]" style={{ background: THEMES.teal.accent, color: THEMES.teal.bg }}>
                  <p className="text-[3.8cqw] font-extrabold uppercase tracking-[0.14em]">The curse</p>
                  <div className="mt-[2cqw] flex items-center gap-[3cqw]">
                    <ChampFace name={d.curse.championName} size={13} />
                    <p className="min-w-0 text-[5.4cqw] font-extrabold leading-tight">
                      {d.curse.player.riotId} on {champName(d.curse.championName)}: {d.curse.wins}–{d.curse.games - d.curse.wins}
                    </p>
                  </div>
                  <p className="mt-[2cqw] text-[4.2cqw] font-bold">{C.pick(seed, "curse", C.curseQuips(champName(d.curse.championName)))}</p>
                </div>
              </Rise>
            )}
          </div>
        )),
    });
  }

  // 13. Night owls: share of their games started after midnight
  if (d.nightOwl) {
    const n = d.nightOwl;
    const count = (r: { value: number; games: number }) => Math.round(r.value * r.games);
    add({
      id: "night",
      label: "Night owls",
      theme: "violet",
      render: () =>
        S("violet", "sun", "Night owls", (
          <div className="flex flex-1 flex-col justify-center">
            <Rise>
              <Kicker color={THEMES.violet.accent}>After midnight</Kicker>
            </Rise>
            <Rise i={1} className="mt-[5cqw] flex min-w-0 items-center gap-[4cqw]">
              <Face id={n.winner.player.profileIcon} name={n.winner.player.riotId} size={18} ring={THEMES.violet.accent} />
              <Name max={13} room={76}>{n.winner.player.riotId}</Name>
            </Rise>
            <Rise i={2} className="mt-[5cqw]">
              <p className="text-[22cqw] font-extrabold leading-[0.9] tracking-[-0.05em]" style={{ color: THEMES.violet.accent }}>
                {pct(n.winner.value)}
              </p>
              <p className="mt-[1cqw] text-[4.6cqw] font-semibold">
                of their games started between midnight and 5am. That&rsquo;s {nf(count(n.winner))} games.
              </p>
              <p className="mt-[2cqw] text-[4.6cqw] font-semibold opacity-80">{C.pick(seed, "night", C.nightQuips)}</p>
            </Rise>
            <Rise i={3} className="mt-[10cqw]">
              <Bars
                rows={n.ranking.map((r) => ({ name: r.player.riotId, value: r.value, label: pct(r.value) }))}
                color={THEMES.violet.accent}
                track="rgba(255,255,255,.14)"
                max={4}
              />
            </Rise>
          </div>
        )),
    });
  }

  // 14. Player cards (interactive: pick yourself, share it)
  if (d.cards.length) {
    add({
      id: "cards",
      label: "Player cards",
      theme: "cream",
      interactive: true,
      render: (ctx) => <CardsSlide cards={d.cards} stack={stack} ctx={ctx} />,
    });
  }

  // 15. Outro
  add({
    id: "outro",
    label: "That's a wrap",
    theme: "coral",
    interactive: true,
    render: (ctx) =>
      S("coral", "sun", "That's a wrap", (
        <div className="flex flex-1 flex-col justify-center">
          <Rise>
            <Kicker>That&rsquo;s a wrap</Kicker>
          </Rise>
          <Rise i={1} className="mt-[4cqw]">
            <Huge size={15}>See you on the Rift.</Huge>
          </Rise>
          <Rise i={2} className="mt-[6cqw]">
            <FaceRow players={d.members} ring={THEMES.coral.bg} />
            <p className="mt-[4cqw] text-[4.6cqw] font-semibold">
              {nf(d.cover.gamesTogether)} games and {nf(d.cover.hoursTogether)} hours together. Same time next year?
            </p>
          </Rise>
          <div data-export-hide className="mt-[9cqw] flex flex-col gap-[2.5cqw]">
            {d.cards.length > 0 && (
              <OutroButton primary onClick={() => ctx.goTo("cards")}>
                Get your player card
              </OutroButton>
            )}
            <OutroButton onClick={ctx.copyLink}>{ctx.copied ? "Link copied" : "Copy link for the group chat"}</OutroButton>
            <OutroButton onClick={() => ctx.goTo("cover")}>Watch again</OutroButton>
            <Link href="/stack/new" className="mt-[1cqw] text-center text-[3.8cqw] font-bold underline underline-offset-4">
              Make a Wrapped for your own stack →
            </Link>
          </div>
        </div>
      )),
  });

  return out;
}

/* ---------- pieces ---------- */

function shortDate(ms: number) {
  // Fixed zone so the server and browser agree (no hydration mismatch).
  return new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

function Crest({ tier }: { tier: string }) {
  const src = tierCrest(tier);
  if (!src) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} crossOrigin="anonymous" alt="" className="h-[7cqw] w-[7cqw] shrink-0" />;
}

function FaceRow({ players, ring }: { players: WrappedPlayer[]; ring: string }) {
  const shown = players.slice(0, 10);
  return (
    <div className="flex">
      {shown.map((p, i) => (
        <div key={p.puuid} className={i ? "-ml-[2.4cqw]" : ""}>
          <Face id={p.profileIcon} name={p.riotId} size={10} ring={ring} />
        </div>
      ))}
    </div>
  );
}

function DuoFaces({ duo, ring, size, grey }: { duo: WrappedDuo; ring?: string; size: number; grey?: boolean }) {
  return (
    <div className={`flex ${grey ? "grayscale" : ""}`}>
      <Face id={duo.a.profileIcon} name={duo.a.riotId} size={size} ring={ring} />
      <div style={{ marginLeft: `-${size / 4}cqw` }}>
        <Face id={duo.b.profileIcon} name={duo.b.riotId} size={size} ring={ring} />
      </div>
    </div>
  );
}

function Verdict({ player, big, unit, line }: { player: WrappedPlayer; big: string; unit: string; line: string }) {
  return (
    <div>
      <div className="flex min-w-0 items-center gap-[3cqw]">
        <Face id={player.profileIcon} name={player.riotId} size={11} />
        <Name max={7} room={86}>{player.riotId}</Name>
      </div>
      <p className="mt-[2cqw] text-[17cqw] font-extrabold leading-none tracking-[-0.05em]">{big}</p>
      <p className="text-[5cqw] font-bold">{unit}</p>
      <p className="mt-[1.5cqw] text-[4.2cqw] font-semibold opacity-80">{line}</p>
    </div>
  );
}

function OutroButton({ children, onClick, primary }: { children: React.ReactNode; onClick: () => void; primary?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-full px-[5cqw] py-[3.2cqw] text-[4.2cqw] font-extrabold transition-transform active:scale-[0.98]"
      style={primary ? { background: THEMES.coral.fg, color: THEMES.coral.bg } : { background: "rgba(27,21,48,.12)", color: THEMES.coral.fg }}
    >
      {children}
    </button>
  );
}

/** Pick a friend → their card. The picker and buttons are left out of the saved image. */
function CardsSlide({ cards, stack, ctx }: { cards: WrappedCard[]; stack: string; ctx: SlideCtx }) {
  const i = Math.min(ctx.card, cards.length - 1);
  const c = cards[i]!;
  const t = THEMES.cream;
  return (
    <Slide
      theme="cream"
      stack={stack}
      label={`${c.player.riotId}'s card`}
      backdrop={
        c.main ? <Splash key={c.main.championName} champion={c.main.championName} tint={t.bg} className="absolute inset-x-0 top-0 h-[86cqw]" /> : undefined
      }
    >
      <div className="flex flex-1 flex-col">
        {/* Solid panel under the text so it reads on any splash, at any screen height. */}
        <div className="relative mt-auto">
          <div aria-hidden className="absolute -inset-x-[10cqw] -bottom-[40cqw] -top-[16cqw]" style={{ background: `linear-gradient(180deg, transparent 0, ${t.bg} 16cqw)` }} />
          <div className="relative">
            <Kicker color={t.accent}>Player card</Kicker>
            <div className="mt-[3cqw] flex min-w-0 items-center gap-[3cqw]">
              <Face id={c.player.profileIcon} name={c.player.riotId} size={12} ring={t.accent} />
              <Name max={7} room={84}>{c.player.riotId}</Name>
            </div>
            <p className="mt-[3cqw] text-[11cqw] font-extrabold leading-[0.92] tracking-[-0.045em]" style={{ color: t.accent }}>
              {C.titleFor(c)}
            </p>
            <dl className="mt-[4cqw]">
              {c.stats.map((s) => {
                const line = C.cardStatLine(s);
                return (
                  <div key={`${s.key}:${s.side}`} className="flex items-baseline justify-between gap-[3cqw] border-t py-[2cqw]" style={{ borderColor: "rgba(24,39,46,.15)" }}>
                    <dt className="text-[4cqw] font-semibold opacity-80">
                      {line.label}
                      <span className="block text-[3.2cqw] opacity-75">{line.place}</span>
                    </dt>
                    <dd className="shrink-0 text-[6cqw] font-extrabold tabular-nums">{line.value}</dd>
                  </div>
                );
              })}
            </dl>
            <p className="mt-[2cqw] text-[3.6cqw] font-semibold opacity-75">
              {nf(c.games)} games · {Math.round(c.hours)}h · {c.main ? `${champName(c.main.championName)} main` : "no main"}
            </p>
          </div>
        </div>
        <div data-export-hide className="relative mt-[4cqw]">
          <div className="flex items-center justify-between gap-[3cqw]">
            <p className="text-[3.4cqw] font-bold uppercase tracking-[0.14em] opacity-70">Who are you?</p>
            <button
              type="button"
              onClick={ctx.share}
              className="rounded-full px-[4cqw] py-[1.8cqw] text-[3.6cqw] font-extrabold"
              style={{ background: t.accent, color: t.bg }}
            >
              {ctx.shareLabel === "Share" ? "Share my card" : ctx.shareLabel}
            </button>
          </div>
          {/* Everyone visible at once: balanced rows of at most 7, no hidden sideways scroll. */}
          <div
            className="mt-[2.5cqw] grid gap-x-[1.5cqw] gap-y-[2cqw]"
            style={{ gridTemplateColumns: `repeat(${Math.ceil(cards.length / Math.ceil(cards.length / 7))}, minmax(0, 1fr))` }}
          >
            {cards.map((x, j) => (
              <button
                key={x.player.puuid}
                type="button"
                onClick={() => ctx.setCard(j)}
                aria-label={`Show ${x.player.riotId}'s card`}
                aria-pressed={j === i}
                className="flex min-w-0 flex-col items-center gap-[1cqw] transition-opacity"
                style={{ opacity: j === i ? 1 : 0.6 }}
              >
                <span className="rounded-full" style={{ outline: j === i ? `0.7cqw solid ${t.accent}` : "none", outlineOffset: "0.5cqw" }}>
                  <Face id={x.player.profileIcon} name={x.player.riotId} size={cards.length > 7 ? 8.5 : 10} />
                </span>
                <span className="w-full truncate text-center text-[2.6cqw] font-bold">{x.player.riotId}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </Slide>
  );
}
