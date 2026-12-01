/** The five general escrow steps (shared by server pages and the client stepper). */
export const GENERAL_STEPS = [
  { title: "Agree on terms", body: "Either side opens a transaction with the item, the price in USD, the crypto used to pay and who pays the fee. The other side accepts or suggests changes." },
  { title: "Buyer pays EscrowShield", body: "The buyer sends the quoted crypto to the payment address on their transaction page. Our team confirms it and tells the seller it's safe to deliver." },
  { title: "Seller delivers", body: "The seller hands over the product, then adds proof on the transaction page." },
  { title: "Buyer checks and accepts", body: "The buyer checks everything. Happy? Accept. Not as described? Raise an issue and the funds stay locked." },
  { title: "Seller gets paid", body: "A member of our team reviews the deal and approves the payout to the wallet the seller locked in at the start." },
];
