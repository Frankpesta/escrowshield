/**
 * Help-centre and use-case FAQ seed content (CMS, editable later in admin › Content).
 * Bodies use a small Markdown subset: "## " headings, "- " bullets, "1. " steps, **bold**, [links](/path).
 */

export const HELP_CATEGORIES: { slug: string; title: string; body: string }[] = [
  { slug: "getting-started", title: "Getting started", body: "Create your account and set up your first deal." },
  { slug: "identity-verification", title: "Identity verification", body: "Why we verify every trader and what you'll need." },
  { slug: "paying", title: "Paying", body: "Live quotes, sending crypto and confirming your payment." },
  { slug: "delivering", title: "Delivering", body: "How sellers hand over digital products and add proof." },
  { slug: "accepting-and-disputes", title: "Accepting and disputes", body: "Checking a delivery, accepting it, or raising an issue." },
  { slug: "payouts-and-refunds", title: "Payouts and refunds", body: "When and how money leaves escrow." },
  { slug: "wallets-and-networks", title: "Wallets and networks", body: "Choosing the right coin and network, and saving wallets." },
  { slug: "account-and-security", title: "Account and security", body: "Passwords, sign-in protection and spotting fakes." },
  { slug: "fees", title: "Fees", body: "What EscrowShield charges and who pays." },
];

type Article = { category: string; slug: string; title: string; seoDescription: string; body: string };

