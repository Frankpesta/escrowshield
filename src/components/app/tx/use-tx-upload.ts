"use client";

import { useMutation } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { ATTACHMENT_TYPES, TX_LIMITS } from "../../../../convex/lib/txRules";

export type Purpose = "terms" | "delivery_proof" | "evidence" | "chat";

export function checkTxFile(f: File): string | null {
  if (!ATTACHMENT_TYPES.includes(f.type)) return `${f.name}: use images, PDF, TXT or ZIP.`;
  if (f.size > TX_LIMITS.files.maxBytes) return `${f.name} is larger than 20 MB.`;
  return null;
}

/** Upload files to a deal and register them; returns attachment ids in order. */
export function useTxUpload(txId: Id<"transactions">) {
  const getUrl = useMutation(api.attachments.generateUploadUrl);
  const register = useMutation(api.attachments.register);
  return async (files: File[], purpose: Purpose): Promise<Id<"attachments">[]> => {
    const ids: Id<"attachments">[] = [];
    for (const f of files) {
      const url = await getUrl({ txId });
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": f.type }, body: f });
      if (!res.ok) throw new Error(`Upload failed for ${f.name}`);
      const { storageId } = (await res.json()) as { storageId: Id<"_storage"> };
      ids.push(await register({ txId, storageId, fileName: f.name, purpose }));
    }
    return ids;
  };
}
