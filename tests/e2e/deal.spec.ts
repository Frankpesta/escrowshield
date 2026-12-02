import { randomBytes } from "node:crypto";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { convexRun } from "./convex-cli";

/**
 * Happy path (plan M4 "done when"): a deal runs end to end to `accepted` through the UI.
 * Two browser contexts act as seller and buyer. The admin payment confirmation (M5) is
 * stood in for by a dev-only CLI helper.
 */
const run = randomBytes(3).toString("hex");
const seller = { email: `e2e_seller_${run}@example.com`, username: `e2es_${run}`, password: `Seller-${randomBytes(9).toString("base64url")}` };
const buyer = { email: `e2e_buyer_${run}@example.com`, username: `e2eb_${run}`, password: `Buyer-${randomBytes(9).toString("base64url")}` };
const SELLER_WALLET = "T" + "a".repeat(33);
const BUYER_WALLET = "T" + "b".repeat(33);
const PAYMENT_HASH = randomBytes(32).toString("hex");

const ORIGIN = { Origin: "http://localhost:3000" };

async function account(context: BrowserContext, u: typeof seller) {
  const signup = await context.request.post("/api/auth/signup", { headers: ORIGIN, data: { email: u.email, username: u.username, password: u.password, acceptTerms: true } });
  const body = await signup.json();
  expect(body.ok, `signup: ${JSON.stringify(body)}`).toBe(true);
  convexRun("devTools:e2eApprove", { email: u.email });
  const login = await context.request.post("/api/auth/login", { headers: ORIGIN, data: { email: u.email, password: u.password } });
  expect((await login.json()).ok, "login").toBe(true);
}

// Clears earlier test accounts and the sign-up rate limit (dev only).
test.beforeAll(() => {
  convexRun("devTools:removeTestAccounts");
});

test.afterAll(() => {
  convexRun("devTools:removeTestAccounts");
});

test("a deal runs end to end to accepted", async ({ browser }) => {
  const sCtx = await browser.newContext();
  const bCtx = await browser.newContext();
  await account(sCtx, seller);
  await account(bCtx, buyer);
  const s: Page = await sCtx.newPage();
  const b: Page = await bCtx.newPage();

  // ── Seller creates the deal in the wizard ──
  await s.goto("/app/transactions/new");
  await s.getByRole("button", { name: /I'm selling/ }).click();
  await s.getByRole("button", { name: "Continue" }).click();
  await s.getByLabel("Title").fill(`E2E domain ${run}`);
  await s.getByRole("button", { name: "Domains & websites" }).click();
  await s.getByLabel("Description").fill("Transfer of an E2E test domain including DNS records.");
  await s.getByRole("button", { name: "Continue" }).click();
  await s.getByLabel("Price (USD)").fill("150");
  await s.getByRole("button", { name: /USDT.*TRC20/ }).click();
  await s.getByRole("button", { name: "Buyer pays" }).click();
  await s.getByRole("button", { name: "Continue" }).click();
  await s.getByLabel("Wallet address").fill(SELLER_WALLET);
  await s.getByRole("button", { name: "Continue" }).click();
  await s.getByRole("checkbox").check();
  await s.getByRole("button", { name: "Send invite" }).click();
  await expect(s.getByRole("heading", { name: "Invite sent" })).toBeVisible();
  const inviteUrl = (await s.locator("span.font-mono", { hasText: "/app/invite/" }).textContent())!.trim();
  const ref = (await s.getByText(/Deal ES-[A-Z0-9]{6} is ready/).textContent())!.match(/ES-[A-Z0-9]{6}/)![0];

  // ── Buyer opens the invite, accepts the terms with a refund wallet ──
  await b.goto(inviteUrl);
  await b.getByRole("button", { name: "Open the deal" }).click();
  await expect(b.getByRole("heading", { name: "Review the terms" })).toBeVisible();
  await b.getByLabel("Address").fill(BUYER_WALLET);
  await b.getByRole("button", { name: "Accept terms" }).click();

  // ── Buyer pays: live quote, then "I've paid" with the tx hash ──
  await expect(b.getByRole("heading", { name: "Pay EscrowShield" })).toBeVisible();
  await expect(b.getByText(/\d+(\.\d+)? USDT/).first()).toBeVisible();
  await b.getByLabel("Transaction hash (TXID)").fill(PAYMENT_HASH);
  await b.getByRole("checkbox", { name: /I sent USDT/ }).check();
  await b.getByRole("button", { name: "I've paid" }).click();
  await expect(b.getByRole("heading", { name: "Payment being verified" })).toBeVisible();

  // ── Admin confirms the payment (M5 stand-in) ──
  convexRun("devTools:e2eConfirmPayment", { ref });

  // ── Seller delivers (the page updates live) ──
  await s.goto(inviteUrl.replace(/\/app\/invite\/.*/, "/app/transactions?tab=action"));
  await s.getByRole("link", { name: `E2E domain ${run}` }).click();
  await expect(s.getByRole("heading", { name: "Payment secured: deliver now" })).toBeVisible();
  await s.getByLabel("Delivery details for the buyer").fill("Domain pushed to your registrar account; DNS unchanged.");
  await s.getByRole("button", { name: "Mark as delivered" }).click();
  await expect(s.getByRole("heading", { name: "Delivered: waiting for the buyer" })).toBeVisible();

  // ── Buyer accepts ──
  await expect(b.getByRole("heading", { name: "The seller has delivered: check it" })).toBeVisible();
  await b.getByRole("button", { name: "Accept delivery" }).click();
  await b.getByRole("button", { name: "Yes, I received it as described" }).click();
  await expect(b.getByRole("heading", { name: "Accepted. EscrowShield is processing the payout" })).toBeVisible();
  await expect(s.getByRole("heading", { name: "Accepted. EscrowShield is processing the payout" })).toBeVisible();

  // Timeline recorded every step.
  for (const step of ["sent the invite", "joined the deal", "accepted the terms", "reported the payment", "marked the item as delivered", "accepted the delivery"]) {
    await expect(b.getByText(step).first()).toBeVisible();
  }
  await sCtx.close();
  await bCtx.close();
});
