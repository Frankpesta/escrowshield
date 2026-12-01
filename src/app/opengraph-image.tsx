import { ImageResponse } from "next/og";

export const alt = "EscrowShield — escrow for digital deals paid in crypto";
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
          <svg width="56" height="56" viewBox="0 0 32 32">
            <path d="M16 2.5 4.5 6.8v8.4c0 7.3 4.9 12.6 11.5 14.3 6.6-1.7 11.5-7 11.5-14.3V6.8L16 2.5Z" fill="#10B981" />
            <path d="m11 16.2 3.4 3.4 6.8-7" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span style={{ fontSize: 40, fontWeight: 700 }}>EscrowShield</span>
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
