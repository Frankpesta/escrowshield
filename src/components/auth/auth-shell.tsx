import type { ReactNode } from "react";
import { CheckCircle2 } from "lucide-react";
import { Logo } from "@/components/brand/logo";

const POINTS = [
  "The seller is only paid after the buyer accepts.",
  "Every payout is reviewed and approved by a real person.",
  "Every trader passes identity verification.",
];

/** Split auth layout (§4): form on the left, navy brand panel on the right. */
export function AuthShell({
  title,
  subtitle,
  children,
  footer,
  variant = "user",
}: {
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  variant?: "user" | "admin";
}) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <div className="flex flex-col px-6 py-8 sm:px-12">
        <Logo tone="dark" href={variant === "admin" ? "/admin/login" : "/"} />
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-12">
          {variant === "admin" && (
            <p className="mb-3 inline-flex w-fit rounded-full bg-navy-900 px-3 py-1 text-xs font-medium text-emerald-300">
              Admin console
            </p>
          )}
          <h1 className="text-3xl font-bold text-navy-900">{title}</h1>
          {subtitle && <p className="mt-2 text-muted-foreground">{subtitle}</p>}
          <div className="mt-8">{children}</div>
          {footer && <div className="mt-8 text-sm text-muted-foreground">{footer}</div>}
        </div>
      </div>
      <aside className="bg-hero relative hidden overflow-hidden lg:flex lg:flex-col lg:justify-end lg:p-14">
        <div className="max-w-md">
          <p className="font-heading text-sm font-medium tracking-wide text-emerald-300 uppercase">
            Escrow for digital deals
          </p>
          <p className="mt-4 font-heading text-4xl leading-tight font-bold text-balance text-white">
            Buy or sell digital products. Pay in crypto. Never get scammed.
          </p>
          <ul className="mt-10 space-y-4">
            {POINTS.map((p) => (
              <li key={p} className="flex items-start gap-3 text-navy-100">
                <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-400" />
                <span>{p}</span>
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}
