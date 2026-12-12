/**
 * Network presets for the admin "Add asset" form. Each fills in the address and tx-hash
 * formats and the block explorer links, so admins don't write regular expressions by hand.
 * "Custom" lets them enter everything themselves.
 */
export type NetworkPreset = {
  id: string;
  label: string;
  /** Appended to the symbol for the asset key, e.g. USDT + "_TRON". Empty for the chain's native coin. */
  keySuffix: string;
  addressRegex: string;
  txHashRegex: string;
  explorerTxUrl: string;
  explorerAddressUrl: string;
  memoRequired: boolean;
  /** Decimals of the native coin; tokens usually differ (USDT is 6 on Tron, 18 on BSC). */
  nativeSymbol: string;
  nativeDecimals: number;
};

const EVM_ADDRESS = "^0x[a-fA-F0-9]{40}$";
const EVM_TX = "^0x[a-fA-F0-9]{64}$";
const HEX64 = "^[a-fA-F0-9]{64}$";
export const PI_ADDRESS = "^(G[A-Z2-7]{55}|M[A-Z2-7]{68})$";
const evm = (id: string, label: string, keySuffix: string, explorer: string, nativeSymbol: string): NetworkPreset => ({
  id,
  label,
  keySuffix,
  addressRegex: EVM_ADDRESS,
  txHashRegex: EVM_TX,
  explorerTxUrl: `${explorer}/tx/{hash}`,
  explorerAddressUrl: `${explorer}/address/{address}`,
  memoRequired: false,
  nativeSymbol,
  nativeDecimals: 18,
});

export const NETWORK_PRESETS: NetworkPreset[] = [
  {
    id: "tron",
    label: "Tron (TRC20)",
    keySuffix: "_TRON",
    addressRegex: "^T[1-9A-HJ-NP-Za-km-z]{33}$",
    txHashRegex: HEX64,
    explorerTxUrl: "https://tronscan.org/#/transaction/{hash}",
    explorerAddressUrl: "https://tronscan.org/#/address/{address}",
    memoRequired: false,
    nativeSymbol: "TRX",
    nativeDecimals: 6,
  },
  evm("ethereum", "Ethereum (ERC20)", "_ETH", "https://etherscan.io", "ETH"),
  evm("bsc", "BNB Smart Chain (BEP20)", "_BSC", "https://bscscan.com", "BNB"),
  evm("polygon", "Polygon PoS", "_POLYGON", "https://polygonscan.com", "POL"),
  evm("arbitrum", "Arbitrum One", "_ARB", "https://arbiscan.io", "ETH"),
  evm("base", "Base", "_BASE", "https://basescan.org", "ETH"),
  evm("optimism", "OP Mainnet (Optimism)", "_OP", "https://optimistic.etherscan.io", "ETH"),
  evm("avalanche", "Avalanche C-Chain", "_AVAXC", "https://snowtrace.io", "AVAX"),
  {
    id: "bitcoin",
    label: "Bitcoin",
    keySuffix: "_BTC",
    addressRegex: "^(bc1[a-z0-9]{25,62}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$",
    txHashRegex: HEX64,
    explorerTxUrl: "https://mempool.space/tx/{hash}",
    explorerAddressUrl: "https://mempool.space/address/{address}",
    memoRequired: false,
    nativeSymbol: "BTC",
    nativeDecimals: 8,
  },
  {
    id: "litecoin",
    label: "Litecoin",
    keySuffix: "_LTC",
    addressRegex: "^(ltc1[a-z0-9]{25,62}|[LM3][a-km-zA-HJ-NP-Z1-9]{26,33})$",
    txHashRegex: HEX64,
    explorerTxUrl: "https://litecoinspace.org/tx/{hash}",
    explorerAddressUrl: "https://litecoinspace.org/address/{address}",
    memoRequired: false,
    nativeSymbol: "LTC",
    nativeDecimals: 8,
  },
  {
    id: "dogecoin",
    label: "Dogecoin",
    keySuffix: "_DOGE",
    addressRegex: "^D[5-9A-HJ-NP-U][1-9A-HJ-NP-Za-km-z]{32}$",
    txHashRegex: HEX64,
    explorerTxUrl: "https://dogechain.info/tx/{hash}",
    explorerAddressUrl: "https://dogechain.info/address/{address}",
    memoRequired: false,
    nativeSymbol: "DOGE",
    nativeDecimals: 8,
  },
  {
    id: "solana",
    label: "Solana (SPL)",
    keySuffix: "_SOL",
    addressRegex: "^[1-9A-HJ-NP-Za-km-z]{32,44}$",
    txHashRegex: "^[1-9A-HJ-NP-Za-km-z]{64,90}$",
    explorerTxUrl: "https://solscan.io/tx/{hash}",
    explorerAddressUrl: "https://solscan.io/account/{address}",
    memoRequired: false,
    nativeSymbol: "SOL",
    nativeDecimals: 9,
  },
  {
    id: "xrp",
    label: "XRP Ledger",
    keySuffix: "_XRPL",
    addressRegex: "^r[1-9A-HJ-NP-Za-km-z]{24,34}$",
    txHashRegex: HEX64,
    explorerTxUrl: "https://xrpscan.com/tx/{hash}",
    explorerAddressUrl: "https://xrpscan.com/account/{address}",
    memoRequired: true,
    nativeSymbol: "XRP",
    nativeDecimals: 6,
  },
  {
    id: "ton",
    label: "TON",
    keySuffix: "_TON",
    addressRegex: "^(EQ|UQ)[A-Za-z0-9_-]{46}$",
    txHashRegex: "^([a-fA-F0-9]{64}|[A-Za-z0-9_+/=-]{43,44})$",
    explorerTxUrl: "https://tonviewer.com/transaction/{hash}",
    explorerAddressUrl: "https://tonviewer.com/{address}",
    memoRequired: true,
    nativeSymbol: "TON",
    nativeDecimals: 9,
  },
  {
    // Stellar-based. Accepts classic G… accounts and muxed M… accounts (which carry their own
    // memo id, so no separate memo is needed).
    id: "pi",
    label: "Pi Mainnet",
    keySuffix: "_PI",
    addressRegex: PI_ADDRESS,
    txHashRegex: HEX64,
    explorerTxUrl: "https://blockexplorer.minepi.com/mainnet/transactions/{hash}",
    explorerAddressUrl: "https://blockexplorer.minepi.com/mainnet/accounts/{address}",
    memoRequired: false,
    nativeSymbol: "PI",
    nativeDecimals: 7,
  },
];

/** Default exchange tickers for a symbol (Coinbase "BTC-USD", Kraken "BTCUSD", OKX "BTC-USDT"). */
export function defaultTickers(symbol: string) {
  const s = symbol.toUpperCase();
  return { coinbase: `${s}-USD`, kraken: `${s === "BTC" ? "XBT" : s}USD`, okx: `${s}-USDT` };
}
