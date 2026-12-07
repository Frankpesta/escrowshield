import { SiteFooter } from "@/components/marketing/site-footer";
import { SiteHeader } from "@/components/marketing/site-header";
import { SiteBanner } from "@/components/marketing/site-banner";
import { PublicConvexProvider } from "@/components/providers/public-convex-provider";
import { LiveChat } from "@/components/shared/live-chat";

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <PublicConvexProvider>
      <a href="#main" className="sr-only z-[60] rounded-md bg-white px-4 py-2 focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
        Skip to content
      </a>
      <SiteBanner />
      <SiteHeader />
      <main id="main" className="flex-1">
        {children}
      </main>
      <SiteFooter />
      <LiveChat />
    </PublicConvexProvider>
  );
}
