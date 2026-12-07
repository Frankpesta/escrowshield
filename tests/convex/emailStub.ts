import { beforeEach, vi } from "vitest";

/**
 * Stubs the Resend API for every Convex test: emails "sent" by convex/email.ts
 * are captured here instead of leaving the process. Read them with sentEmails().
 */
export type SentEmail = { to: string; subject: string; text: string; html?: string };

const sent: SentEmail[] = [];
export const sentEmails = (): SentEmail[] => [...sent];

const realFetch = globalThis.fetch;

beforeEach(() => {
  sent.length = 0;
  process.env.RESEND_API_KEY = "re_test";
  process.env.EMAIL_FROM = "Es-crow <test@example.com>";
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url !== "https://api.resend.com/emails") return realFetch(input, init);
    const body = JSON.parse(String(init?.body));
    for (const to of body.to as string[]) sent.push({ to, subject: body.subject, text: body.text, html: body.html });
    return new Response(JSON.stringify({ id: `email_${sent.length}` }), { status: 200 });
  });
});
