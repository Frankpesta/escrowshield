const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const TIME = { MINUTE, HOUR, DAY };

/** Session rules (§16). */
export const SESSION = {
  user: { idle: 7 * DAY, absolute: 30 * DAY },
  admin: { idle: 30 * MINUTE, absolute: 8 * HOUR },
  touchEvery: 5 * MINUTE,
  jwtSeconds: 5 * 60,
} as const;

export const JWT_AUDIENCE = "escrowshield";

/** Brute-force and abuse limits (§16). */
export const LIMITS = {
  loginAccount: { max: 5, window: 15 * MINUTE, baseLock: 15 * MINUTE, maxLock: DAY },
  loginIpCaptcha: { max: 20, window: 15 * MINUTE },
  loginIpBlock: { max: 100, window: HOUR, block: HOUR },
  captchaAfterFailures: 2,
  emailCode: { attempts: 5, ttl: 15 * MINUTE, sends: 3, sendWindow: 15 * MINUTE },
  resetPerEmail: { max: 3, window: HOUR },
  resetPerIp: { max: 10, window: HOUR },
  resetTtl: 30 * MINUTE,
  signupPerIp: { max: 5, window: HOUR },
  adminInviteTtl: 48 * HOUR,
} as const;

export const PASSWORD = { min: 10, max: 128 } as const;
export const USERNAME_RE = /^[a-z0-9_]{3,20}$/;
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
