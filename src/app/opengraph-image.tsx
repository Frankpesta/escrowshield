import { ImageResponse } from "next/og";

export const alt = "Es-crow — escrow for digital deals paid in crypto";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Default Open Graph image for every page that doesn't define its own. */
export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 72,
          background: "radial-gradient(900px 500px at 85% -10%, rgba(16,185,129,0.28), transparent 60%), #0B1830",
          color: "white",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <svg width="64" height="64" viewBox="0 0 40 40">
            <rect width="40" height="40" rx="11" fill="#17305C" />
            <rect x="0.5" y="0.5" width="39" height="39" rx="10.5" fill="none" stroke="#fff" strokeOpacity="0.16" />
            <path d="M14 10h13a2.5 2.5 0 0 1 0 5H16v10h11a2.5 2.5 0 0 1 0 5H14a3 3 0 0 1-3-3V13a3 3 0 0 1 3-3Z" fill="#fff" />
            <rect x="19" y="17.5" width="8.5" height="5" rx="2.5" fill="#34D399" />
          </svg>
          <div style={{ display: "flex", alignItems: "center", fontSize: 44, fontWeight: 700, letterSpacing: -1.5 }}>
            <span>Es</span>
            <span style={{ width: 20, height: 8, borderRadius: 8, background: "#34D399", margin: "6px 4px 0" }} />
            <span>crow</span>
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <span style={{ fontSize: 68, fontWeight: 700, lineHeight: 1.1, maxWidth: 950 }}>
            Buy or sell anything digital. Pay in crypto. Never get scammed.
          </span>
          <span style={{ marginTop: 28, fontSize: 30, color: "#A7F3D0" }}>Every payout reviewed and approved by a real person</span>
        </div>
      </div>
    ),
    size,
  );
}
