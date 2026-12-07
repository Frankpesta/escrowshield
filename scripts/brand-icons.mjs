/**
 * Generates the Es-crow favicon set from one SVG drawing (same mark as src/components/brand/logo.tsx):
 *   src/app/icon.svg       — modern browsers
 *   src/app/favicon.ico    — 16, 32 and 48 px (PNG-in-ICO) for older browsers and tools
 *   src/app/apple-icon.png — 180 px home-screen icon (full-bleed; iOS rounds the corners)
 * Run: node scripts/brand-icons.mjs
 */
import { createRequire } from "node:module";
import { readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const require = createRequire(import.meta.url);
function loadSharp() {
  try {
    return require("sharp");
  } catch {
    // pnpm keeps sharp (a Next.js dependency) out of the top level
    const dir = readdirSync(join(root, "node_modules/.pnpm")).find((d) => d.startsWith("sharp@"));
    return require(join(root, "node_modules/.pnpm", dir, "node_modules/sharp"));
  }
}
const sharp = loadSharp();

const E = `<path d="M14 10h13a2.5 2.5 0 0 1 0 5H16v10h11a2.5 2.5 0 0 1 0 5H14a3 3 0 0 1-3-3V13a3 3 0 0 1 3-3Z" fill="#fff"/>
  <rect x="19" y="17.5" width="8.5" height="5" rx="2.5" fill="#34D399"/>`;

const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">
  <rect width="40" height="40" rx="11" fill="#0B1830"/>
  <path d="M11 0h18a11 11 0 0 1 11 11v3C29 9.5 11 9.5 0 14v-3A11 11 0 0 1 11 0Z" fill="#fff" opacity="0.06"/>
  ${E}
</svg>
`;

// Apple icon: square and full-bleed, with the mark a little smaller inside.
const apple = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">
  <rect width="40" height="40" fill="#0B1830"/>
  <g transform="translate(3 3) scale(0.85)">${E}</g>
</svg>`;

const png = (svg, px) => sharp(Buffer.from(svg), { density: 72 * (px / 40) * 4 }).resize(px, px).png().toBuffer();

/** Pack PNG images into one .ico file (PNG-compressed entries, supported everywhere since Vista). */
function ico(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = 6 + 16 * images.length;
  const entries = images.map(({ size, data }) => {
    const e = Buffer.alloc(16);
    e.writeUInt8(size >= 256 ? 0 : size, 0);
    e.writeUInt8(size >= 256 ? 0 : size, 1);
    e.writeUInt8(0, 2);
    e.writeUInt8(0, 3);
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(data.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += data.length;
    return e;
  });
  return Buffer.concat([header, ...entries, ...images.map((i) => i.data)]);
}

const app = join(root, "src/app");
writeFileSync(join(app, "icon.svg"), icon);
const sizes = [16, 32, 48];
writeFileSync(join(app, "favicon.ico"), ico(await Promise.all(sizes.map(async (size) => ({ size, data: await png(icon, size) })))));
writeFileSync(join(app, "apple-icon.png"), await png(apple, 180));
console.log("Wrote icon.svg, favicon.ico (16/32/48) and apple-icon.png (180) in src/app");
