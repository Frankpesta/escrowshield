/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as account from "../account.js";
import type * as adminAlerts from "../adminAlerts.js";
import type * as adminAudit from "../adminAudit.js";
import type * as adminContent from "../adminContent.js";
import type * as adminDisputes from "../adminDisputes.js";
import type * as adminPayments from "../adminPayments.js";
import type * as adminPlatform from "../adminPlatform.js";
import type * as adminReports from "../adminReports.js";
import type * as adminRisk from "../adminRisk.js";
import type * as adminSettings from "../adminSettings.js";
import type * as adminSettlements from "../adminSettlements.js";
import type * as adminSupport from "../adminSupport.js";
import type * as adminTeam from "../adminTeam.js";
import type * as adminTransactions from "../adminTransactions.js";
import type * as adminUsers from "../adminUsers.js";
import type * as adminWithdrawals from "../adminWithdrawals.js";
import type * as assets from "../assets.js";
import type * as attachments from "../attachments.js";
import type * as authCore from "../authCore.js";
import type * as authNode from "../authNode.js";
import type * as content from "../content.js";
import type * as crons from "../crons.js";
import type * as deliveries from "../deliveries.js";
import type * as devTools from "../devTools.js";
import type * as disputes from "../disputes.js";
import type * as email from "../email.js";
import type * as http from "../http.js";
import type * as invites from "../invites.js";
import type * as kyc from "../kyc.js";
import type * as lib_adminView from "../lib/adminView.js";
import type * as lib_audit from "../lib/audit.js";
import type * as lib_auth from "../lib/auth.js";
import type * as lib_balances from "../lib/balances.js";
import type * as lib_constants from "../lib/constants.js";
import type * as lib_countries from "../lib/countries.js";
import type * as lib_crypto from "../lib/crypto.js";
import type * as lib_emailTemplates from "../lib/emailTemplates.js";
import type * as lib_fees from "../lib/fees.js";
import type * as lib_files from "../lib/files.js";
import type * as lib_hashes from "../lib/hashes.js";
import type * as lib_kycValidation from "../lib/kycValidation.js";
import type * as lib_money from "../lib/money.js";
import type * as lib_networks from "../lib/networks.js";
import type * as lib_notificationCatalogue from "../lib/notificationCatalogue.js";
import type * as lib_notify from "../lib/notify.js";
import type * as lib_placeholderDeals from "../lib/placeholderDeals.js";
import type * as lib_priceSources from "../lib/priceSources.js";
import type * as lib_quote from "../lib/quote.js";
import type * as lib_rateLimit from "../lib/rateLimit.js";
import type * as lib_risk from "../lib/risk.js";
import type * as lib_settings from "../lib/settings.js";
import type * as lib_settlement from "../lib/settlement.js";
import type * as lib_settlementStore from "../lib/settlementStore.js";
import type * as lib_terms from "../lib/terms.js";
import type * as lib_throttle from "../lib/throttle.js";
import type * as lib_transitions from "../lib/transitions.js";
import type * as lib_txAccess from "../lib/txAccess.js";
import type * as lib_txRules from "../lib/txRules.js";
import type * as lib_validation from "../lib/validation.js";
import type * as messages from "../messages.js";
import type * as notifications from "../notifications.js";
import type * as payments from "../payments.js";
import type * as platform from "../platform.js";
import type * as prices from "../prices.js";
import type * as profiles from "../profiles.js";
import type * as receipts from "../receipts.js";
import type * as seed from "../seed.js";
import type * as seedContent from "../seedContent.js";
import type * as support from "../support.js";
import type * as terms from "../terms.js";
import type * as timers from "../timers.js";
import type * as transactions from "../transactions.js";
import type * as users from "../users.js";
import type * as wallets from "../wallets.js";
import type * as withdrawals from "../withdrawals.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  account: typeof account;
  adminAlerts: typeof adminAlerts;
  adminAudit: typeof adminAudit;
  adminContent: typeof adminContent;
  adminDisputes: typeof adminDisputes;
  adminPayments: typeof adminPayments;
  adminPlatform: typeof adminPlatform;
  adminReports: typeof adminReports;
  adminRisk: typeof adminRisk;
  adminSettings: typeof adminSettings;
  adminSettlements: typeof adminSettlements;
  adminSupport: typeof adminSupport;
  adminTeam: typeof adminTeam;
  adminTransactions: typeof adminTransactions;
  adminUsers: typeof adminUsers;
  adminWithdrawals: typeof adminWithdrawals;
  assets: typeof assets;
  attachments: typeof attachments;
  authCore: typeof authCore;
  authNode: typeof authNode;
  content: typeof content;
  crons: typeof crons;
  deliveries: typeof deliveries;
  devTools: typeof devTools;
  disputes: typeof disputes;
  email: typeof email;
  http: typeof http;
  invites: typeof invites;
  kyc: typeof kyc;
  "lib/adminView": typeof lib_adminView;
  "lib/audit": typeof lib_audit;
  "lib/auth": typeof lib_auth;
  "lib/balances": typeof lib_balances;
  "lib/constants": typeof lib_constants;
  "lib/countries": typeof lib_countries;
  "lib/crypto": typeof lib_crypto;
  "lib/emailTemplates": typeof lib_emailTemplates;
  "lib/fees": typeof lib_fees;
  "lib/files": typeof lib_files;
  "lib/hashes": typeof lib_hashes;
  "lib/kycValidation": typeof lib_kycValidation;
  "lib/money": typeof lib_money;
  "lib/networks": typeof lib_networks;
  "lib/notificationCatalogue": typeof lib_notificationCatalogue;
  "lib/notify": typeof lib_notify;
  "lib/placeholderDeals": typeof lib_placeholderDeals;
  "lib/priceSources": typeof lib_priceSources;
  "lib/quote": typeof lib_quote;
  "lib/rateLimit": typeof lib_rateLimit;
  "lib/risk": typeof lib_risk;
  "lib/settings": typeof lib_settings;
  "lib/settlement": typeof lib_settlement;
  "lib/settlementStore": typeof lib_settlementStore;
  "lib/terms": typeof lib_terms;
  "lib/throttle": typeof lib_throttle;
  "lib/transitions": typeof lib_transitions;
  "lib/txAccess": typeof lib_txAccess;
  "lib/txRules": typeof lib_txRules;
  "lib/validation": typeof lib_validation;
  messages: typeof messages;
  notifications: typeof notifications;
  payments: typeof payments;
  platform: typeof platform;
  prices: typeof prices;
  profiles: typeof profiles;
  receipts: typeof receipts;
  seed: typeof seed;
  seedContent: typeof seedContent;
  support: typeof support;
  terms: typeof terms;
  timers: typeof timers;
  transactions: typeof transactions;
  users: typeof users;
  wallets: typeof wallets;
  withdrawals: typeof withdrawals;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
