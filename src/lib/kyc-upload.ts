import { KYC_FILES } from "../../convex/lib/kycValidation";

const MAX_EDGE = 2400; // px; plenty to read an ID, keeps files small

/** Client-side checks before upload; returns an error message or null. */
export function checkKycFile(file: File): string | null {
  if (/heic|heif/i.test(file.type) || /\.(heic|heif)$/i.test(file.name)) {
    return "HEIC photos aren't supported. Take a screenshot of the photo, or export it as JPG.";
  }
  if (!KYC_FILES.types.includes(file.type)) return "Use a JPG, PNG, WebP or PDF file.";
  if (file.size > KYC_FILES.maxBytes) return "Each file must be 10 MB or smaller.";
  if (file.size === 0) return "This file is empty.";
  return null;
}

/**
 * Re-encode images through a canvas. This drops EXIF and other metadata (GPS location,
 * device details) and applies the photo's orientation. PDFs are uploaded unchanged.
 */
export async function sanitizeKycFile(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/")) return file;
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d");
  if (!g) throw new Error("Canvas unavailable");
  g.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
  if (!blob) throw new Error("Could not process image");
  return blob;
}

/** Upload one file to a Convex upload URL; returns its storage id. */
export async function uploadToConvex(uploadUrl: string, blob: Blob): Promise<string> {
  const res = await fetch(uploadUrl, { method: "POST", headers: { "Content-Type": blob.type }, body: blob });
  if (!res.ok) throw new Error(`Upload failed (${res.status})`);
  const { storageId } = (await res.json()) as { storageId: string };
  return storageId;
}
