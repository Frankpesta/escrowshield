import { ArrowLeftRight, Building2, Globe, PackageOpen, type LucideIcon } from "lucide-react";

export type UseCase = {
  slug: string;
  category: "domains" | "digital_goods" | "online_business" | "crypto_swap";
  name: string;
  tagline: string;
  icon: LucideIcon;
  seoTitle: string;
  seoDescription: string;
  h1: string;
  sub: string;
  steps: { title: string; body: string }[];
  terms: string[];
  delivery: { title: string; body: string }[];
  scams: { scam: string; protection: string }[];
  example: { title: string; body: string };
};

export const USE_CASE_PAGES: UseCase[] = [
  {
    slug: "domains",
    category: "domains",
    name: "Domains & websites",
    tagline: "Transfer the domain first. Get paid when it lands.",
    icon: Globe,
    seoTitle: "Domain escrow with crypto — buy and sell domains safely",
    seoDescription:
      "Buy or sell a domain name or website with crypto through escrow. The seller transfers the domain first; payment is released only after the buyer has it.",
    h1: "Buy or sell a domain safely with crypto.",
    sub: "The buyer's crypto is locked before the transfer starts. The seller is paid only when the domain is in the buyer's account.",
    steps: [
      { title: "Agree the terms", body: "Domain name, price in USD, transfer method (push or auth code) and anything else included, such as the website." },
      { title: "Buyer pays into escrow", body: "The buyer pays the live crypto quote. Our team confirms the payment before the seller is told to transfer." },
      { title: "Seller transfers the domain", body: "Push it to the buyer's registrar account or send the auth code, then add a screenshot of the confirmation." },
      { title: "Buyer confirms ownership", body: "The buyer checks the domain shows in their account with their details, then accepts." },
      { title: "Seller is paid", body: "Our team reviews the deal and sends the payout to the seller's locked wallet." },
    ],
    terms: [
      "The exact domain name(s), including the extension",
      "Current registrar and transfer method (account push or auth-code transfer)",
      "Whether a website, hosting, content or email accounts are included",
      "Any renewal or premium fees, and who pays them",
      "How long the transfer may take (some registrars add a 60-day lock)",
    ],
    delivery: [
      { title: "For the seller", body: "Unlock the domain and disable privacy if needed for the transfer. Push or send the auth code only after the transaction says Payment secured." },
      { title: "For the buyer", body: "Check WHOIS or your registrar dashboard shows you as the owner, and that DNS and any included site work. Then accept." },
    ],
    scams: [
      { scam: "The seller takes payment and never transfers the domain.", protection: "The seller only gets paid after you confirm the domain is in your account." },
      { scam: "A domain is transferred, then pulled back with a chargeback.", protection: "Crypto payments can't be charged back, and the seller's payout is final once released." },
      { scam: "A fake 'escrow' site sends you its own payment address.", protection: "Payment details only ever appear inside your EscrowShield dashboard." },
    ],
    example: { title: "Example", body: "A $4,000 .com domain paid in USDT on Tron, with the fee split 50/50. The seller pushes the domain; the buyer accepts the next day." },
  },
  {
    slug: "digital-goods",
    category: "digital_goods",
    name: "Digital goods",
    tagline: "Licence keys and files, delivered and verified.",
    icon: PackageOpen,
    seoTitle: "Escrow for digital goods — software, licences and files paid in crypto",
    seoDescription:
      "Sell software licences, keys, templates, courses and files for crypto through escrow. Buyers check the product before the seller is paid.",
    h1: "Sell digital goods for crypto, without the risk.",
    sub: "Licence keys, software, templates, courses and files. The buyer checks what they got before a single coin moves to the seller.",
    steps: [
      { title: "Agree the terms", body: "What's being sold, quantity, format, price in USD and how it will be delivered." },
      { title: "Buyer pays into escrow", body: "The buyer pays the live crypto quote and our team confirms the payment." },
      { title: "Seller delivers", body: "Send the keys, files or access, and add them (or a download link) as proof on the transaction." },
      { title: "Buyer checks and accepts", body: "Activate the keys or open the files. If everything works, accept." },
      { title: "Seller is paid", body: "Our team reviews the deal and sends the payout to the seller's locked wallet." },
    ],
    terms: [
      "Product name, edition or version, and quantity",
      "Licence type (personal, commercial, lifetime, subscription length)",
      "Delivery format: keys, files, download link or account access",
      "Region or platform restrictions, if any",
      "Any support or updates included after delivery",
    ],
    delivery: [
      { title: "For the seller", body: "Deliver through the transaction page so there's a record. For large files, share a download link and keep it live until the buyer accepts." },
      { title: "For the buyer", body: "Redeem keys and open files straight away. Don't accept until you've checked everything works as described." },
    ],
    scams: [
      { scam: "Keys that were already used, or revoked after payment.", protection: "You check the keys before accepting; problems go to a dispute and the funds stay locked." },
      { scam: "Files that don't match the description.", protection: "The terms record exactly what was promised, and you only accept once you've checked." },
      { scam: "A buyer who claims the product never arrived.", protection: "Delivery proof is recorded on the transaction, so our team can see what was sent." },
    ],
    example: { title: "Example", body: "Ten software licence keys for $600, paid in USDC on Ethereum, with the buyer paying the fee." },
  },
  {
    slug: "online-businesses",
    category: "online_business",
    name: "Online businesses",
    tagline: "Hand over the site, accounts and revenue, safely.",
    icon: Building2,
    seoTitle: "Buy or sell an online business with crypto escrow",
    seoDescription:
      "Escrow for buying and selling websites, SaaS, e-commerce stores and online businesses paid in crypto. Every asset is handed over before the seller is paid.",
    h1: "Buy or sell an online business, paid in crypto.",
    sub: "Websites, SaaS products, stores and social accounts. Every listed asset is handed over before the seller receives a coin.",
    steps: [
      { title: "Agree the terms", body: "List every asset being sold, the price in USD and the handover period." },
      { title: "Buyer pays into escrow", body: "The buyer pays the live crypto quote and our team confirms the payment." },
      { title: "Seller hands over the assets", body: "Domain, hosting, code, admin and social accounts, lists and revenue accounts, one by one, with proof." },
      { title: "Buyer checks everything", body: "Log in to each asset and confirm it's fully in your control, then accept." },
      { title: "Seller is paid", body: "Our team reviews the deal and sends the payout to the seller's locked wallet." },
    ],
    terms: [
      "Every asset: domain, hosting, code repository, admin logins, social accounts, email lists",
      "Revenue accounts and how they will be transferred",
      "Stock, suppliers or contracts included",
      "The handover period and any post-sale support",
      "Recent revenue and traffic figures the buyer relied on",
    ],
    delivery: [
      { title: "For the seller", body: "Work through the asset list in order and note each one as handed over in the transaction chat, with screenshots." },
      { title: "For the buyer", body: "Change passwords and recovery details on every account as soon as it's yours. Accept only when the whole list is done." },
    ],
    scams: [
      { scam: "Inflated revenue or traffic figures.", protection: "Do your checks before agreeing. Recording the figures in the terms helps if there's a dispute." },
      { scam: "Accounts taken back after the sale.", protection: "Accept only after you've changed every password and recovery email." },
      { scam: "Partial handovers that never finish.", protection: "The seller isn't paid until you accept, and a dispute can split the payment by what was delivered." },
    ],
    example: { title: "Example", body: "A content site with its domain, hosting and newsletter for $18,000, paid in USDT on BNB Smart Chain with a 14-day handover." },
  },
  {
    slug: "crypto-swaps",
    category: "crypto_swap",
    name: "P2P crypto swaps",
    tagline: "Swap coins with a stranger without going first.",
    icon: ArrowLeftRight,
    seoTitle: "P2P crypto swap escrow — swap coins safely with anyone",
    seoDescription:
      "Swap one cryptocurrency for another with someone you don't know. The buyer's coins sit in escrow until the seller's coins arrive on-chain.",
    h1: "Swap crypto with a stranger. Neither of you goes first.",
    sub: "The buyer's coins wait in escrow. The seller sends theirs directly on-chain. Escrow releases only when the buyer has received them.",
    steps: [
      { title: "Agree the swap", body: "Which coin and network the seller sends, how much, the buyer's receiving wallet, and the USD price the buyer pays." },
      { title: "Buyer pays into escrow", body: "The buyer pays the live crypto quote in the payment coin. Our team confirms it." },
      { title: "Seller sends on-chain", body: "The seller sends the agreed coin to the buyer's agreed wallet and adds the transaction hash as proof." },
      { title: "Buyer confirms receipt", body: "The buyer checks the coins arrived in full, then accepts." },
      { title: "Seller is paid", body: "Our team checks both sides on the blockchain and sends the payout to the seller's locked wallet." },
    ],
    terms: [
      "The coin and network the seller will send (e.g. BTC on Bitcoin)",
      "The exact amount to be sent",
      "The buyer's receiving wallet address for that coin",
      "The USD price the buyer pays into escrow, and the payment coin",
      "How long the seller has to send",
    ],
    delivery: [
      { title: "For the seller", body: "Send only after the transaction says Payment secured. Send from your own wallet to the agreed address and add the transaction hash." },
      { title: "For the buyer", body: "Check the hash on a block explorer and confirm the full amount reached your wallet before accepting." },
    ],
    scams: [
      { scam: "\"You send first and I'll send right after.\"", protection: "Nobody goes first: the buyer's coins are already locked in escrow." },
      { scam: "Fake transaction hashes or screenshots.", protection: "Every hash is checkable on a public block explorer, and you only accept once the coins are in your wallet." },
      { scam: "Coins sent to a different address.", protection: "The receiving wallet is fixed in the terms. Coins sent anywhere else don't count as delivery." },
    ],
    example: { title: "Example", body: "0.05 BTC sent by the seller, in exchange for a $3,050 payment in USDT on Tron held in escrow." },
  },
];

export const findUseCase = (slug: string) => USE_CASE_PAGES.find((u) => u.slug === slug);
