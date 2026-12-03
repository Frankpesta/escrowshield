"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useMutation } from "convex/react";
import { Camera, ExternalLink, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Field, FormError } from "@/components/auth/form-bits";
import { COUNTRIES } from "@/lib/countries";
import { errorMessage } from "@/lib/convex-error";
import { Section } from "./section";

type Profile = NonNullable<ReturnType<typeof useAuthedQuery<typeof api.account.profile>>>;

/** Crops to a centred square and re-encodes at 256 px. Re-encoding drops EXIF (location, camera). */
async function toAvatar(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const g = canvas.getContext("2d")!;
  g.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 256, 256);
  bitmap.close();
  return await new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("encode"))), "image/webp", 0.9));
}

function Avatar({ p }: { p: Profile }) {
  const uploadUrl = useMutation(api.account.avatarUploadUrl);
  const setAvatar = useMutation(api.account.setAvatar);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const initials = (p.displayName || p.username).slice(0, 2).toUpperCase();

  async function pick(file: File | undefined) {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return toast.error("Use a JPG, PNG or WebP image.");
    if (file.size > 10 * 1024 * 1024) return toast.error("That image is over 10 MB.");
    setBusy(true);
    try {
      const blob = await toAvatar(file);
      const url = await uploadUrl({});
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": blob.type }, body: blob });
      if (!res.ok) throw new Error("upload");
      const { storageId } = (await res.json()) as { storageId: Id<"_storage"> };
      await setAvatar({ storageId });
      toast.success("Profile photo updated");
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't update your photo. Please try another image."));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="flex items-center gap-4">
      <div className="relative size-20 shrink-0 overflow-hidden rounded-full bg-navy-100 ring-4 ring-white">
        {p.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- Convex storage URL, already 256 px
          <img src={p.avatarUrl} alt="" className="size-full object-cover" />
        ) : (
          <span className="flex size-full items-center justify-center font-heading text-xl font-bold text-navy-700">{initials}</span>
        )}
        {busy && (
          <span className="absolute inset-0 flex items-center justify-center bg-white/70">
            <Loader2 className="size-5 animate-spin text-navy-700" />
          </span>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => void pick(e.target.files?.[0])} />
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => input.current?.click()}>
          <Camera className="size-4" /> {p.avatarUrl ? "Change photo" : "Upload photo"}
        </Button>
        {p.avatarUrl && (
          <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => void setAvatar({ storageId: null }).then(() => toast.success("Photo removed"))}>
            <Trash2 className="size-4" /> Remove
          </Button>
        )}
        <p className="w-full text-xs text-muted-foreground">Square crop, shown on your public profile. Location data is removed.</p>
      </div>
    </div>
  );
}

function ProfileForm({ p }: { p: Profile }) {
  const save = useMutation(api.account.updateProfile);
  const [form, setForm] = useState({ displayName: p.displayName, country: p.country, bio: p.bio });
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const dirty = form.displayName !== p.displayName || form.country !== p.country || form.bio !== p.bio;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      await save(form);
      toast.success("Profile saved");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="displayName" label="Display name" maxLength={50} value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} hint="Optional. Shown next to your username." />
        <div className="space-y-1.5">
          <Label htmlFor="country">Country</Label>
          <select
            id="country"
            value={form.country}
            onChange={(e) => setForm({ ...form, country: e.target.value })}
            className="h-11 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <option value="">Not shown</option>
            {COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
          <p className="text-xs text-muted-foreground">For display only. Your verified address stays private.</p>
        </div>
      </div>
      <div className="space-y-1.5">
        <div className="flex justify-between">
          <Label htmlFor="bio">Bio</Label>
          <span className="text-xs text-muted-foreground tabular-nums">{form.bio.length}/280</span>
        </div>
        <Textarea id="bio" rows={3} maxLength={280} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} placeholder="What you buy or sell, in a sentence or two." />
      </div>
      <FormError message={error} />
      <div className="flex justify-end">
        <Button type="submit" disabled={!dirty || pending} className="bg-emerald-600 text-white hover:bg-emerald-700">
          {pending && <Loader2 className="size-4 animate-spin" />} Save profile
        </Button>
      </div>
    </form>
  );
}

function UsernameForm({ p }: { p: Profile }) {
  const change = useMutation(api.account.changeUsername);
  const [value, setValue] = useState(p.username);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const lockedUntil = p.usernameChangeAvailableAt;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      await change({ username: value });
      toast.success("Username changed");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3" noValidate>
      <Label htmlFor="username">Username</Label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted-foreground">@</span>
          <Input
            id="username"
            value={value}
            disabled={!!lockedUntil}
            onChange={(e) => setValue(e.target.value.toLowerCase())}
            maxLength={20}
            autoComplete="off"
            spellCheck={false}
            className="h-11 pl-7"
          />
        </div>
        <Button type="submit" variant="outline" className="h-11" disabled={!!lockedUntil || pending || value === p.username}>
          {pending && <Loader2 className="size-4 animate-spin" />} Change username
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        {lockedUntil
          ? `You can change it again on ${new Date(lockedUntil).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}.`
          : "3–20 lowercase letters, numbers or underscores. You can change it once every 30 days, and your old username becomes available to others."}
      </p>
      <FormError message={error} />
    </form>
  );
}

export function ProfileTab() {
  const p = useAuthedQuery(api.account.profile);
  if (!p) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-40 w-full rounded-2xl" />
        <Skeleton className="h-56 w-full rounded-2xl" />
      </div>
    );
  }
  return (
    <div className="space-y-6">
      <Section
        title="Public profile"
        description={
          <>
            Counterparties see this on your{" "}
            <Link href={`/u/${p.username}`} target="_blank" className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline">
              public profile <ExternalLink className="size-3" />
            </Link>
            . Your email and verified details are never shown.
          </>
        }
      >
        <div className="space-y-6">
          <Avatar p={p} />
          <ProfileForm key={`${p.displayName}|${p.country}|${p.bio}`} p={p} />
        </div>
      </Section>
      <Section title="Username">
        <UsernameForm key={p.username} p={p} />
      </Section>
    </div>
  );
}
