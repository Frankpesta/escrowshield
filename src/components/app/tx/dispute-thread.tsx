"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { AlertTriangle, Clock, FileText, Gavel, Loader2, Scale, Send } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { FormError } from "@/components/auth/form-bits";
import { errorMessage } from "@/lib/convex-error";
import { fmtDateTime } from "@/lib/tx-format";
import { cn } from "@/lib/utils";
import { Countdown } from "./bits";
import { Panel, FilePicker } from "./tx-panels";
import { useTxUpload } from "./use-tx-upload";

const REASONS: Record<string, string> = {
  not_received: "Item not received",
  not_as_described: "Not as described",
  access_revoked: "Access taken back",
  other: "Other",
};
const OUTCOME: Record<string, string> = { release: "Released to the seller", refund: "Refunded to the buyer", split: "Split between both" };

/** The dispute on a deal: claim, both sides' evidence, admin requests and the decision. */
export function DisputeThread({ txId }: { txId: Id<"transactions"> }) {
  const d = useAuthedQuery(api.disputes.forTx, { txId });
  if (d === undefined) return <Skeleton className="h-64 w-full rounded-2xl" />;
  if (d === null) return null;

  const tone = d.status === "your_turn" ? "warning" : d.status === "resolved" || d.status === "deciding" ? "success" : "danger";
  return (
    <Panel tone={tone} icon={d.status === "deciding" || d.status === "resolved" ? Gavel : Scale} title={`Dispute: ${d.statusLabel}`}>
      <div className="space-y-4">
        {d.status === "your_turn" && d.responseDeadline && (
          <p className="flex items-center gap-2 rounded-lg bg-white p-3 font-medium text-amber-900">
            <Clock className="size-4 shrink-0" /> Our team asked you for information. Respond within <Countdown to={d.responseDeadline} className="font-semibold" />, or we may decide on the evidence so far.
          </p>
        )}
        {(d.status === "deciding" || d.status === "resolved") && d.outcome && (
          <div className="rounded-lg bg-white p-3">
            <p className="font-semibold text-navy-900">Decision: {OUTCOME[d.outcome]}</p>
            {d.publicReason && <p className="mt-1 text-slate-700">{d.publicReason}</p>}
            <p className="mt-1 text-xs text-muted-foreground">{d.status === "deciding" ? "Our team is sending the funds. You'll get the transaction hash by email." : "The funds have been sent and the dispute is closed."}</p>
          </div>
        )}

        <ol className="space-y-3">
          <Item who={d.openedByMe ? "you" : "them"} at={d.openedAt} title={`Opened the dispute · ${REASONS[d.reason] ?? d.reason}`} text={d.description} />
          {d.evidence.map((e) => (
            <Item key={e.id} who={e.who as "you" | "them" | "admin"} at={e.at} text={e.text} files={e.files} />
          ))}
        </ol>

        {d.canAddEvidence ? <EvidenceForm txId={txId} answering={d.status === "your_turn"} /> : null}
      </div>
    </Panel>
  );
}

function Item({ who, at, title, text, files = [] }: { who: "you" | "them" | "admin"; at: number; title?: string; text: string; files?: { id: string; fileName: string; url: string | null }[] }) {
  const name = who === "you" ? "You" : who === "admin" ? "EscrowShield team" : "The other party";
  return (
    <li className={cn("rounded-lg border bg-white p-3", who === "admin" && "border-emerald-300 bg-emerald-50")}>
      <p className="flex flex-wrap items-baseline justify-between gap-2 text-xs text-muted-foreground">
        <span className={cn("font-semibold", who === "admin" ? "text-emerald-800" : "text-navy-900")}>{name}</span>
        <span>{fmtDateTime(at)}</span>
      </p>
      {title && <p className="mt-1 font-medium text-navy-900">{title}</p>}
      <p className="mt-1 whitespace-pre-wrap text-slate-800">{text}</p>
      {files.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {files.map((f) => (
            <a key={f.id} href={f.url ?? "#"} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-md border bg-white px-2 py-1 text-xs text-emerald-700 hover:underline">
              <FileText className="size-3.5" /> {f.fileName}
            </a>
          ))}
        </div>
      )}
    </li>
  );
}

function EvidenceForm({ txId, answering }: { txId: Id<"transactions">; answering: boolean }) {
  const add = useMutation(api.disputes.addEvidence);
  const upload = useTxUpload(txId);
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (text.trim().length < 5) return setError("Explain your evidence in a few words.");
    setBusy(true);
    try {
      const attachmentIds = files.length ? await upload(files, "evidence") : [];
      await add({ txId, text, attachmentIds });
      setText("");
      setFiles([]);
      toast.success(answering ? "Response sent" : "Evidence added");
    } catch (err) {
      setError(errorMessage(err, "We couldn't add that. Check your connection and try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3 border-t border-current/10 pt-4">
      <Label htmlFor="evidence" className="text-navy-900">
        {answering ? "Your response" : "Add evidence"}
      </Label>
      <Textarea id="evidence" rows={3} value={text} onChange={(e) => setText(e.target.value)} className="bg-white" placeholder="What happened, with dates, links or transaction hashes." />
      <FilePicker id="evidence-files" files={files} setFiles={setFiles} onError={setError} />
      <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
        <AlertTriangle className="mt-0.5 size-3.5 shrink-0" /> Both parties and our team see everything you add here.
      </p>
      <FormError message={error} />
      <Button type="submit" disabled={busy}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} {answering ? "Send response" : "Add evidence"}
      </Button>
    </form>
  );
}
