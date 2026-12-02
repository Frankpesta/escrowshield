/**
 * Minimal transactional email layout (§11). Full React Email templates arrive in M7;
 * these keep the same structure: navy header, anti-phishing strip, one emerald button,
 * safety footer, and a plain-text version.
 */

export type Email = { subject: string; text: string; html: string };

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function layout(opts: {
  title: string;
  paragraphs: string[];
  code?: string;
  button?: { label: string; url: string };
  antiPhishingCode?: string;
}): string {
  const phishing = opts.antiPhishingCode
    ? `<div style="background:#0F2350;color:#A7F3D0;font:12px Inter,Arial,sans-serif;padding:8px 24px">Your anti-phishing code: <strong>${esc(opts.antiPhishingCode)}</strong></div>`
    : "";
  const code = opts.code
    ? `<div style="font:700 32px 'JetBrains Mono',monospace;letter-spacing:8px;color:#0B1830;background:#F1F5F9;border-radius:10px;padding:16px;text-align:center;margin:24px 0">${esc(opts.code)}</div>`
    : "";
  const button = opts.button
    ? `<p style="margin:28px 0"><a href="${esc(opts.button.url)}" style="background:#047857;color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;font:600 15px Inter,Arial,sans-serif;display:inline-block">${esc(opts.button.label)}</a></p>`
    : "";
  return `<!doctype html><html><body style="margin:0;background:#F6F8FB">
<div style="max-width:560px;margin:0 auto;padding:24px 12px">
<div style="background:#0B1830;color:#fff;padding:18px 24px;border-radius:14px 14px 0 0;font:700 18px 'Space Grotesk',Arial,sans-serif">EscrowShield</div>
${phishing}
<div style="background:#fff;padding:28px 24px;font:15px/1.6 Inter,Arial,sans-serif;color:#1E293B">
<h1 style="font:700 22px 'Space Grotesk',Arial,sans-serif;color:#0B1830;margin:0 0 12px">${esc(opts.title)}</h1>
${opts.paragraphs.map((p) => `<p style="margin:0 0 12px">${esc(p)}</p>`).join("")}
${code}${button}
</div>
<div style="padding:16px 24px;font:12px/1.5 Inter,Arial,sans-serif;color:#64748B">
EscrowShield will never ask for your password, and will never ask you to send crypto anywhere except the payment page of your transaction inside your dashboard.
</div></div></body></html>`;
}

function text(title: string, paragraphs: string[], extra: string[] = [], apc?: string): string {
  return [
    apc ? `Anti-phishing code: ${apc}\n` : "",
    title,
    "",
    ...paragraphs,
    ...extra,
    "",
    "EscrowShield will never ask for your password or ask you to send crypto anywhere except your transaction page.",
  ].join("\n");
}

