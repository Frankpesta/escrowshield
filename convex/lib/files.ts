import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { fail } from "./auth";
import { TIME } from "./constants";

/** An upload must be claimed (attached, used as avatar or KYC document) within this time. */
export const UPLOAD_CLAIM_WINDOW = 24 * TIME.HOUR;

/**
 * Every uploaded file is claimed exactly once, soon after upload (M8 hardening). Without this,
 * a user could reuse the storage ID of their own KYC document as an avatar or deal attachment,
 * making a private file public, or delete it by replacing the avatar.
 * Returns the file's metadata.
 */
export async function claimUpload(ctx: QueryCtx, user: Doc<"users">, storageId: Id<"_storage">) {
  const meta = await ctx.db.system.get(storageId);
  if (!meta) fail("INVALID_FILE", "Upload failed. Please try again.");
  if (Date.now() - meta._creationTime > UPLOAD_CLAIM_WINDOW) fail("INVALID_FILE", "That upload has expired. Please upload the file again.");
  const inUse =
    user.avatarStorageId === storageId ||
    !!(await ctx.db.query("attachments").withIndex("by_storageId", (q) => q.eq("storageId", storageId)).first()) ||
    (await ctx.db.query("kycSubmissions").withIndex("by_user", (q) => q.eq("userId", user._id)).collect()).some(
      (k) => k.idFrontId === storageId || k.idBackId === storageId || k.proofOfAddressId === storageId,
    );
  if (inUse) fail("INVALID_FILE", "That file is already in use. Please upload it again.");
  return meta;
}
