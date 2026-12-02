import { execSync } from "node:child_process";

/** Run an internal Convex function on the dev deployment (dev-only helpers in convex/devTools.ts). */
export function convexRun(fn: string, args: Record<string, unknown> = {}) {
  const json = JSON.stringify(args).replace(/"/g, '\\"');
  return execSync(`npx convex run ${fn} "${json}"`, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 90_000 });
}