export const HELP_ARTICLES: Article[] = [
  {
    category: "getting-started",
    slug: "how-a-deal-works",
    title: "How an EscrowShield deal works",
    seoDescription: "The five steps of an EscrowShield transaction, from agreeing terms to the seller being paid.",
    body: `EscrowShield sits between a buyer and a seller who don't know each other. The buyer's crypto is held by us until the seller has delivered what was agreed.

## The five steps

1. **Agree the terms.** Either side creates the transaction: what's being sold, the price in USD, the crypto used to pay and who pays the fee. The other side accepts or proposes changes.
2. **The buyer pays EscrowShield.** The buyer sends the quoted crypto amount to the address shown on the transaction's payment page, then confirms with the transaction hash. Our team checks the payment on the blockchain.
3. **The seller delivers.** Once the payment is confirmed, the seller hands over the product and adds proof on the transaction page.
4. **The buyer accepts.** The buyer checks the delivery. If it's right, they accept. If not, they open a dispute and the funds stay locked.
5. **The seller is paid.** A member of our team reviews the deal and sends the payout to the wallet the seller locked in at the start.

Every payout and refund is sent by a person, never automatically.`,
  },
  {
    category: "getting-started",
    slug: "create-your-account",
    title: "Creating your account",
    seoDescription: "Sign up, verify your email and complete identity verification before your first deal.",
    body: `You need three things before you can trade:

1. **An account.** Sign up with your email, a username and a strong password.
2. **A verified email.** We send a 6-digit code to your inbox. It expires after 15 minutes.
3. **Identity verification.** Upload a government ID and a proof of address. Our team reviews it by hand.

Your username is shown to the people you trade with. Your email and identity documents are never shown to anyone else.

## Can I browse before verifying?

Yes. You can sign in and look around your dashboard straight away. Creating, accepting, paying for or being paid for a transaction needs an approved verification.`,
  },
  {
    category: "identity-verification",
    slug: "why-we-verify",
    title: "Why we verify every trader",
    seoDescription: "EscrowShield checks the identity of every buyer and seller to keep deals safe.",
    body: `Escrow only works if both sides can trust the platform holding the money. Verifying every trader helps us:

- keep scammers and stolen funds off the platform;
- resolve disputes fairly, knowing who is on each side;
- meet our legal obligations as a business that holds customer funds.

A real person on our team reviews every submission. We'll email you when your verification is approved, or tell you exactly what to fix if it isn't.`,
  },
  {
    category: "identity-verification",
    slug: "documents-we-accept",
    title: "Documents we accept",
    seoDescription: "Which identity and proof-of-address documents EscrowShield accepts for verification.",
    body: `## Government ID

- Passport (photo page), **or**
- National identity card (front and back), **or**
- Driver's licence (front and back).

The document must be valid, in colour, with all four corners visible and the text readable.

## Proof of address

A document dated within the last 3 months that shows your full name and address, such as:

- a utility bill (electricity, water, gas, internet);
- a bank or card statement;
- an official government letter.

Screenshots of mobile banking apps and documents with your name or address cropped out can't be accepted.

## Tips for a fast review

- Use good lighting and avoid glare.
- Make sure the name matches across both documents.
- Upload JPG, PNG or PDF files up to 20 MB each.`,
  },
  {
    category: "paying",
    slug: "paying-for-a-transaction",
    title: "Paying for a transaction",
    seoDescription: "How buyers pay into escrow with crypto and confirm the payment.",
    body: `When both sides accept the terms, the transaction moves to **Awaiting payment** and the buyer sees the payment page.

1. Open the transaction in your dashboard and go to the payment section.
2. Check the **coin and network** shown. Only send that exact coin on that exact network.
3. Send the quoted amount to the address shown. Copy it with the copy button, never by retyping it.
4. Click **I've paid** and paste your transaction hash.

Our team then checks the payment on the blockchain. When it's confirmed, the transaction moves to **Payment secured** and the seller is told to deliver.

**Never pay to an address you received by email or chat.** EscrowShield addresses are only ever shown on your transaction page.`,
  },
  {
    category: "paying",
    slug: "live-quotes",
    title: "Prices in USD and live crypto quotes",
    seoDescription: "Deals are priced in USD; the crypto amount comes from a live quote that refreshes every 15 minutes.",
    body: `Every deal is priced in US dollars so both sides agree a clear value. When the buyer pays, we convert that USD amount into the chosen crypto at the live market rate.

- The payment page shows a **quote valid for 15 minutes**, with a countdown.
- If the quote expires before you send, it refreshes automatically at the new rate.
- Once you click **I've paid**, your quote is locked.

## What if I pay after the quote expired?

Our team credits what actually arrived. If it covers the amount due, the deal goes ahead. If it's short, you'll be asked to top up the difference.

## Does the seller get dollars?

No. The seller receives the crypto the buyer paid, less fees, when the deal completes.`,
  },
  {
    category: "delivering",
    slug: "delivering-a-digital-product",
    title: "Delivering a digital product",
    seoDescription: "How sellers deliver and add proof once the buyer's payment is secured.",
    body: `Only deliver once your transaction says **Payment secured**. Check this in your own dashboard: never trust a screenshot or an email.

## How to deliver

1. Hand over the product the way you agreed: transfer the domain, send the licence key, share the files or hand over the account.
2. On the transaction page, choose **Mark as delivered** and add proof: a transfer confirmation, files, a screenshot of the push, or notes the buyer needs.
3. The buyer is notified and checks the delivery.

Keep a record of everything you send. If there's a disagreement, clear proof is what our team looks at first.`,
  },
  {
    category: "delivering",
    slug: "domain-and-website-transfers",
    title: "Transferring domains and websites",
    seoDescription: "Best practice for transferring domains, hosting and website assets through escrow.",
    body: `## Domains

- Agree in the terms whether the domain moves by **registrar push** (same registrar) or **transfer** (different registrar, using an auth code).
- After pushing or sending the auth code, upload a screenshot of the confirmation as proof.
- Remember that some registrars lock transfers for 60 days after a change of ownership details.

## Websites and online businesses

List every asset in the terms: domain, hosting, code repository, admin logins, social accounts, email lists and any revenue accounts. Deliver them one by one and tick them off in your notes so the buyer can check each item.`,
  },
  {
    category: "accepting-and-disputes",
    slug: "accepting-a-delivery",
    title: "Accepting a delivery",
    seoDescription: "How buyers check a delivery and accept it so the seller can be paid.",
    body: `When the seller marks the deal delivered, check everything against the agreed terms:

- Can you log in, open or use what you bought?
- Is ownership fully in your name (for domains and accounts)?
- Does it match the description?

If everything is right, click **Accept delivery**. The deal moves to our release queue and a member of our team sends the payout.

**Acceptance is final.** Once you accept and the payout is sent, it can't be reversed. If anything is wrong, open a dispute instead.`,
  },
  {
    category: "accepting-and-disputes",
    slug: "opening-a-dispute",
    title: "Opening a dispute",
    seoDescription: "When and how to open a dispute, what evidence helps, and what happens next.",
    body: `You can open a dispute any time after payment is secured and before the deal is completed. While a dispute is open, the funds stay locked.

## What helps

- Screenshots and files showing what you received.
- The relevant messages from the transaction chat (keep all communication there).
- For crypto swaps, the transaction hash of what was sent or not sent.

## What happens next

Both sides can add evidence and reply. Each side has 72 hours to respond to a request. Our team then decides to release the payment to the seller, refund the buyer, or split it, and explains the reason to both of you. See [How disputes work](/disputes) for the full process.`,
  },
  {
    category: "payouts-and-refunds",
    slug: "when-will-i-be-paid",
    title: "When will I be paid?",
    seoDescription: "How and when sellers receive payouts after a buyer accepts.",
    body: `After the buyer accepts, the transaction joins our release queue. A member of our team checks the payment, the delivery record and the chat, then sends your payout. Releases are reviewed [REVIEW TIME].

You'll get an email and a notification with the **transaction hash** as soon as the payout is sent, so you can follow it on the blockchain.

## Where does the payout go?

To the payout address you locked into this transaction when you accepted the terms. It can't be changed during the deal, which protects you if your account is ever compromised.`,
  },
  {
    category: "payouts-and-refunds",
    slug: "refunds",
    title: "Refunds",
    seoDescription: "When buyers are refunded and where refunds are sent.",
    body: `Buyers are refunded when:

- the seller doesn't deliver within the delivery window and you cancel;
- both sides agree to cancel after payment;
- a dispute is decided in your favour (fully or as part of a split);
- you paid more than the amount due (the extra is returned).

Refunds go to the refund address you locked in when you accepted the terms. Network fees for sending the refund are deducted from the amount sent.`,
  },
  {
    category: "wallets-and-networks",
    slug: "choosing-the-right-network",
    title: "Choosing the right coin and network",
    seoDescription: "Why the network matters when sending crypto, and what happens if you use the wrong one.",
    body: `The same coin can exist on several blockchains. USDT, for example, exists on Tron (TRC20), BNB Smart Chain (BEP20) and Ethereum (ERC20). **They are not interchangeable.**

- Always send the exact coin on the exact network shown on your payment page.
- Make sure your wallet or exchange withdraws on that network.
- Payouts and refunds also go out on the deal's network, so your payout or refund address must be on it too.

Coins sent on the wrong network may be lost and can't be credited automatically. If it happens, contact support straight away with the transaction hash.`,
  },
  {
    category: "wallets-and-networks",
    slug: "payout-wallets",
    title: "Saving payout wallets",
    seoDescription: "Save your wallet addresses once and pick them when you accept terms.",
    body: `In **Payout wallets** you can save addresses for each coin and network with a label like "Ledger – USDT TRC20". When you accept a deal's terms, pick a saved wallet instead of pasting an address.

- Each address is checked against the network's address format when you save it.
- Wallets are usable as soon as they're saved.
- Removing a saved wallet doesn't affect transactions where it's already locked in.`,
  },
  {
    category: "account-and-security",
    slug: "keeping-your-account-safe",
    title: "Keeping your account safe",
    seoDescription: "Practical steps to protect your EscrowShield account.",
    body: `- Use a long, unique password that you don't use anywhere else. A password manager helps.
- Always check you're on the real EscrowShield domain before you sign in.
- Set an **anti-phishing code** in Settings › Security. It appears in every email we send, so a fake email won't have it.
- Review your login history in Settings › Security and change your password if you see anything you don't recognise.

After several wrong passwords your sign-in is locked for a while and we email you.`,
  },
  {
    category: "account-and-security",
    slug: "spotting-fake-escrow-sites",
    title: "Spotting fake escrow sites and emails",
    seoDescription: "How scammers impersonate escrow services and how to stay safe.",
    body: `Scammers often send buyers to a fake escrow site that looks real, then keep the money.

- **Check the address bar.** Bookmark our real site and always start from your bookmark.
- **Payment details only live in your dashboard.** We never email deposit addresses.
- **Check your anti-phishing code** in every email that claims to be from us.
- **Never trust screenshots** of "payment secured". Look at the transaction in your own dashboard.

If someone asks you to pay outside your transaction page, it's a scam. [Report it to us](/contact).`,
  },
  {
    category: "fees",
    slug: "how-fees-work",
    title: "How fees are calculated",
    seoDescription: "EscrowShield's percentage fee, the minimum fee and who pays.",
    body: `EscrowShield charges one percentage fee based on the deal's USD price, with a minimum fee per deal. The current rates are on the [Fees page](/fees), and the calculator shows the exact fee before you start.

When you create a deal you choose who pays:

- **The buyer** — added to what the buyer pays.
- **The seller** — taken from what the seller receives.
- **Half each.**

The fee is fixed when both sides accept the terms. Rate changes never affect a deal that's already agreed.`,
  },
  {
    category: "fees",
    slug: "network-fees",
    title: "Network fees",
    seoDescription: "Blockchain network fees on payments, payouts and refunds.",
    body: `Blockchains charge a fee to move crypto, paid to the network rather than to us.

- **When you pay**, your wallet or exchange charges its own network fee. Make sure the amount that arrives is at least the amount due.
- **When we send a payout or refund**, the network fee is deducted from the amount sent. You'll see it on the transaction once it's sent.

Network fees vary by chain: they're usually lowest on Tron and BNB Smart Chain and higher on Bitcoin and Ethereum.`,
  },
];

