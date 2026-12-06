"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Copy, Check, RefreshCw } from "lucide-react";

export function CopyInvite({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setDone(true);
      setTimeout(() => setDone(false), 1600);
    } catch {
      /* ignore */
    }
  }
  return (
    <button
      onClick={copy}
      className="notch notch-sm inline-flex h-9 shrink-0 items-center gap-2 whitespace-nowrap border border-line bg-surface/85 px-3 text-sm font-medium text-ink-dim backdrop-blur transition-colors hover:border-gold/50 hover:text-ink"
    >
      {done ? <Check className="h-4 w-4 text-win" /> : <Copy className="h-4 w-4" />}
      {done ? "Copied" : (
        <>
          <span className="sm:hidden">Invite</span>
          <span className="hidden sm:inline">Copy invite link</span>
        </>
      )}
    </button>
  );
}

export function RefreshButton({ slug }: { slug: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: "ok" | "err" } | null>(null);
  async function refresh() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/crews/${slug}/refresh`, { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as { newGames?: number; failedMembers?: number; seasonQueued?: number; error?: string };
      if (!res.ok) {
        setMsg({ text: data.error ?? "Refresh failed.", tone: "err" });
      } else {
        const games = data.newGames ? `+${data.newGames} new game${data.newGames === 1 ? "" : "s"}` : "Up to date";
        const failed = data.failedMembers ? ` · ${data.failedMembers} player${data.failedMembers === 1 ? "" : "s"} couldn't update` : "";
        const season = data.seasonQueued
          ? ` · pulling ${data.seasonQueued === 1 ? "1 player's" : `${data.seasonQueued} players'`} older games in the background`
          : "";
        setMsg({ text: `${games} · ranks updated${season}${failed}`, tone: data.failedMembers ? "err" : "ok" });
        router.refresh();
      }
    } catch {
      setMsg({ text: "Refresh failed — check your connection.", tone: "err" });
    } finally {
      setBusy(false);
      setTimeout(() => setMsg(null), 6000);
    }
  }
  return (
    <span className="relative">
      <button
        onClick={refresh}
        disabled={busy}
        className="notch notch-sm grid h-9 w-9 place-items-center border border-line bg-surface/85 text-ink-dim backdrop-blur transition-colors hover:border-gold/50 hover:text-ink disabled:opacity-60"
        aria-label="Refresh stack data"
        title="Update everyone's games and ranks"
      >
        <RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} />
      </button>
      <span role="status" aria-live="polite" className="absolute right-full top-1/2 z-10 mr-2 -translate-y-1/2 whitespace-nowrap">
        {busy ? (
          <span className="rounded-full bg-surface px-2.5 py-1 text-2xs text-ink-dim shadow-sm ring-1 ring-line">Updating everyone…</span>
        ) : msg ? (
          <span className={`rounded-full bg-surface px-2.5 py-1 text-2xs shadow-sm ring-1 ring-line ${msg.tone === "err" ? "text-loss" : "text-ink-dim"}`}>
            {msg.text}
          </span>
        ) : null}
      </span>
    </span>
  );
}
