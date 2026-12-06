"use client";
import { createContext, useContext, useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { champSplash, champIcon, profileIcon } from "@/lib/format";

/*
 * Wrapped visual kit. Every size is in `cqw` (percent of the slide's width), so a slide
 * looks identical on a phone, a desktop frame, and the exported 1080×1920 image.
 * One colour pair + one shape + one big idea per slide; nothing else.
 */

export type ThemeName = "teal" | "coral" | "navy" | "lime" | "violet" | "pink" | "cream" | "ink";

export const THEMES: Record<ThemeName, { bg: string; fg: string; accent: string; soft: string }> = {
  teal: { bg: "#0E3B3D", fg: "#F4ECDD", accent: "#F2C14E", soft: "#1C5457" },
  coral: { bg: "#FF6A4D", fg: "#1B1530", accent: "#FFF1D6", soft: "#FF8A72" },
  navy: { bg: "#141A3B", fg: "#F4ECDD", accent: "#F2C14E", soft: "#232B57" },
  lime: { bg: "#D9F45E", fg: "#1E1A4D", accent: "#4B2BE0", soft: "#C6E63F" },
  violet: { bg: "#4B2BE0", fg: "#F4ECDD", accent: "#D9F45E", soft: "#5C40EE" },
  pink: { bg: "#FF5FA2", fg: "#1B1530", accent: "#FFF1D6", soft: "#FF7DB4" },
  cream: { bg: "#F1E8D6", fg: "#18272E", accent: "#E0563B", soft: "#E5D9C0" },
  ink: { bg: "#101012", fg: "#F4ECDD", accent: "#FF6A4D", soft: "#1E1E22" },
};

/** True while a slide is being rendered to an image: skip entrance animations. */
export const ExportingCtx = createContext(false);

/** The season year, for the footer stamp on every slide. */
export const YearCtx = createContext(new Date().getUTCFullYear());

/**
 * No animation when exporting or when the user prefers reduced motion. The motion
 * preference is only read after mount: the server can't know it, so reading it during
 * hydration would leave the server's opacity-0 markup stuck on screen.
 */
function useCalm() {
  const reduce = useReducedMotion();
  const exporting = useContext(ExportingCtx);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return exporting || (mounted && !!reduce);
}

/** Fades/slides a block in; `i` staggers siblings. */
export function Rise({ i = 0, children, className = "" }: { i?: number; children: React.ReactNode; className?: string }) {
  const calm = useCalm();
  if (calm) return <div className={className}>{children}</div>;
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: "6cqw" }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.15 + i * 0.18, duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
    >
      {children}
    </motion.div>
  );
}

