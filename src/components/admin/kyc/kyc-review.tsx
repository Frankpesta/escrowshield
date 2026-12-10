"use client";

import Link from "next/link";
import { formatDateLong } from "@/components/ui/date-picker";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useMutation } from "convex/react";
import { ArrowLeft, Check, ExternalLink, Loader2, RotateCw, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { REJECTION_REASON } from "../../../../convex/lib/kycValidation";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { countryName } from "@/lib/countries";
import { errorMessage } from "@/lib/convex-error";
import { cn } from "@/lib/utils";
import { fmtDateTime, ID_TYPE_LABELS, timeAgo } from "./kyc-shared";

type DocKey = "idFront" | "idBack" | "proofOfAddress";
const DOC_LABELS: Record<DocKey, string> = { idFront: "ID front", idBack: "ID back", proofOfAddress: "Proof of address" };

const PRESET_REASONS = [
  "The ID photo is blurry or cut off. Please upload a clear photo with all four corners visible.",
  "The proof of address is older than 3 months. Please upload a document dated within the last 3 months.",
  "The name on your documents doesn't match the name you entered. Please check and resubmit.",
  "The ID document has expired. Please upload a valid, unexpired ID.",
  "The proof of address doesn't show your full name and address. Please upload a document that shows both.",
];

const STATUS_STYLES = {
  pending: "bg-amber-100 text-amber-900",
  approved: "bg-emerald-100 text-emerald-900",
  rejected: "bg-red-100 text-red-900",
} as const;

export function KycReview() {
  const id = useSearchParams().get("id") as Id<"kycSubmissions"> | null;
  const sub = useAuthedQuery(api.kyc.adminGet, id ? { id } : "skip");
  const [dialog, setDialog] = useState<"approve" | "reject" | null>(null);

  if (!id) return <p className="text-muted-foreground">No submission selected.</p>;
  if (sub === undefined) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-72" />
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
          <Skeleton className="h-[480px] rounded-xl" />
          <Skeleton className="h-[480px] rounded-xl" />
        </div>
      </div>
    );
  }
  if (sub === null) return <p className="text-muted-foreground">Submission not found.</p>;

  const docs = (["idFront", "idBack", "proofOfAddress"] as DocKey[]).filter((k) => sub.files[k]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Button asChild variant="ghost" size="sm">
          <Link href="/admin/kyc">
            <ArrowLeft className="size-4" /> Queue
          </Link>
        </Button>
        <h1 className="text-2xl font-bold text-navy-900">{sub.legalName}</h1>
        <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize", STATUS_STYLES[sub.status])}>{sub.status}</span>
        {sub.status === "pending" && (
          <div className="ml-auto flex gap-2">
            <Button variant="outline" onClick={() => setDialog("reject")} className="border-red-200 text-red-700 hover:bg-red-50">
              <X className="size-4" /> Reject
            </Button>
            <Button onClick={() => setDialog("approve")}>
              <Check className="size-4" /> Approve
            </Button>
          </div>
        )}
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-6">
          {docs.map((k) => (
            <DocViewer key={k} submissionId={sub.id} doc={k} label={DOC_LABELS[k]} contentType={sub.files[k]!.contentType} size={sub.files[k]!.size} />
          ))}
        </div>

        <aside className="space-y-6 xl:sticky xl:top-22 xl:self-start">
          <section className="rounded-xl border bg-white p-5">
            <h2 className="font-semibold text-navy-900">Submitted details</h2>
            <dl className="mt-4 space-y-3 text-sm">
              <Item label="Legal name" value={sub.legalName} />
              <Item label="Date of birth" value={formatDateLong(sub.dateOfBirth) || sub.dateOfBirth} />
              <Item label="Country" value={`${countryName(sub.country)} (${sub.country})`} />
              <Item label="Address" value={[sub.addressLine, sub.city, sub.postalCode].filter(Boolean).join(", ")} />
              <Item label="ID type" value={ID_TYPE_LABELS[sub.idType]} />
              <Item label="Submitted" value={`${fmtDateTime(sub.submittedAt)} (${timeAgo(sub.submittedAt)})`} />
              {sub.reviewedAt && <Item label="Reviewed" value={`${fmtDateTime(sub.reviewedAt)} by @${sub.reviewer?.username ?? "?"}`} />}
              {sub.rejectionReason && <Item label="Reason given" value={sub.rejectionReason} />}
            </dl>
          </section>

          {sub.user && (
            <section className="rounded-xl border bg-white p-5">
              <h2 className="font-semibold text-navy-900">Account</h2>
              <dl className="mt-4 space-y-3 text-sm">
                <Item label="Username" value={`@${sub.user.username}`} />
                <Item label="Email" value={sub.user.email} />
                <Item label="Member since" value={fmtDateTime(sub.user.memberSince)} />
                <Item label="Account status" value={sub.user.status} />
              </dl>
            </section>
          )}

          <section className="rounded-xl border bg-white p-5">
            <h2 className="font-semibold text-navy-900">Earlier submissions</h2>
            {sub.history.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">This is the first submission.</p>
            ) : (
              <ul className="mt-3 space-y-3 text-sm">
                {sub.history.map((h) => (
                  <li key={h.id}>
                    <Link href={`/admin/kyc/review?id=${h.id}`} className="font-medium text-navy-900 hover:underline">
                      {fmtDateTime(h.submittedAt)}
                    </Link>{" "}
                    <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize", STATUS_STYLES[h.status])}>{h.status}</span>
                    {h.rejectionReason && <p className="mt-1 text-muted-foreground">{h.rejectionReason}</p>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>

      <ApproveDialog open={dialog === "approve"} onOpenChange={(o) => setDialog(o ? "approve" : null)} id={sub.id} name={sub.legalName} />
      <RejectDialog open={dialog === "reject"} onOpenChange={(o) => setDialog(o ? "reject" : null)} id={sub.id} />
    </div>
  );
}

function Item({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 font-medium break-words text-navy-900">{value}</dd>
    </div>
  );
}

/** Fetches one KYC file with the admin JWT and shows it from a blob URL (no shareable link exists). */
function DocViewer({
  submissionId,
  doc,
  label,
  contentType,
  size,
}: {
  submissionId: Id<"kycSubmissions">;
  doc: DocKey;
  label: string;
  contentType: string;
  size: number;
}) {
  const [state, setState] = useState<{ url?: string; error?: string }>({});
  const [rotation, setRotation] = useState(0);

  useEffect(() => {
    let url: string | undefined;
    let cancelled = false;
    (async () => {
      try {
        const tok = await fetch("/api/auth/token?kind=admin", { cache: "no-store" });
        if (!tok.ok) throw new Error("session");
        const { jwt } = (await tok.json()) as { jwt: string };
        const site =
          process.env.NEXT_PUBLIC_CONVEX_SITE_URL ?? (process.env.NEXT_PUBLIC_CONVEX_URL ?? "").replace(/\.convex\.cloud$/, ".convex.site");
        const res = await fetch(`${site}/kyc/file?id=${submissionId}&doc=${doc}`, { headers: { Authorization: `Bearer ${jwt}` } });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        url = URL.createObjectURL(await res.blob());
        if (!cancelled) setState({ url });
      } catch (e) {
        // A CORS mismatch surfaces here as a bare TypeError ("Failed to fetch") and never reaches the Convex logs.
        console.error(`KYC document ${doc} failed to load:`, e);
        if (!cancelled) setState({ error: "Couldn't load this document." });
      }
    })();
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [submissionId, doc]);

  const isPdf = contentType === "application/pdf";
  return (
    <section className="overflow-hidden rounded-xl border bg-white">
      <header className="flex items-center gap-2 border-b px-4 py-3">
        <h2 className="font-semibold text-navy-900">{label}</h2>
        <span className="text-xs text-muted-foreground">
          {isPdf ? "PDF" : contentType.replace("image/", "").toUpperCase()} · {size < 1024 ? `${size} B` : `${(size / 1024).toFixed(0)} KB`}
        </span>
        <div className="ml-auto flex gap-1">
          {!isPdf && (
            <Button variant="ghost" size="icon" aria-label="Rotate" onClick={() => setRotation((r) => (r + 90) % 360)}>
              <RotateCw className="size-4" />
            </Button>
          )}
          {state.url && (
            <Button asChild variant="ghost" size="icon" aria-label="Open full size">
              <a href={state.url} target="_blank" rel="noreferrer">
                <ExternalLink className="size-4" />
              </a>
            </Button>
          )}
        </div>
      </header>
      <div className="flex min-h-80 items-center justify-center bg-navy-950/5 p-4">
        {state.error ? (
          <p className="text-sm text-destructive">{state.error}</p>
        ) : !state.url ? (
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        ) : isPdf ? (
          <iframe src={state.url} title={label} className="h-[640px] w-full rounded-md bg-white" />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- private blob URL
          <img
            src={state.url}
            alt={label}
            className="max-h-[640px] max-w-full object-contain transition-transform"
            style={{ transform: `rotate(${rotation}deg)` }}
          />
        )}
      </div>
    </section>
  );
}

function ApproveDialog({ open, onOpenChange, id, name }: { open: boolean; onOpenChange: (o: boolean) => void; id: Id<"kycSubmissions">; name: string }) {
  const approve = useMutation(api.kyc.approve);
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    try {
      await approve({ id });
      toast.success(`${name} is verified.`);
      onOpenChange(false);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Approve this identity?</DialogTitle>
          <DialogDescription>Before approving, confirm that:</DialogDescription>
        </DialogHeader>
        <ul className="space-y-2 text-sm">
          <li>• The ID is genuine, unexpired, and its photo and text are readable.</li>
          <li>• The name and date of birth match the details entered.</li>
          <li>• The proof of address is recent (3 months) and matches the name and address.</li>
        </ul>
        <p className="text-sm text-muted-foreground">The user can start trading straight away.</p>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={go} disabled={busy}>
            {busy && <Loader2 className="size-4 animate-spin" />} Approve
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RejectDialog({ open, onOpenChange, id }: { open: boolean; onOpenChange: (o: boolean) => void; id: Id<"kycSubmissions"> }) {
  const reject = useMutation(api.kyc.reject);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const len = reason.trim().length;
  const valid = len >= REJECTION_REASON.min && len <= REJECTION_REASON.max;
  async function go() {
    setBusy(true);
    try {
      await reject({ id, reason });
      toast.success("Submission rejected. The user has been emailed.");
      onOpenChange(false);
      setReason("");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Reject this submission</DialogTitle>
          <DialogDescription>The user sees this reason and can resubmit. Write it for them, not for the team.</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground">Common reasons</p>
          <div className="flex flex-col gap-1.5">
            {PRESET_REASONS.map((r) => (
              <button key={r} type="button" onClick={() => setReason(r)} className="rounded-md border px-3 py-2 text-left text-xs hover:bg-muted">
                {r}
              </button>
            ))}
          </div>
        </div>
        <Textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={4}
          maxLength={REJECTION_REASON.max}
          placeholder="Reason shown to the user"
          aria-label="Rejection reason"
        />
        <p className="text-right text-xs text-muted-foreground">
          {len}/{REJECTION_REASON.max}
        </p>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={go} disabled={!valid || busy}>
            {busy && <Loader2 className="size-4 animate-spin" />} Reject
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
