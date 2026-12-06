"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Sparkles, X } from "lucide-react";

/**
 * One-time popup telling people the stack's Wrapped exists. Shown on a visitor's first
 * visit to this stack this season (remembered per browser in localStorage), a moment
 * after the page settles; closing it or opening Wrapped both count as seen.
 */
export function WrappedHint({ slug, stack, year }: { slug: string; stack: string; year: number }) {
  const key = `stackgg:wrapped-hint:${slug}:${year}`;
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    try {
      if (localStorage.getItem(key) === "1") return;
    } catch {
      return; // storage blocked: never nag
    }
    const t = setTimeout(() => {
      try {
        localStorage.setItem(key, "1"); // seen once it actually shows
      } catch {
        /* ignore */
      }
      setOpen(true);
      requestAnimationFrame(() => setShown(true));
    }, 1200);
    return () => clearTimeout(t);
  }, [key]);

  if (!open) return null;
  const close = () => {
    setShown(false);
    setTimeout(() => setOpen(false), 200);
  };

  return (
    <div
      role="dialog"
      aria-label={`${year} Wrapped is here`}
      className={`fixed inset-x-4 bottom-4 z-50 transition-all duration-300 ease-out motion-reduce:transition-none sm:inset-x-auto sm:right-6 sm:bottom-6 sm:w-[23rem] ${
        shown ? "translate-y-0 opacity-100" : "translate-y-3 opacity-0"
      }`}
    >
      <div className="notch relative overflow-hidden border border-gold/50 bg-surface p-4 pr-10 shadow-[0_12px_40px_-12px_rgb(0_0_0/0.35)]">
        <div aria-hidden className="pointer-events-none absolute -right-10 -top-12 h-32 w-32 rounded-full bg-gold/15" />
        <button
          type="button"
          onClick={close}
          aria-label="Close"
          className="absolute right-2.5 top-2.5 grid h-7 w-7 place-items-center rounded-full text-ink-faint transition-colors hover:bg-surface-3 hover:text-ink"
        >
          <X className="h-4 w-4" />
        </button>
        <div className="relative flex gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gold text-[#1b1530]">
            <Sparkles className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="font-display text-base font-bold leading-tight">Your {year} Wrapped is here</p>
            <p className="mt-1 text-sm leading-snug text-ink-dim">
              {stack}&apos;s season in 15 slides: who carried, who inted, and the duo that should never queue again.
            </p>
            <div className="mt-3 flex items-center gap-3">
              <Link
                href={`/stack/${slug}/wrapped`}
                onClick={close}
                className="notch notch-sm inline-flex h-8 items-center gap-1.5 border border-gold/60 bg-gold px-3 text-xs font-bold text-[#1b1530] transition-[filter] hover:brightness-110"
              >
                Watch it
              </Link>
              <button type="button" onClick={close} className="text-xs font-medium text-ink-faint transition-colors hover:text-ink">
                Later
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