/** Counts up to `value` once (or shows it straight away when calm/exporting). */
export function CountUp({ value, format = (n) => Math.round(n).toLocaleString("en"), delay = 0.3 }: { value: number; format?: (n: number) => string; delay?: number }) {
  const calm = useCalm();
  const [n, setN] = useState(calm ? value : 0);
  useEffect(() => {
    if (calm) return setN(value);
    let raf = 0;
    const start = performance.now() + delay * 1000;
    const dur = 1300;
    const tick = (t: number) => {
      const p = Math.min(1, Math.max(0, (t - start) / dur));
      setN(value * (1 - (1 - p) ** 3));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, calm, delay]);
  return <span className="tabular-nums">{format(n)}</span>;
}

/** The slide canvas: 9:16, theme colours, one background shape, and the footer mark. */
export function Slide({
  theme,
  shape,
  stack,
  children,
  label,
  backdrop,
}: {
  theme: ThemeName;
  shape?: ShapeName;
  stack: string;
  children: React.ReactNode;
  label: string;
  /** Full-bleed art behind the content (e.g. a splash), ignoring the slide padding. */
  backdrop?: React.ReactNode;
}) {
  const t = THEMES[theme];
  const year = useContext(YearCtx);
  return (
    // Two size containers: the outer one (the whole slide) sizes padding, art and footer;
    // the inner one (the padded content box) sizes everything a slide puts inside it.
    <div className="h-full w-full" style={{ containerType: "inline-size" } as React.CSSProperties}>
    <section
      role="group"
      aria-label={label}
      className="relative flex h-full w-full flex-col overflow-hidden px-[8cqw] pb-[6cqw] pt-[19cqw] font-sans"
      style={{ background: t.bg, color: t.fg }}
    >
      {backdrop}
      {shape && <Shape name={shape} color={t.soft} accent={t.accent} />}
      <div className="relative z-10 flex min-h-0 flex-1 flex-col" style={{ containerType: "inline-size" } as React.CSSProperties}>
        {children}
      </div>
      <footer className="relative z-10 mt-[4cqw] flex items-center justify-between text-[2.6cqw] font-semibold uppercase tracking-[0.18em] opacity-70">
        <span className="normal-case tracking-[0.04em]">stackgg.app</span>
        <span className="max-w-[60%] truncate">
          <span className="normal-case tracking-normal">{stack}</span> · {year} Wrapped
        </span>
      </footer>
    </section>
    </div>
  );
}

export function Kicker({ children, color }: { children: React.ReactNode; color?: string }) {
  return (
    <p className="text-[4cqw] font-bold uppercase tracking-[0.16em]" style={color ? { color } : undefined}>
      {children}
    </p>
  );
}

/** The one huge line on a slide. */
export function Huge({ children, size = 17 }: { children: React.ReactNode; size?: number }) {
  return (
    <h2 className="font-extrabold leading-[0.9] tracking-[-0.045em]" style={{ fontSize: `${size}cqw` }}>
      {children}
    </h2>
  );
}

/**
 * A player's name at display size. Riot IDs run up to 16 characters, so the size shrinks
 * with length to stay on one line. `room` is the width it may use, in cqw of the content box.
 */
export function Name({ children, max = 13, room = 100 }: { children: string; max?: number; room?: number }) {
  // Extra-bold grotesk averages ~0.6em per glyph.
  const size = Math.min(max, room / (Math.max(children.length, 1) * 0.6));
  return (
    <h2 className="min-w-0 truncate font-extrabold leading-[0.95] tracking-[-0.04em]" style={{ fontSize: `${size}cqw` }}>
      {children}
    </h2>
  );
}

export function Quip({ children }: { children: React.ReactNode }) {
  return <p className="text-[5.2cqw] font-semibold leading-[1.2] tracking-[-0.01em]">{children}</p>;
}

/** Round player face (League profile icon), initials fallback. */
export function Face({ id, name, size = 16, ring }: { id: number | null; name: string; size?: number; ring?: string }) {
  const [broken, setBroken] = useState(false);
  const src = broken ? null : profileIcon(id);
  const style = { width: `${size}cqw`, height: `${size}cqw`, boxShadow: ring ? `0 0 0 ${size / 16}cqw ${ring}` : undefined };
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} crossOrigin="anonymous" alt="" className="shrink-0 rounded-full object-cover" style={style} onError={() => setBroken(true)} />
  ) : (
    <span className="grid shrink-0 place-items-center rounded-full bg-black/20 font-bold" style={{ ...style, fontSize: `${size / 3}cqw` }}>
      {name.slice(0, 2)}
    </span>
  );
}

export function ChampFace({ name, size = 14 }: { name: string; size?: number }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={champIcon(name)} crossOrigin="anonymous" alt="" className="shrink-0 rounded-[18%] object-cover" style={{ width: `${size}cqw`, height: `${size}cqw` }} />
  );
}

