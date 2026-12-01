import type { AuthConfig } from "convex/server";

/**
 * Convex verifies the short-lived ES256 JWTs that authCore.mintToken signs with the
 * deployment's own key (ctx.auth.signJwt). Issuer = CONVEX_CLOUD_URL.
 */
const issuer = process.env.CONVEX_CLOUD_URL!;

export default {
  providers: [
    {
      type: "customJwt",
      applicationID: "escrowshield",
      issuer,
      jwks: `${issuer}/.well-known/jwks.json`,
      algorithm: "ES256",
    },
  ],
} satisfies AuthConfig;
