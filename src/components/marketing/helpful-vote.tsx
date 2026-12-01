"use client";

import { useMutation } from "convex/react";
import { useState, useSyncExternalStore } from "react";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { Button } from "@/components/ui/button";

const key = (id: string) => `es:helpful:${id}`;
const subscribe = () => () => {};

/** "Was this helpful?" — one vote per browser (remembered in localStorage). */
export function HelpfulVote({ id }: { id: string }) {
  const vote = useMutation(api.content.voteHelpful);
  const stored = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return localStorage.getItem(key(id));
      } catch {
        return null;
      }
    },
    () => null,
  );
  const [local, setLocal] = useState<string | null>(null);
  const voted = local ?? stored;

  async function cast(helpful: boolean) {
    setLocal(helpful ? "yes" : "no");
    try {
      localStorage.setItem(key(id), helpful ? "yes" : "no");
    } catch {
      /* ignore */
    }
    await vote({ id: id as Id<"contentItems">, helpful }).catch(() => {});
  }

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl border bg-surface p-5" aria-live="polite">
      {voted ? (
        <p className="text-sm text-navy-900">Thanks for your feedback.</p>
      ) : (
        <>
          <p className="mr-auto font-medium text-navy-900">Was this helpful?</p>
          <Button variant="outline" size="sm" onClick={() => cast(true)}>
            <ThumbsUp className="size-4" /> Yes
          </Button>
          <Button variant="outline" size="sm" onClick={() => cast(false)}>
            <ThumbsDown className="size-4" /> No
          </Button>
        </>
      )}
    </div>
  );
}
