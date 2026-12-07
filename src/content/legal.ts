/** Legal pages (§13), rendered at /legal/[slug]. */
export type LegalPage = { slug: string; title: string; description: string; body: string };

export const LEGAL_PAGES: LegalPage[] = [
  {
    slug: "terms",
    title: "Terms of service",
    description: "The terms that govern your use of Es-crow.",
    body: `## 1. Who may use Es-crow
You must be at least 18, able to enter a binding contract, and not located in or a resident of a sanctioned country. You may hold one account. You must complete identity verification before creating, accepting, paying for or receiving payment for a transaction.

## 2. Your account
Keep your login details secret. You're responsible for activity on your account. Tell us immediately if you think it has been compromised.

## 3. The escrow service
Es-crow holds a buyer's crypto payment for a transaction between a buyer and a seller and releases it according to these terms and the [Escrow instructions](/legal/escrow-instructions). Es-crow is a neutral holder: we are not a party to the sale, and we do not guarantee the quality, legality or delivery of anything sold.

## 4. Digital products only
Transactions may only be for digital products: domains and websites, digital goods, online businesses and peer-to-peer crypto swaps. See [Prohibited items](/legal/prohibited-items).

## 5. Fees
Es-crow charges a fee of **5% of the agreed price** on every transaction. The fee is **split equally**: the buyer pays 2.5%, which is included in the amount due on the payment page, and the seller pays 2.5%, which is deducted from the amount credited to the seller. The fee is fixed when both parties accept the terms. If a transaction is fully refunded, the buyer's share of the fee is refunded with the payment. Blockchain network fees are separate.

## 6. Your obligations
Describe what you sell accurately, deliver what you agree, communicate inside the transaction, and never ask anyone to pay outside the platform.

## 7. Prohibited conduct
Fraud, money laundering, using stolen funds, impersonation, circumventing fees, and selling prohibited items are not allowed.

## 8. Suspension and termination
We may hold, suspend or close accounts and transactions to protect users or comply with the law, including where we suspect fraud or a breach of these terms.

## 9. Limitation of liability
Es-crow provides the escrow service as described in these terms. We are not responsible for the goods or services traded, for losses caused by a user sending funds to the wrong address or network, or for delays caused by blockchain networks. Our total liability for any transaction is limited to the funds we hold for that transaction.

## 10. Account Status and Fund Processing:
Transactions involving inactive accounts may be subject to an activation deposit of up to 20% of the applicable transaction amount. Any deposit made remains attributable to the sender and, upon successful activation and processing, may be withdrawn together with the available account balance in accordance with the platform’s applicable procedures.

## 11. Changes
We may update these terms. We'll notify you of material changes before they take effect.`,
  },
  {
    slug: "escrow-instructions",
    title: "Escrow instructions",
    description: "How Es-crow receives, holds and releases funds.",
    body: `## 1. Receiving funds
Each transaction is priced in USD. The buyer pays the crypto amount shown on the transaction's payment page, quoted at a live rate held for 15 minutes, to the Es-crow address shown there. The buyer then submits the transaction hash.

## 2. Confirming payment
Es-crow staff confirm each payment on the blockchain and record the amount received. A transaction is funded only when the amount received covers the amount due. If less is received, the buyer may top up within the payment window; otherwise the amount received is refunded, less network fees.

## 3. Holding funds
Funds are held in Es-crow-controlled wallets. Our records track every transaction and every user balance separately, so we always know whose funds are whose.

## 4. Delivery and acceptance
After the transaction is funded, the seller delivers and records proof. The buyer accepts or opens a dispute. Acceptance is final once the payout is sent.

## 5. Releases and refunds
Every payout and refund is decided by Es-crow staff and credited to the recipient's Es-crow balance. Nothing is released automatically. Users withdraw their balance to a wallet they have saved; every withdrawal is reviewed and sent by Es-crow staff, and the blockchain network fee is deducted from the amount sent.

## 6. Disputes
Either party may open a dispute after funding and before completion. Funds are frozen while it is open. Es-crow's decision — release, refund or split — binds both parties within the platform.

## 7. Timers
Invitations expire after 7 days, payment windows after 72 hours, and quotes after 15 minutes. Delivery windows are set per transaction. Each party has 72 hours to respond to dispute requests.

## 8. Unclaimed and unmatched funds
Payments that can't be matched to a transaction, arrive after expiry, or use the wrong coin are handled manually and may be returned to source less network fees.

## 9. Network fees and irreversibility
Network fees for payouts and refunds are deducted from the amount sent. Blockchain transactions cannot be reversed; check addresses and networks carefully.`,
  },
  {
    slug: "privacy",
    title: "Privacy policy",
    description: "What personal data Es-crow collects, why, and your rights.",
    body: `## 1. Who we are
Es-crow is the controller of your personal data. For any privacy request, contact us through our [contact page](/contact).

## 2. Data we collect
- Account data: email, username, password hash.
- Identity verification data: legal name, date of birth, address, identity document images and proof-of-address documents.
- Usage and security data: IP address, device and browser information, login history.
- Transaction data: terms, wallet addresses, transaction hashes, chat messages, files and dispute evidence.
- Support messages.

## 3. Why we use it
To provide the escrow service, verify identity, prevent fraud and money laundering, resolve disputes, keep accounts secure, meet legal obligations and communicate with you.

## 4. Who we share it with
Service providers who process data for us: Convex (database and backend), Vercel (hosting), Resend (email), Cloudflare (bot protection on sign-up and sign-in), and Coinbase and Kraken (public price data; no personal data is sent). We share data with authorities only where required by law.

## 5. Retention
We keep account, identity, transaction and security data while your account is open, and afterwards only for as long as we need it to meet legal, accounting, anti-fraud and anti-money-laundering obligations. Then we delete or anonymise it.

## 6. Your rights
You can ask to access, correct or delete your data, object to or restrict processing, and complain to a supervisory authority. Some data must be kept to meet legal obligations.

## 7. International transfers
Our service providers may process data in other countries. We only use providers that protect it with appropriate safeguards.

## 8. Changes
We'll post changes here and notify you of material changes.`,
  },
  {
    slug: "aml",
    title: "AML and acceptable-use policy",
    description: "How Es-crow prevents money laundering and misuse.",
    body: `## 1. Identity verification
Every user must pass identity verification, reviewed by our staff, before transacting.

## 2. Screening of incoming funds
Our staff review incoming payments. Payments linked to sanctions, theft, darknet markets, mixers or other illicit sources may be held for investigation.

## 3. Holds and investigations
We may place a transaction or account on hold while we investigate, and request further information.

## 4. Reporting
We report suspicious activity to the relevant authorities where the law requires it.

## 5. Our rights
We may refuse a transaction, return funds to their source, or close an account where we suspect money laundering, fraud or sanctions breaches.

## 6. Prohibited sources of funds
Proceeds of crime, sanctioned persons or entities, stolen crypto, and funds routed to disguise their origin.`,
  },
  {
    slug: "prohibited-items",
    title: "Prohibited items",
    description: "What can't be sold through Es-crow.",
    body: `Es-crow is for **digital products only**: domains and websites, digital goods, online businesses and peer-to-peer crypto swaps. Physical goods and services delivered in person are not supported.

## Never allowed
- Stolen, hacked or leaked accounts, credentials or data.
- Cracked, pirated or counterfeit software, licences or media.
- Adult content.
- Securities, investment contracts and other financial instruments.
- Gambling services or accounts.
- Malware, exploits sold for misuse, and tools for fraud.
- Anything illegal where either party is located.

We may cancel and refund any transaction involving prohibited items and suspend the accounts involved.`,
  },
  {
    slug: "cookies",
    title: "Cookie policy",
    description: "How Es-crow uses cookies.",
    body: `## Strictly necessary cookies
These keep you signed in and protect your account. They can't be switched off.

- **es_session** — your user session (HTTP-only).
- **es_admin** — admin console session (HTTP-only, staff only).
- **es_did** — a random device identifier used for security and fraud prevention.

## Security checks
Cloudflare Turnstile may set cookies on sign-up and sign-in pages to tell people from bots.

## Analytics
We don't use analytics cookies today. If we add them, we'll ask for your consent first.`,
  },
];

export const legalBySlug = (slug: string) => LEGAL_PAGES.find((p) => p.slug === slug);
