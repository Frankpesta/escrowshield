import Link from "next/link";
import { Logo } from "@/components/brand/logo";

export default function NotFound() {
  return (
    <div className="bg-hero flex min-h-dvh flex-col text-white">
      <div className="mx-auto w-full max-w-7xl px-5 py-6 lg:px-8">
        <Logo />
      </div>
      <div className="mx-auto flex max-w-xl flex-1 flex-col items-center justify-center px-5 text-center">
        <p className="font-mono text-sm text-emerald-300">404</p>
        <h1 className="mt-3 text-4xl font-bold">We couldn&apos;t find that page.</h1>
        <p className="mt-4 text-lg text-navy-100">It may have moved, or the link may be wrong.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link href="/" className="rounded-xl bg-emerald-500 px-5 py-3 font-semibold text-navy-950 hover:bg-emerald-400">
            Go home
          </Link>
          <Link href="/help" className="rounded-xl border border-white/25 px-5 py-3 font-semibold hover:bg-white/10">
            Visit the help centre
          </Link>
        </div>
      </div>
    </div>
  );
}
