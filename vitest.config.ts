import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "unit",
          include: ["tests/unit/**/*.test.ts"],
          environment: "node",
        },
      },
      {
        test: {
          name: "convex",
          include: ["tests/convex/**/*.test.ts"],
          environment: "edge-runtime",
          setupFiles: ["tests/convex/emailStub.ts"],
          server: { deps: { inline: ["convex-test"] } },
        },
      },
    ],
  },
});
