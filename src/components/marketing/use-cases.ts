import { USE_CASE_PAGES } from "@/content/usecases";

/** Nav/menu view of the four digital-only categories. */
export const USE_CASES = USE_CASE_PAGES.map(({ slug, category, name, tagline, icon }) => ({
  slug,
  category,
  name,
  tagline,
  icon,
}));
