import { isCountryCode } from "./countries";

/** KYC input rules shared by the Convex functions, the form and the tests. */
export const KYC_FILES = {
  maxBytes: 10 * 1024 * 1024,
  types: ["image/jpeg", "image/png", "image/webp", "application/pdf"] as readonly string[],
} as const;

export const ID_TYPES = ["passport", "national_id", "drivers_licence"] as const;
export type IdType = (typeof ID_TYPES)[number];

export const REJECTION_REASON = { min: 10, max: 500 } as const;

export type KycDetails = {
  legalName: string;
  dateOfBirth: string;
  country: string;
  addressLine: string;
  city: string;
  postalCode?: string;
  idType: IdType;
};

/** Whole years between an ISO date (YYYY-MM-DD) and `now`, or null if the date is invalid. */
export function ageOn(dateOfBirth: string, now: Date): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateOfBirth);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dob = new Date(Date.UTC(y, mo - 1, d));
  if (dob.getUTCFullYear() !== y || dob.getUTCMonth() !== mo - 1 || dob.getUTCDate() !== d) return null;
  let age = now.getUTCFullYear() - y;
  const beforeBirthday = now.getUTCMonth() < mo - 1 || (now.getUTCMonth() === mo - 1 && now.getUTCDate() < d);
  if (beforeBirthday) age -= 1;
  return age;
}

/** Returns a map of field → error message; empty when the details are valid. */
export function validateKycDetails(d: KycDetails, now: Date): Partial<Record<keyof KycDetails, string>> {
  const errors: Partial<Record<keyof KycDetails, string>> = {};
  const name = d.legalName.trim();
  if (name.length < 2 || name.length > 100 || !/^[\p{L}\p{M}' .-]+$/u.test(name)) {
    errors.legalName = "Enter your full legal name as it appears on your ID.";
  }
  const age = ageOn(d.dateOfBirth, now);
  if (age === null || age > 120) errors.dateOfBirth = "Enter a valid date of birth.";
  else if (age < 18) errors.dateOfBirth = "You must be at least 18 to use EscrowShield.";
  if (!isCountryCode(d.country)) errors.country = "Choose your country of residence.";
  const addr = d.addressLine.trim();
  if (addr.length < 3 || addr.length > 200) errors.addressLine = "Enter your street address.";
  const city = d.city.trim();
  if (city.length < 1 || city.length > 100) errors.city = "Enter your city or town.";
  if (d.postalCode && d.postalCode.trim().length > 20) errors.postalCode = "Postal code is too long.";
  if (!ID_TYPES.includes(d.idType)) errors.idType = "Choose an ID type.";
  return errors;
}

/** Passports have no back page; every other ID needs both sides. */
export const needsIdBack = (idType: IdType) => idType !== "passport";

export function validateKycFile(meta: { contentType?: string; size: number } | null): string | null {
  if (!meta) return "A file is missing. Please upload it again.";
  if (!meta.contentType || !KYC_FILES.types.includes(meta.contentType)) return "Files must be JPG, PNG, WebP or PDF.";
  if (meta.size > KYC_FILES.maxBytes) return "Each file must be 10 MB or smaller.";
  if (meta.size === 0) return "A file is empty. Please upload it again.";
  return null;
}
