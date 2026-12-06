"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Pause, Play, Share2, X, Link2, Check, ChevronLeft, ChevronRight } from "lucide-react";
import type { WrappedData } from "@crewstats/stats";
import { champSplash } from "@/lib/format";
import { track } from "@/lib/track";
import { buildSlides, type SlideCtx } from "./slides";
import { ExportingCtx, YearCtx } from "./kit";

const DEFAULT_MS = 8000;
/** Exported images are 1080×1920; the hidden export copy is laid out at this width. */
const EXPORT_W = 405;

type ShareState = null | "busy" | "saved" | "error";

/**
 * The Wrapped story: full-screen, tap-through, one slide at a time, story-style controls
 * (tap right/left, hold to pause, arrows/space/esc). Any slide can be saved as a
 * 1080×1920 image or sent through the phone's share sheet.
 */
export function WrappedStory({
  data,
  stack,
  slug,
  year,
  meIndex = 0,
}: {
  data: WrappedData;
  stack: string;
  slug: string;
  year: number;
  /** Index of the signed-in viewer's card, so "Who are you?" starts on them. */
  meIndex?: number;
}) {
  const router = useRouter();
  const reduce = useReducedMotion();
  const slides = useMemo(() => buildSlides(data, stack, slug, year), [data, stack, slug, year]);
  const [i, setI] = useState(0);
  const [card, setCard] = useState(meIndex);
  const [held, setHeld] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const [shareState, setShareState] = useState<ShareState>(null);
  const [copied, setCopied] = useState(false);
  const [canShareFiles, setCanShareFiles] = useState(false);
  /** Which slide is being exported (frozen while the image renders). */
  const [exporting, setExporting] = useState<number | null>(null);
  const exportRef = useRef<HTMLDivElement>(null);

  const slide = slides[i]!;
  const last = i === slides.length - 1;
  const paused = held || userPaused || exporting != null || !!slide.interactive;
  const pageUrl = useCallback(() => `${window.location.origin}/stack/${slug}/wrapped`, [slug]);

  const next = useCallback(() => setI((n) => Math.min(n + 1, slides.length - 1)), [slides.length]);
  const prev = useCallback(() => setI((n) => Math.max(n - 1, 0)), []);
  const close = useCallback(() => router.replace(`/stack/${slug}`), [router, slug]);
  const goTo = useCallback((id: string) => setI(Math.max(0, slides.findIndex((s) => s.id === id))), [slides]);

  // Count which slides people reach (once per slide per visit), to see how far they get.
  const reached = useRef(new Set<string>());
  useEffect(() => {
    const id = slides[i]?.id;
    if (id && !reached.current.has(id)) {
      reached.current.add(id);
      track("wrapped_slide", slug, id);
    }
  }, [i, slides, slug]);

  useEffect(() => {
    // Phones get the share sheet; desktops get a download. Decided after mount (no window on the server).
    try {
      setCanShareFiles(!!navigator.canShare?.({ files: [new File([""], "x.png", { type: "image/png" })] }));
    } catch {
      setCanShareFiles(false);
    }
  }, []);

  // Lock page scroll under the overlay.
  useEffect(() => {
    const o = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = o;
    };
  }, []);

  // Warm the splash arts so slides don't pop in.
  useEffect(() => {
    const names = new Set<string>();
    if (data.gameOfYear) names.add(data.gameOfYear.championName);
    if (data.intOfYear) names.add(data.intOfYear.championName);
    for (const c of data.cards) if (c.main) names.add(c.main.championName);
    for (const n of names) {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.src = champSplash(n);
    }
  }, [data]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (exporting != null) return;
      const onControl = (e.target as HTMLElement | null)?.closest?.("button,a,input");
      if (e.key === "ArrowRight" || (e.key === " " && !onControl)) {
        e.preventDefault();
        next();
      } else if (e.key === "ArrowLeft") prev();
      else if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [next, prev, close, exporting]);

  // Tap left third = back, elsewhere = forward; press and hold = pause.
  const down = useRef<{ t: number } | null>(null);
  const release = () => {
    down.current = null;
    setHeld(false);
  };
  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button,a,[data-no-tap]")) return;
    down.current = { t: Date.now() };
    setHeld(true);
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const d = down.current;
    release();
    if (!d || Date.now() - d.t > 300 || exporting != null) return;
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
    if (e.clientX - box.left < box.width * 0.3) prev();
    else next();
  };

  const share = useCallback(async () => {
    if (shareState === "busy") return;
    const at = i;
    const id = slides[at]!.id;
    track("wrapped_share", slug, id);
    setShareState("busy");
    setExporting(at);
    let blob: Blob | null = null;
    try {
      // Let the calm (animation-free) export copy render, and fonts settle.
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      await document.fonts.ready;
      const node = exportRef.current;
      if (!node) throw new Error("nothing to export");
      const { toBlob } = await import("html-to-image");
      const opts = {
        pixelRatio: 1080 / EXPORT_W,
        filter: (n: HTMLElement) => !(n instanceof HTMLElement && n.dataset?.exportHide !== undefined),
      };
      // Safari often drops images on the first pass; a warm-up render fixes it.
      await toBlob(node, opts).catch(() => null);
      blob = await toBlob(node, opts);
      if (!blob) throw new Error("export failed");
    } catch {
      setExporting(null);
      setShareState("error");
      setTimeout(() => setShareState(null), 2000);
      return;
    }
    setExporting(null);
    const file = new File([blob], `stackgg-wrapped-${slug}-${id}.png`, { type: "image/png" });
    const download = () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob!);
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    };
    let outcome: ShareState = "saved";
    if (canShareFiles) {
      try {
        await navigator.share({ files: [file], title: `${stack} · ${year} Wrapped`, text: pageUrl() });
      } catch (err) {
        // Cancelled share sheet: nothing happened, say nothing. Anything else (e.g. iOS
        // refusing because the tap "expired" while the image rendered): download instead.
        if ((err as DOMException)?.name === "AbortError") outcome = null;
        else download();
      }
    } else {
      download();
    }
    setShareState(outcome);
    if (outcome) setTimeout(() => setShareState(null), 1800);
  }, [shareState, i, slides, slug, canShareFiles, stack, year, pageUrl]);

  const copyLink = useCallback(async () => {
    track("wrapped_copy_link", slug, slides[i]?.id);
    try {
      await navigator.clipboard.writeText(pageUrl());
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard blocked: nothing to do */
    }
  }, [pageUrl, slug, slides, i]);

  const shareLabel =
    shareState === "busy" ? "Saving…" : shareState === "saved" ? "Saved" : shareState === "error" ? "Try again" : canShareFiles ? "Share" : "Save image";
  const ctx: SlideCtx = useMemo(
    () => ({ card, setCard, share, shareLabel, goTo, copyLink, copied }),
    [card, share, shareLabel, goTo, copyLink, copied],
  );

  const exportSlide = exporting != null ? slides[exporting] : null;

  return (
    <YearCtx.Provider value={year}>
      <div className="fixed inset-0 z-[60] flex flex-col items-center justify-center bg-[#0b0b0e] text-white sm:gap-3">
        <div className="relative flex items-center gap-4">
          <SideButton label="Previous slide" onClick={prev} disabled={i === 0}>
            <ChevronLeft className="h-6 w-6" />
          </SideButton>

          {/* The story frame: the whole screen on phones, a 9:16 card on larger screens. */}
          <div
            className="relative h-[100dvh] w-[100vw] overflow-hidden sm:h-[min(86dvh,900px)] sm:w-auto sm:rounded-[22px] sm:shadow-[0_30px_80px_-20px_rgba(0,0,0,.8)]"
            style={{ aspectRatio: "9 / 16" }}
          >
            <div
              className="absolute inset-0 touch-manipulation select-none"
              onPointerDown={onPointerDown}
              onPointerUp={onPointerUp}
              onPointerCancel={release}
              onPointerLeave={release}
              onContextMenu={(e) => e.preventDefault()}
            >
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.div
                  key={slide.id}
                  className="absolute inset-0"
                  initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 1.04 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.98 }}
                  transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                >
                  {slide.render(ctx)}
                </motion.div>
              </AnimatePresence>
            </div>

            {/* Chrome: progress + controls, above the slide. */}
            <div className="pointer-events-none absolute inset-x-0 top-0 z-20 bg-gradient-to-b from-black/45 to-transparent px-3 pb-7 pt-[max(env(safe-area-inset-top),0.75rem)]">
              <div className="flex gap-1" aria-hidden>
                {slides.map((s, j) => (
                  <div key={s.id} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/30">
                    {j < i && <div className="h-full w-full bg-white" />}
                    {j === i && <Progress key={`${s.id}-${i}`} ms={s.ms ?? DEFAULT_MS} paused={paused} full={!!s.interactive} onDone={last ? undefined : next} />}
                  </div>
                ))}
              </div>
              <div className="pointer-events-auto mt-2.5 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold tracking-wide text-white/90 [text-shadow:0_1px_6px_rgba(0,0,0,.5)]">
                  {i + 1} / {slides.length}
                </span>
                <div className="flex items-center gap-1.5">
                  {!slide.interactive && (
                    <ChromeButton label={userPaused ? "Play" : "Pause"} onClick={() => setUserPaused((p) => !p)}>
                      {userPaused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                    </ChromeButton>
                  )}
                  <button
                    type="button"
                    onClick={share}
                    className="flex h-8 items-center gap-1.5 rounded-full bg-white px-3 text-xs font-bold text-black shadow transition-transform active:scale-95"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    {shareLabel}
                  </button>
                  <Link
                    href={`/stack/${slug}`}
                    replace
                    aria-label="Close Wrapped"
                    className="grid h-8 w-8 place-items-center rounded-full bg-black/40 text-white backdrop-blur transition-colors hover:bg-black/60"
                  >
                    <X className="h-4 w-4" />
                  </Link>
                </div>
              </div>
            </div>

            <span className="sr-only" aria-live="polite">
              Slide {i + 1} of {slides.length}: {slide.label}
            </span>
          </div>

          <SideButton label="Next slide" onClick={next} disabled={last}>
            <ChevronRight className="h-6 w-6" />
          </SideButton>
        </div>

        {/* Desktop-only: under the frame, never on top of it. */}
        <div className="hidden items-center gap-2 sm:flex">
          <button type="button" onClick={copyLink} className="flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-2 text-xs font-semibold text-white/85 transition-colors hover:bg-white/20">
            {copied ? <Check className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}
            {copied ? "Link copied" : "Copy link"}
          </button>
          <span className="text-xs text-white/40">← → to move · space to skip · esc to close</span>
        </div>

        {/* Hidden, animation-free copy at a fixed 9:16 size: this is what gets saved. */}
        {exportSlide && (
          <div aria-hidden className="pointer-events-none fixed left-[-10000px] top-0">
            <ExportingCtx.Provider value={true}>
              <div ref={exportRef} style={{ width: EXPORT_W, height: (EXPORT_W * 16) / 9 }}>
                {exportSlide.render(ctx)}
              </div>
            </ExportingCtx.Provider>
          </div>
        )}
      </div>
    </YearCtx.Provider>
  );
}

/** The active segment's fill; calls onDone once when it reaches the end. */
function Progress({ ms, paused, full, onDone }: { ms: number; paused: boolean; full: boolean; onDone?: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const elapsed = useRef(0);
  const fired = useRef(false);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (full) {
      if (ref.current) ref.current.style.width = "100%";
      return;
    }
    if (paused) return;
    let raf = 0;
    let lastT = performance.now();
    const tick = (t: number) => {
      elapsed.current += t - lastT;
      lastT = t;
      const p = Math.min(1, elapsed.current / ms);
      if (ref.current) ref.current.style.width = `${p * 100}%`;
      if (p >= 1) {
        if (!fired.current) {
          fired.current = true;
          done.current?.();
        }
      } else raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [paused, full, ms]);
  return <div ref={ref} className="h-full bg-white" style={{ width: 0 }} />;
}

function ChromeButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="grid h-8 w-8 place-items-center rounded-full bg-black/40 text-white backdrop-blur transition-colors hover:bg-black/60"
    >
      {children}
    </button>
  );
}

function SideButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className="hidden h-12 w-12 place-items-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20 disabled:opacity-25 sm:grid"
    >
      {children}
    </button>
  );
}
