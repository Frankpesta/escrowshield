import "server-only";
import { fetchQuery } from "convex/nextjs";
import { cacheLife, cacheTag } from "next/cache";
import { api } from "../../convex/_generated/api";

/**
 * Server-side reads of public Convex data for SEO pages. Cached with short lifetimes so
 * pages prerender into the static shell and refresh in the background.
 */

export async function getFaq(limit?: number) {
  "use cache";
  cacheLife("minutes");
  cacheTag("content");
  return await fetchQuery(api.content.listFaq, { limit });
}

export async function getUseCaseFaq(category: string) {
  "use cache";
  cacheLife("minutes");
  cacheTag("content");
  return await fetchQuery(api.content.listFaq, { category });
}

export async function getHelpCategories() {
  "use cache";
  cacheLife("minutes");
  cacheTag("content");
  return await fetchQuery(api.content.helpCategories, {});
}

export async function getHelpCategory(slug: string) {
  "use cache";
  cacheLife("minutes");
  cacheTag("content");
  return await fetchQuery(api.content.getHelpCategory, { slug });
}

export async function getArticle(category: string, slug: string) {
  "use cache";
  cacheLife("minutes");
  cacheTag("content");
  return await fetchQuery(api.content.getArticle, { category, slug });
}

export async function getArticlePaths() {
  "use cache";
  cacheLife("minutes");
  cacheTag("content");
  return await fetchQuery(api.content.articlePaths, {});
}

export async function getEnabledAssets() {
  "use cache";
  cacheLife("minutes");
  cacheTag("assets");
  return await fetchQuery(api.assets.listEnabled, {});
}

export async function getFeeTiers() {
  "use cache";
  cacheLife("minutes");
  cacheTag("fees");
  return await fetchQuery(api.fees.tiers, {});
}

export async function getPublicProfile(username: string) {
  "use cache";
  cacheLife("minutes");
  cacheTag(`profile:${username}`);
  return await fetchQuery(api.profiles.get, { username });
}
