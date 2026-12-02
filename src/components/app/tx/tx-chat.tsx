"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation } from "convex/react";
import { Loader2, Paperclip, Send } from "lucide-react";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { TX_LIMITS } from "../../../../convex/lib/txRules";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { errorMessage } from "@/lib/convex-error";
import { fmtDateTime } from "@/lib/tx-format";
import { cn } from "@/lib/utils";
import { FilePicker } from "./tx-panels";
import { useTxUpload } from "./use-tx-upload";

export function TxChat({ txId, otherName }: { txId: Id<"transactions">; otherName: string }) {
  const msgs = useAuthedQuery(api.messages.list, { txId });
  const send = useMutation(api.messages.send);
  const markRead = useMutation(api.messages.markRead);
  const upload = useTxUpload(txId);
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const count = msgs?.length ?? 0;
  const unread = msgs?.some((m) => m.from === "them") ?? false;

  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
    if (unread) markRead({ txId }).catch(() => {});
  }, [count, unread, markRead, txId]);

  async function onSend(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim() && files.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const attachmentIds = files.length ? await upload(files, "chat") : [];
      await send({ txId, body, attachmentIds });
      setBody("");
      setFiles([]);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col rounded-2xl border bg-white">
      <header className="border-b px-5 py-3">
        <h2 className="font-semibold text-navy-900">Messages</h2>
        <p className="text-xs text-muted-foreground">Visible to you, @{otherName} and the EscrowShield team. Keep all deal talk here.</p>
      </header>
      <div className="max-h-[420px] min-h-40 space-y-3 overflow-y-auto px-5 py-4" aria-live="polite">
        {msgs === undefined ? (
          <Loader2 className="mx-auto size-5 animate-spin text-muted-foreground" />
        ) : msgs.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">No messages yet.</p>
        ) : (
          msgs.map((m) => (
            <div key={m.id} className={cn("flex", m.from === "me" ? "justify-end" : "justify-start")}>
              <div
                className={cn(
                  "max-w-[80%] rounded-2xl px-4 py-2 text-sm",
                  m.from === "me" ? "bg-navy-900 text-white" : m.from === "admin" ? "border border-emerald-300 bg-emerald-50 text-emerald-950" : "bg-surface text-slate-800",
                )}
              >
                {m.from === "admin" && <p className="mb-1 text-xs font-semibold text-emerald-800">EscrowShield team</p>}
                {m.body && <p className="whitespace-pre-wrap break-words">{m.body}</p>}
                {m.files.map((f) => (
                  <a key={f.id} href={f.url ?? "#"} target="_blank" rel="noreferrer" className="mt-1 flex items-center gap-1 text-xs underline">
                    <Paperclip className="size-3" /> {f.fileName}
                  </a>
                ))}
                <p className={cn("mt-1 text-[11px]", m.from === "me" ? "text-white/60" : "text-muted-foreground")}>
                  {fmtDateTime(m.at)}
                  {m.from === "me" && m.readByOther && " · Read"}
                </p>
              </div>
            </div>
          ))
        )}
        <div ref={end} />
      </div>
      <form onSubmit={onSend} className="space-y-2 border-t p-4">
        <Textarea
          rows={2}
          maxLength={TX_LIMITS.chat.max}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Write a message"
          aria-label="Message"
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) onSend(e);
          }}
        />
        <div className="flex items-start justify-between gap-2">
          <FilePicker id="chat-files" files={files} setFiles={setFiles} onError={setError} />
          <Button type="submit" size="sm" disabled={busy || (!body.trim() && files.length === 0)}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Send
          </Button>
        </div>
        {error && <p className="text-xs text-destructive">{error}</p>}
      </form>
    </section>
  );
}
