"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useMutation } from "convex/react";
import { AlertTriangle, BadgeCheck, Check, Clock, FileText, IdCard, Loader2, Lock, MailWarning, Upload, X } from "lucide-react";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { needsIdBack, validateKycDetails, type IdType, type KycDetails } from "../../../../convex/lib/kycValidation";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Field, FormError } from "@/components/auth/form-bits";
import { Label } from "@/components/ui/label";
import { DatePicker, formatDateLong } from "@/components/ui/date-picker";
import { COUNTRIES, countryName } from "@/lib/countries";
import { checkKycFile, sanitizeKycFile, uploadToConvex } from "@/lib/kyc-upload";
import { errorMessage } from "@/lib/convex-error";
import { cn } from "@/lib/utils";

const ID_LABELS: Record<IdType, string> = {
  passport: "Passport",
  national_id: "National ID card",
  drivers_licence: "Driver's licence",
};

type DocKey = "idFront" | "idBack" | "proofOfAddress";
type Docs = Partial<Record<DocKey, File>>;

const EMPTY: KycDetails = { legalName: "", dateOfBirth: "", country: "", addressLine: "", city: "", postalCode: "", idType: "national_id" };

const fmtDate = (ms: number) => new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

export function VerificationFlow() {
  const data = useAuthedQuery(api.kyc.mine);
  if (data === undefined) {
    return (
      <div className="space-y-4" aria-busy="true">
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-80 w-full rounded-2xl" />
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy-900">Identity verification</h1>
        <p className="mt-1 text-muted-foreground">
          Every trader on EscrowShield is verified by our team before they can create, accept, pay for or get paid for a deal.
        </p>
      </div>
      {!data.emailVerified ? (
        <StatusCard icon={MailWarning} tone="amber" title="Verify your email first">
          <p>We need a verified email address before you can send identity documents.</p>
          <Button asChild className="mt-4">
            <Link href="/verify-email">Verify email</Link>
          </Button>
        </StatusCard>
      ) : data.kycStatus === "approved" ? (
        <StatusCard icon={BadgeCheck} tone="emerald" title="You're verified">
          <p>
            Your identity was verified{data.latest?.reviewedAt ? ` on ${fmtDate(data.latest.reviewedAt)}` : ""}. Your account is
            now Tier 1.
          </p>
          <Button asChild className="mt-4">
            <Link href="/app/transactions/new">Start a transaction</Link>
          </Button>
        </StatusCard>
      ) : data.kycStatus === "pending" ? (
        <StatusCard icon={Clock} tone="navy" title="We're reviewing your documents">
          <p>
            You submitted your documents{data.latest ? ` on ${fmtDate(data.latest.submittedAt)}` : ""}. Our team checks every
            submission by hand, usually within [REVIEW TIME]. We&apos;ll email you when it&apos;s done.
          </p>
          <ul className="mt-4 space-y-1 text-sm">
            <li>• You can still browse your dashboard, settings and help centre.</li>
            <li>• Deals unlock as soon as you&apos;re approved.</li>
          </ul>
        </StatusCard>
      ) : (
        <>
          {data.kycStatus === "rejected" && data.latest?.rejectionReason && (
            <div role="alert" className="flex gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950">
              <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-600" />
              <div>
                <p className="font-semibold">Your last submission wasn&apos;t approved</p>
                <p className="mt-1 text-sm">{data.latest.rejectionReason}</p>
                <p className="mt-2 text-sm">Fix the issue and submit again. Your details are filled in from last time; please upload your documents again.</p>
              </div>
            </div>
          )}
          <KycForm initial={data.kycStatus === "rejected" && data.latest ? { ...data.latest.details } : EMPTY} />
        </>
      )}
    </div>
  );
}

function StatusCard({
  icon: Icon,
  tone,
  title,
  children,
}: {
  icon: typeof Clock;
  tone: "emerald" | "navy" | "amber";
  title: string;
  children: React.ReactNode;
}) {
  const tones = {
    emerald: "bg-emerald-50 text-emerald-700",
    navy: "bg-navy-50 text-navy-700",
    amber: "bg-amber-50 text-amber-700",
  };
  return (
    <section className="rounded-2xl border bg-white p-6 lg:p-8">
      <span className={cn("flex size-12 items-center justify-center rounded-xl", tones[tone])}>
        <Icon className="size-6" />
      </span>
      <h2 className="mt-4 text-xl font-semibold text-navy-900">{title}</h2>
      <div className="mt-2 text-muted-foreground">{children}</div>
    </section>
  );
}

const STEPS = ["Your details", "Documents", "Review"] as const;

function Stepper({ step }: { step: number }) {
  return (
    <ol className="flex items-center gap-2 text-sm" aria-label="Progress">
      {STEPS.map((label, i) => (
        <li key={label} className="flex flex-1 items-center gap-2" aria-current={i === step ? "step" : undefined}>
          <span
            className={cn(
              "flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
              i < step ? "bg-emerald-600 text-white" : i === step ? "bg-navy-900 text-white" : "bg-muted text-muted-foreground",
            )}
          >
            {i < step ? <Check className="size-4" /> : i + 1}
          </span>
          <span className={cn("hidden sm:inline", i === step ? "font-medium text-navy-900" : "text-muted-foreground")}>{label}</span>
          {i < STEPS.length - 1 && <span className="h-px flex-1 bg-border" />}
        </li>
      ))}
    </ol>
  );
}

function maxDob() {
  const d = new Date();
  d.setFullYear(d.getFullYear() - 18);
  return d.toISOString().slice(0, 10);
}

function KycForm({ initial }: { initial: KycDetails }) {
  const [step, setStep] = useState(0);
  const [details, setDetails] = useState<KycDetails>(initial);
  const [errors, setErrors] = useState<Partial<Record<keyof KycDetails, string>>>({});
  const [docs, setDocs] = useState<Docs>({});
  const [docErrors, setDocErrors] = useState<Partial<Record<DocKey, string>>>({});
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const generateUploadUrl = useMutation(api.kyc.generateUploadUrl);
  const submit = useMutation(api.kyc.submit);

  const set = (k: keyof KycDetails) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setDetails((d) => ({ ...d, [k]: e.target.value }));
    setErrors((x) => ({ ...x, [k]: undefined }));
  };

  const required: DocKey[] = needsIdBack(details.idType) ? ["idFront", "idBack", "proofOfAddress"] : ["idFront", "proofOfAddress"];

  function nextFromDetails(e: React.FormEvent) {
    e.preventDefault();
    const errs = validateKycDetails(details, new Date());
    setErrors(errs);
    if (Object.keys(errs).length === 0) setStep(1);
  }

  function nextFromDocs() {
    const missing = Object.fromEntries(required.filter((k) => !docs[k]).map((k) => [k, "Upload this document."]));
    setDocErrors(missing);
    if (Object.keys(missing).length === 0) setStep(2);
  }

  async function onSubmit() {
    setFormError(null);
    try {
      const ids: Partial<Record<DocKey, Id<"_storage">>> = {};
      for (const key of required) {
        setBusy(`Uploading ${DOC_INFO[key].title.toLowerCase()}…`);
        const blob = await sanitizeKycFile(docs[key]!);
        const url = await generateUploadUrl();
        ids[key] = (await uploadToConvex(url, blob)) as Id<"_storage">;
      }
      setBusy("Submitting…");
      await submit({
        legalName: details.legalName,
        dateOfBirth: details.dateOfBirth,
        country: details.country,
        addressLine: details.addressLine,
        city: details.city,
        postalCode: details.postalCode || undefined,
        idType: details.idType,
        idFrontId: ids.idFront!,
        idBackId: ids.idBack,
        proofOfAddressId: ids.proofOfAddress!,
      });
      // The `mine` query updates live and swaps this form for the "reviewing" card.
    } catch (e) {
      setFormError(errorMessage(e, "We couldn't upload your documents. Check your connection and try again."));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="rounded-2xl border bg-white p-6 lg:p-8">
      <Stepper step={step} />
      <div className="mt-8">
        {step === 0 && (
          <form onSubmit={nextFromDetails} noValidate className="space-y-5">
            <div>
              <h2 className="text-lg font-semibold text-navy-900">Your details</h2>
              <p className="text-sm text-muted-foreground">Enter them exactly as they appear on your ID.</p>
            </div>
            <Field id="legalName" label="Full legal name" autoComplete="name" value={details.legalName} onChange={set("legalName")} error={errors.legalName} />
            <div className="grid gap-5 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="dob">Date of birth</Label>
                <DatePicker
                  id="dob"
                  value={details.dateOfBirth}
                  onChange={(v) => {
                    setDetails((d) => ({ ...d, dateOfBirth: v }));
                    setErrors((x) => ({ ...x, dateOfBirth: undefined }));
                  }}
                  min="1900-01-01"
                  max={maxDob()}
                  placeholder="Select your date of birth"
                  aria-invalid={!!errors.dateOfBirth}
                  aria-describedby={errors.dateOfBirth ? "dob-error" : undefined}
                />
                {errors.dateOfBirth && <p id="dob-error" className="text-xs text-destructive">{errors.dateOfBirth}</p>}
              </div>
              <SelectField id="country" label="Country of residence" value={details.country} onChange={set("country")} error={errors.country}>
                <option value="">Choose a country</option>
                {COUNTRIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name}
                  </option>
                ))}
              </SelectField>
            </div>
            <Field id="address" label="Street address" autoComplete="street-address" value={details.addressLine} onChange={set("addressLine")} error={errors.addressLine} />
            <div className="grid gap-5 sm:grid-cols-2">
              <Field id="city" label="City or town" autoComplete="address-level2" value={details.city} onChange={set("city")} error={errors.city} />
              <Field id="postal" label="Postal code (optional)" autoComplete="postal-code" value={details.postalCode ?? ""} onChange={set("postalCode")} error={errors.postalCode} />
            </div>
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">ID document you&apos;ll upload</legend>
              <div className="grid gap-2 sm:grid-cols-3">
                {(Object.keys(ID_LABELS) as IdType[]).map((t) => (
                  <label
                    key={t}
                    className={cn(
                      "flex cursor-pointer items-center gap-2 rounded-lg border p-3 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-emerald-500/40",
                      details.idType === t ? "border-emerald-600 bg-emerald-50 font-medium text-emerald-900" : "hover:bg-muted/50",
                    )}
                  >
                    <input type="radio" name="idType" value={t} checked={details.idType === t} onChange={set("idType")} className="sr-only" />
                    <IdCard className="size-4 shrink-0" />
                    {ID_LABELS[t]}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="flex justify-end">
              <Button type="submit" size="lg">
                Continue
              </Button>
            </div>
          </form>
        )}

        {step === 1 && (
          <div className="space-y-5">
            <div>
              <h2 className="text-lg font-semibold text-navy-900">Upload your documents</h2>
              <p className="text-sm text-muted-foreground">
                Clear photos or scans: all four corners visible, no glare, nothing covered. JPG, PNG, WebP or PDF, up to 10 MB each.
              </p>
            </div>
            {required.map((key) => (
              <DocPicker
                key={key}
                docKey={key}
                idType={details.idType}
                file={docs[key]}
                error={docErrors[key]}
                onChange={(f) => {
                  setDocs((d) => ({ ...d, [key]: f }));
                  setDocErrors((x) => ({ ...x, [key]: undefined }));
                }}
                onError={(msg) => setDocErrors((x) => ({ ...x, [key]: msg }))}
              />
            ))}
            <p className="flex items-start gap-2 text-xs text-muted-foreground">
              <Lock className="mt-0.5 size-3.5 shrink-0" />
              Photos are stripped of location and device data in your browser before upload. Only our verification team can see
              your documents.
            </p>
            <div className="flex justify-between">
              <Button variant="outline" size="lg" onClick={() => setStep(0)}>
                Back
              </Button>
              <Button size="lg" onClick={nextFromDocs}>
                Continue
              </Button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-6">
            <div>
              <h2 className="text-lg font-semibold text-navy-900">Check and submit</h2>
              <p className="text-sm text-muted-foreground">You can&apos;t edit a submission while it&apos;s being reviewed.</p>
            </div>
            <dl className="grid gap-x-6 gap-y-4 rounded-xl bg-surface p-5 text-sm sm:grid-cols-2">
              <Row label="Legal name" value={details.legalName} />
              <Row label="Date of birth" value={formatDateLong(details.dateOfBirth)} />
              <Row label="Country" value={countryName(details.country)} />
              <Row label="Address" value={[details.addressLine, details.city, details.postalCode].filter(Boolean).join(", ")} />
              <Row label="ID type" value={ID_LABELS[details.idType]} />
              <Row label="Documents" value={required.map((k) => docs[k]?.name).join(" · ")} />
            </dl>
            <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" className="mt-1 size-4 accent-emerald-600" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
              <span>I confirm these documents are mine and genuine, and the details above are true and complete.</span>
            </label>
            <FormError message={formError} />
            <div className="flex justify-between">
              <Button variant="outline" size="lg" onClick={() => setStep(1)} disabled={!!busy}>
                Back
              </Button>
              <Button size="lg" onClick={onSubmit} disabled={!confirmed || !!busy}>
                {busy ? (
                  <>
                    <Loader2 className="size-4 animate-spin" /> {busy}
                  </>
                ) : (
                  "Submit for review"
                )}
              </Button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 font-medium break-words text-navy-900">{value || "—"}</dd>
    </div>
  );
}

function SelectField({
  id,
  label,
  error,
  children,
  ...props
}: React.ComponentProps<"select"> & { id: string; label: string; error?: string }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <select
        id={id}
        aria-invalid={!!error}
        className="h-11 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive"
        {...props}
      >
        {children}
      </select>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

const DOC_INFO: Record<DocKey, { title: string; hint: (t: IdType) => string }> = {
  idFront: {
    title: "ID front",
    hint: (t) => (t === "passport" ? "The photo page of your passport." : "The side with your photo."),
  },
  idBack: { title: "ID back", hint: () => "The reverse side of the same card." },
  proofOfAddress: {
    title: "Proof of address",
    hint: () => "A utility bill, bank statement or official letter from the last 3 months showing your name and address.",
  },
};

function DocPicker({
  docKey,
  idType,
  file,
  error,
  onChange,
  onError,
}: {
  docKey: DocKey;
  idType: IdType;
  file?: File;
  error?: string;
  onChange: (f: File | undefined) => void;
  onError: (msg: string) => void;
}) {
  const info = DOC_INFO[docKey];
  const preview = useMemo(() => (file && file.type.startsWith("image/") ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);
  const inputId = `doc-${docKey}`;
  return (
    <div className={cn("rounded-xl border p-4", error && "border-destructive/50")}>
      <div className="flex items-start gap-4">
        <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted">
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element -- local blob preview
            <img src={preview} alt="" className="size-full object-cover" />
          ) : file ? (
            <FileText className="size-7 text-muted-foreground" />
          ) : (
            <Upload className="size-6 text-muted-foreground" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-medium text-navy-900">{info.title}</p>
          <p className="text-sm text-muted-foreground">{info.hint(idType)}</p>
          {file && <p className="mt-1 truncate text-xs text-emerald-700">{file.name}</p>}
          {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
        </div>
        <div className="flex shrink-0 gap-1">
          {file && (
            <Button variant="ghost" size="icon" aria-label={`Remove ${info.title}`} onClick={() => onChange(undefined)}>
              <X className="size-4" />
            </Button>
          )}
          <Button asChild variant="outline" size="sm">
            <label htmlFor={inputId} className="cursor-pointer">
              {file ? "Replace" : "Choose file"}
            </label>
          </Button>
          <input
            id={inputId}
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              const err = checkKycFile(f);
              if (err) onError(err);
              else onChange(f);
            }}
          />
        </div>
      </div>
    </div>
  );
}
