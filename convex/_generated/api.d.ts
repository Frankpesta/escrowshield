/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as assets from "../assets.js";
import type * as authCore from "../authCore.js";
import type * as authNode from "../authNode.js";
import type * as content from "../content.js";
import type * as crons from "../crons.js";
import type * as devTools from "../devTools.js";
import type * as email from "../email.js";
import type * as fees from "../fees.js";
import type * as http from "../http.js";
import type * as kyc from "../kyc.js";
import type * as lib_auth from "../lib/auth.js";
import type * as lib_constants from "../lib/constants.js";
import type * as lib_countries from "../lib/countries.js";
import type * as lib_crypto from "../lib/crypto.js";
import type * as lib_emailTemplates from "../lib/emailTemplates.js";
import type * as lib_fees from "../lib/fees.js";
import type * as lib_kycValidation from "../lib/kycValidation.js";
import type * as lib_money from "../lib/money.js";
import type * as lib_priceSources from "../lib/priceSources.js";
import type * as lib_quote from "../lib/quote.js";
import type * as lib_settings from "../lib/settings.js";
import type * as lib_throttle from "../lib/throttle.js";
import type * as lib_validation from "../lib/validation.js";
import type * as prices from "../prices.js";
import type * as seed from "../seed.js";
import type * as seedContent from "../seedContent.js";
import type * as support from "../support.js";
import type * as users from "../users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  assets: typeof assets;
  authCore: typeof authCore;
  authNode: typeof authNode;
  content: typeof content;
  crons: typeof crons;
  devTools: typeof devTools;
  email: typeof email;
  fees: typeof fees;
  http: typeof http;
  kyc: typeof kyc;
  "lib/auth": typeof lib_auth;
  "lib/constants": typeof lib_constants;
  "lib/countries": typeof lib_countries;
  "lib/crypto": typeof lib_crypto;
  "lib/emailTemplates": typeof lib_emailTemplates;
  "lib/fees": typeof lib_fees;
  "lib/kycValidation": typeof lib_kycValidation;
  "lib/money": typeof lib_money;
  "lib/priceSources": typeof lib_priceSources;
  "lib/quote": typeof lib_quote;
  "lib/settings": typeof lib_settings;
  "lib/throttle": typeof lib_throttle;
  "lib/validation": typeof lib_validation;
  prices: typeof prices;
  seed: typeof seed;
  seedContent: typeof seedContent;
  support: typeof support;
  users: typeof users;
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
