/** Cookie names and lifetimes (§16). `__Host-` requires HTTPS, so dev uses plain names. */
const secure = process.env.NODE_ENV === "production";

export const COOKIES = {
  user: secure ? "__Host-es_session" : "es_session",
  admin: secure ? "__Host-es_admin" : "es_admin",
  device: secure ? "__Host-es_did" : "es_did",
} as const;

export const COOKIE_MAX_AGE = {
  user: 30 * 24 * 60 * 60, // absolute lifetime 30 days
  admin: 8 * 60 * 60, // absolute lifetime 8 hours
  device: 2 * 365 * 24 * 60 * 60,
} as const;

export const COOKIE_SECURE = secure;

export type SessionKind = "user" | "admin";
