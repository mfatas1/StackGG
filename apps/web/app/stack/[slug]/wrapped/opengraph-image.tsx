import { ImageResponse } from "next/og";
import { getCrewBySlug } from "@/lib/crews";
import { loadWrapped, SEASON_YEAR } from "@/lib/wrapped/load";
import { profileIcon } from "@/lib/format";

// Link preview for a stack's Wrapped (Discord, iMessage, WhatsApp…): the cover slide, landscape.
export const alt = "StackGG Wrapped";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const BG = "#0E3B3D";
const SOFT = "#1C5457";
const FG = "#F4ECDD";
const GOLD = "#F2C14E";
const CORAL = "#FF6A4D";

type Weight = 600 | 800;
async function loadFont(weight: Weight) {
  try {
    const css = await (
      await fetch(`https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@${weight}`, {
        headers: { "User-Agent": "Mozilla/5.0 (Windows NT 6.1)" },
      })
    ).text();
    const src = css.match(/src:\s*url\((.+?)\)\s*format\(['"]?(?:opentype|truetype)['"]?\)/);
    if (!src) return [];
    return [{ name: "Hanken Grotesk", data: await (await fetch(src[1]!)).arrayBuffer(), weight, style: "normal" as const }];
  } catch {
    return [];
  }
}

export default async function WrappedOg({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const crew = await getCrewBySlug(slug);
  const data = crew ? await loadWrapped(crew.id) : null;
  const fonts = [...(await loadFont(600)), ...(await loadFont(800))];
  const hours = data ? Math.round(data.cover.hoursTogether) : 0;
  const games = data?.cover.gamesTogether ?? 0;
  const faces = (data?.members ?? []).map((m) => profileIcon(m.profileIcon)).filter((u): u is string => !!u).slice(0, 8);

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", overflow: "hidden", background: BG, color: FG, fontFamily: "Hanken Grotesk", padding: "64px 72px" }}>
        <div style={{ position: "absolute", right: -160, top: -120, width: 620, height: 620, borderRadius: 9999, background: SOFT, display: "flex" }} />
        <div style={{ position: "absolute", right: -230, bottom: -250, width: 400, height: 400, borderRadius: 9999, background: CORAL, display: "flex" }} />
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: "100%", position: "relative" }}>
          <div style={{ display: "flex", fontSize: 28, fontWeight: 800, letterSpacing: 6, color: GOLD }}>STACKGG WRAPPED</div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontSize: 190, fontWeight: 800, lineHeight: 0.9, letterSpacing: -8 }}>{SEASON_YEAR}</div>
            <div style={{ display: "flex", fontSize: 72, fontWeight: 800, letterSpacing: -2, marginTop: 12 }}>{crew?.name ?? "Your stack"}</div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 28 }}>
            {faces.length > 0 && (
              <div style={{ display: "flex" }}>
                {faces.map((src, i) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={i} src={src} width={64} height={64} style={{ borderRadius: 9999, border: `4px solid ${BG}`, marginLeft: i ? -16 : 0 }} />
                ))}
              </div>
            )}
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", fontSize: 32, fontWeight: 800 }}>Who&apos;s the inter? Who&apos;s the cursed duo?</div>
              <div style={{ display: "flex", fontSize: 24, fontWeight: 600, opacity: 0.8, marginTop: 4 }}>
                {games > 0 ? `${hours.toLocaleString("en")} hours together · ${games.toLocaleString("en")} games` : "The season, roasted."}
              </div>
            </div>
          </div>
        </div>
      </div>
    ),
    { ...size, fonts },
  );
}