export const emails = {
  verifyCode(code: string, apc?: string): Email {
    const title = "Your verification code";
    const p = ["Enter this code to verify your email address. It expires in 15 minutes."];
    return {
      subject: `${code} is your EscrowShield code`,
      html: layout({ title, paragraphs: p, code, antiPhishingCode: apc }),
      text: text(title, p, [`Code: ${code}`], apc),
    };
  },
  signupAttemptExisting(loginUrl: string, apc?: string): Email {
    const title = "Someone tried to sign up with your email";
    const p = [
      "An account already exists for this email address, so no new account was created.",
      "If this was you, sign in instead. If not, you can ignore this email.",
    ];
    return {
      subject: "Sign-up attempt with your email",
      html: layout({ title, paragraphs: p, button: { label: "Sign in", url: loginUrl }, antiPhishingCode: apc }),
      text: text(title, p, [`Sign in: ${loginUrl}`], apc),
    };
  },
  resetLink(url: string, apc?: string): Email {
    const title = "Reset your password";
    const p = ["Use the button below to choose a new password. The link works once and expires in 30 minutes.", "If you didn't ask for this, ignore this email; your password stays the same."];
    return {
      subject: "Reset your EscrowShield password",
      html: layout({ title, paragraphs: p, button: { label: "Choose a new password", url }, antiPhishingCode: apc }),
      text: text(title, p, [`Reset link: ${url}`], apc),
    };
  },
  passwordChanged(apc?: string): Email {
    const title = "Your password was changed";
    const p = ["The password for your EscrowShield account was just changed and other sessions were signed out.", "If this wasn't you, reset your password immediately and contact support."];
    return { subject: "Your password was changed", html: layout({ title, paragraphs: p, antiPhishingCode: apc }), text: text(title, p, [], apc) };
  },
  emailChangeCode(code: string, apc?: string): Email {
    const title = "Confirm your new email";
    const p = ["Enter this code to confirm this address as your new EscrowShield email. It expires in 15 minutes."];
    return { subject: `${code} confirms your new email`, html: layout({ title, paragraphs: p, code, antiPhishingCode: apc }), text: text(title, p, [`Code: ${code}`], apc) };
  },
  emailChangeAlert(newEmail: string, apc?: string): Email {
    const title = "Email change requested";
    const p = [`Someone asked to change your account email to ${newEmail}.`, "If this wasn't you, change your password now and contact support."];
    return { subject: "Email change requested on your account", html: layout({ title, paragraphs: p, antiPhishingCode: apc }), text: text(title, p, [], apc) };
  },
  accountLocked(minutes: number, apc?: string): Email {
    const title = "Sign-in temporarily locked";
    const p = [`After several failed sign-in attempts, your account is locked for ${minutes} minutes.`, "If this wasn't you, consider resetting your password."];
    return { subject: "Your account sign-in was locked", html: layout({ title, paragraphs: p, antiPhishingCode: apc }), text: text(title, p, [], apc) };
  },
  kycReceived(apc?: string): Email {
    const title = "We received your documents";
    const p = ["Thanks for submitting your identity documents. Our team reviews every submission by hand, and we'll email you as soon as it's done."];
    return { subject: "Your identity documents were received", html: layout({ title, paragraphs: p, antiPhishingCode: apc }), text: text(title, p, [], apc) };
  },
  kycApproved(url: string, apc?: string): Email {
    const title = "You're verified";
    const p = ["Your identity has been verified. You can now create, accept, pay for and get paid for transactions."];
    return {
      subject: "Your identity is verified",
      html: layout({ title, paragraphs: p, button: { label: "Start a transaction", url }, antiPhishingCode: apc }),
      text: text(title, p, [`Start: ${url}`], apc),
    };
  },
  kycRejected(reason: string, url: string, apc?: string): Email {
    const title = "Your verification needs another look";
    const p = ["We couldn't verify your identity from the documents you sent.", `Reason: ${reason}`, "You can fix this and resubmit from your dashboard."];
    return {
      subject: "Action needed: resubmit your identity documents",
      html: layout({ title, paragraphs: p, button: { label: "Resubmit documents", url }, antiPhishingCode: apc }),
      text: text(title, p, [`Resubmit: ${url}`], apc),
    };
  },
  txUpdate(title: string, body: string, url: string, apc?: string): Email {
    const p = [body];
    return {
      subject: title,
      html: layout({ title, paragraphs: p, button: { label: "Open transaction", url }, antiPhishingCode: apc }),
      text: text(title, p, [`Open: ${url}`], apc),
    };
  },
  dealInvite(o: { from: string; title: string; role: "buyer" | "seller"; price: string; message?: string; url: string }): Email {
    const title = `${o.from} invited you to an escrow deal`;
    const p = [
      `@${o.from} wants you to be the ${o.role} in "${o.title}" for ${o.price}, protected by EscrowShield.`,
      ...(o.message ? [`Their message: "${o.message}"`] : []),
      "Open the invite to review the terms. You can accept, propose changes or decline. New to EscrowShield? You can sign up from the link.",
      "The invite expires in 7 days.",
    ];
    return {
      subject: `${o.from} invited you to an escrow deal: ${o.title}`,
      html: layout({ title, paragraphs: p, button: { label: "Review the deal", url: o.url } }),
      text: text(title, p, [`Review: ${o.url}`]),
    };
  },
  adminInvite(url: string): Email {
    const title = "You've been invited as an EscrowShield admin";
    const p = ["Set a password to activate your admin account. The link expires in 48 hours."];
    return { subject: "Your EscrowShield admin invite", html: layout({ title, paragraphs: p, button: { label: "Activate admin account", url } }), text: text(title, p, [`Activate: ${url}`]) };
  },
};