/** Use-case page FAQs (kind "usecase_faq", category = page slug). */
export const USECASE_FAQ: { category: string; slug: string; title: string; body: string }[] = [
  { category: "domains", slug: "domains-push-or-transfer", title: "Should the domain be pushed or transferred?", body: "If buyer and seller use the same registrar, an account-to-account push is fastest. Otherwise the seller unlocks the domain and sends the auth code so the buyer can transfer it in. Agree which one in the terms." },
  { category: "domains", slug: "domains-when-paid", title: "When does the seller get paid?", body: "After the buyer confirms the domain is in their account and accepts the delivery. Our team then reviews and sends the payout." },
  { category: "domains", slug: "domains-transfer-lock", title: "What if the registrar locks the transfer?", body: "Some registrars block transfers for up to 60 days after contact details change. Agree in the terms how long delivery may take; the delivery window protects the buyer if it never arrives." },
  { category: "domains", slug: "domains-website-included", title: "Can a website be included with the domain?", body: "Yes. List everything included (hosting, files, content, logins) in the terms so the buyer can check each item before accepting." },
  { category: "domains", slug: "domains-dispute", title: "What if the domain never arrives?", body: "Don't accept. If the delivery window passes, you can cancel for a refund, or open a dispute with the details at any time after payment." },
  { category: "digital-goods", slug: "dg-what-counts", title: "What counts as a digital good?", body: "Software licences, game keys, templates, design files, courses, e-books, plugins and other products delivered as files, keys or access. Anything stolen, cracked or pirated is prohibited." },
  { category: "digital-goods", slug: "dg-check-keys", title: "How do I check a licence key before accepting?", body: "Activate or redeem it right away and check it shows as yours. If it fails, don't accept: open a dispute with a screenshot of the error." },
  { category: "digital-goods", slug: "dg-files", title: "Can I deliver large files?", body: "You can upload files up to 20 MB each as proof. For larger files, share a download link in your delivery notes and keep the link active until the buyer accepts." },
  { category: "digital-goods", slug: "dg-revoked", title: "What if access is revoked after I accept?", body: "Acceptance is final once the payout is sent, so test everything properly first. If access is revoked before the payout, open a dispute immediately." },
  { category: "digital-goods", slug: "dg-bulk", title: "Can I sell many keys in one deal?", body: "Yes. Describe the quantity and format in the terms. The buyer accepts once they have checked them all." },
  { category: "online-businesses", slug: "ob-what-included", title: "What should the terms include?", body: "Every asset: domain, hosting, code, admin and social accounts, email lists, supplier contacts, revenue accounts and any handover support period. Attach recent revenue proof." },
  { category: "online-businesses", slug: "ob-verify-revenue", title: "How can the buyer check revenue claims?", body: "Ask for read-only access or screen-shared views of analytics and payment dashboards before agreeing. Escrow protects the payment, not the business's performance, so do your checks first." },
  { category: "online-businesses", slug: "ob-handover-time", title: "How long can the handover take?", body: "Set a delivery window that fits the handover, for example 14 days. The buyer accepts once every listed asset has been transferred." },
  { category: "online-businesses", slug: "ob-large-deals", title: "Are there limits on deal size?", body: "Limits depend on the asset and on both accounts' tiers. Limits rise as you complete deals. Contact us for larger deals." },
  { category: "online-businesses", slug: "ob-partial", title: "What if only part of the business is handed over?", body: "Don't accept. Open a dispute listing what's missing. Our team can release, refund or split the payment based on what was delivered." },
  { category: "crypto-swaps", slug: "swap-how", title: "How does a P2P crypto swap work?", body: "The buyer pays coin B into escrow. Once it's secured, the seller sends coin A directly to the buyer's wallet and adds the transaction hash as proof. The buyer accepts when coin A arrives, and the seller receives coin B." },
  { category: "crypto-swaps", slug: "swap-proof", title: "What proof does the seller provide?", body: "The on-chain transaction hash of the coin sent to the buyer's agreed wallet. Anyone can check it on a block explorer, which makes disputes quick to resolve." },
  { category: "crypto-swaps", slug: "swap-rate", title: "Who sets the exchange rate?", body: "Both sides agree the amount of coin A and the USD price in the terms. EscrowShield doesn't set or guarantee exchange rates." },
  { category: "crypto-swaps", slug: "swap-wrong-wallet", title: "What if coin A is sent to the wrong wallet?", body: "The receiving wallet for coin A is part of the agreed terms. Funds sent elsewhere don't count as delivery, so the buyer shouldn't accept." },
  { category: "crypto-swaps", slug: "swap-never-sent", title: "What if the seller never sends?", body: "If the delivery window passes without delivery, the buyer can cancel and is refunded. The buyer's coin is never released without acceptance or a dispute decision." },
];
