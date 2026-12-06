import { Crown } from "lucide-react";
import { champSplash, champName } from "@/lib/format";

/**
 * Splash-art backdrop for the stack header: the champion the stack's #1 player mains,
 * art on the right, fading into the panel on the left so the name stays readable.
 * Purely decorative — renders nothing extra when there's no champion yet.
 */
export function StackBanner({ championName, holder }: { championName: string | null; holder: string | null }) {
  if (!championName) return null;
  return (
    <>
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={champSplash(championName)}
          alt=""
          className="absolute inset-y-0 right-0 h-full w-full object-cover object-[center_22%] sm:w-[75%]"
        />
        {/* Fade the art into the panel: solid on the left (text side), clear on the right. */}
        <div className="absolute inset-0 bg-gradient-to-r from-surface from-25% via-surface/80 via-55% to-surface/0 sm:from-30%" />
        {/* Soft floor so the bottom edge doesn't cut hard. */}
        <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-surface/70 to-transparent" />
      </div>
      {holder && (
        <p className="absolute right-3 top-3 hidden items-center gap-1 rounded-full bg-surface/80 px-2 py-0.5 text-2xs text-ink-dim backdrop-blur sm:inline-flex">
          <Crown className="h-3 w-3 text-gold" aria-hidden />
          {holder}&apos;s {champName(championName)}
        </p>
      )}
    </>
  );
}