/** Champion splash art filling a framed area, tinted toward the slide colour at the bottom. */
export function Splash({ champion, tint, className = "", position = "center 20%" }: { champion: string; tint: string; className?: string; position?: string }) {
  return (
    <div className={`overflow-hidden ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={champSplash(champion)} crossOrigin="anonymous" alt="" className="absolute inset-0 h-full w-full object-cover" style={{ objectPosition: position }} />
      <div className="absolute inset-0" style={{ background: `linear-gradient(180deg, transparent 45%, ${tint} 100%)` }} />
    </div>
  );
}

/** Minimal ranking bars: name + value, longest bar = leader. */
export function Bars({ rows, color, track, max = 5 }: { rows: { name: string; value: number; label: string }[]; color: string; track: string; max?: number }) {
  const top = rows.slice(0, max);
  const peak = Math.max(...top.map((r) => r.value), 1e-9);
  return (
    <ol className="space-y-[2.2cqw]">
      {top.map((r, i) => (
        <li key={r.name + i}>
          <div className="mb-[0.8cqw] flex items-baseline justify-between text-[3.8cqw] font-semibold">
            <span className="truncate">
              <span className="mr-[1.5cqw] opacity-60">{i + 1}</span>
              {r.name}
            </span>
            <span className="tabular-nums">{r.label}</span>
          </div>
          <div className="h-[1.6cqw] overflow-hidden rounded-full" style={{ background: track }}>
            <GrowBar pct={r.value / peak} color={color} i={i} />
          </div>
        </li>
      ))}
    </ol>
  );
}

function GrowBar({ pct, color, i }: { pct: number; color: string; i: number }) {
  const calm = useCalm();
  const width = `${Math.max(4, pct * 100)}%`;
  if (calm) return <div className="h-full rounded-full" style={{ width, background: color }} />;
  return (
    <motion.div
      className="h-full rounded-full"
      style={{ background: color }}
      initial={{ width: 0 }}
      animate={{ width }}
      transition={{ delay: 0.6 + i * 0.08, duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
    />
  );
}

/* ---------- background shapes: one per slide, slow and big ---------- */

export type ShapeName = "sun" | "hex" | "rings" | "stripes" | "half" | "burst" | "orbit";

function Shape({ name, color, accent }: { name: ShapeName; color: string; accent: string }) {
  const calm = useCalm();
  const spin = calm ? {} : { animate: { rotate: 360 }, transition: { duration: 120, repeat: Infinity, ease: "linear" as const } };
  const pop = calm ? {} : { initial: { scale: 0.6, opacity: 0 }, animate: { scale: 1, opacity: 1 }, transition: { duration: 1.1, ease: [0.16, 1, 0.3, 1] as const } };
  const common = "pointer-events-none absolute";
  switch (name) {
    case "sun":
      return <motion.div {...pop} className={`${common} -right-[30cqw] -top-[25cqw] h-[95cqw] w-[95cqw] rounded-full`} style={{ background: color }} />;
    case "half":
      return <motion.div {...pop} className={`${common} -bottom-[60cqw] left-[-15cqw] h-[130cqw] w-[130cqw] rounded-full`} style={{ background: color }} />;
    case "rings":
      return (
        <motion.svg {...pop} viewBox="0 0 100 100" className={`${common} -right-[35cqw] top-[10cqw] h-[110cqw] w-[110cqw]`}>
          {[48, 38, 28, 18].map((r) => (
            <circle key={r} cx="50" cy="50" r={r} fill="none" stroke={color} strokeWidth="3.2" />
          ))}
        </motion.svg>
      );
    case "hex":
      return (
        <motion.div {...pop} className={`${common} -right-[28cqw] top-[18cqw] h-[100cqw] w-[100cqw]`}>
          <motion.svg {...spin} viewBox="0 0 100 100" className="h-full w-full">
            <polygon points="50,3 91,26.5 91,73.5 50,97 9,73.5 9,26.5" fill="none" stroke={color} strokeWidth="7" />
          </motion.svg>
        </motion.div>
      );
    case "stripes":
      return (
        <motion.svg {...pop} viewBox="0 0 100 100" preserveAspectRatio="none" className={`${common} inset-0 h-full w-full`}>
          {[0, 1, 2].map((i) => (
            <polygon key={i} points={`${-20 + i * 30},100 ${0 + i * 30},100 ${60 + i * 30},0 ${40 + i * 30},0`} fill={color} />
          ))}
        </motion.svg>
      );
    case "burst":
      return (
        <motion.div {...pop} className={`${common} -left-[30cqw] -top-[30cqw] h-[120cqw] w-[120cqw]`}>
          <motion.svg {...spin} viewBox="0 0 100 100" className="h-full w-full">
            <polygon points={burst(14, 50, 30)} fill={accent} opacity="0.9" />
          </motion.svg>
        </motion.div>
      );
    case "orbit":
      return (
        <motion.div {...pop} className={`${common} -bottom-[20cqw] -right-[20cqw] h-[90cqw] w-[90cqw]`}>
          <motion.svg {...spin} viewBox="0 0 100 100" className="h-full w-full">
            <circle cx="50" cy="50" r="40" fill="none" stroke={color} strokeWidth="2" strokeDasharray="2 4" />
            <circle cx="50" cy="10" r="6" fill={accent} />
          </motion.svg>
        </motion.div>
      );
  }
}

function burst(points: number, outer: number, inner: number): string {
  const out: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (Math.PI * i) / points;
    out.push(`${50 + r * Math.sin(a)},${50 - r * Math.cos(a)}`);
  }
  return out.join(" ");
}
