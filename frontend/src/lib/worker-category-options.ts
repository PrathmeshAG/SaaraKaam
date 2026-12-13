import { tradeOf, type TradeKey } from "@/lib/workers";

export type ServiceCategoryOption = {
  slug: string;
  name: string;
  keywords?: string[];
  pricingLike?: string;
  jobTypes?: string[];
};

const normalize = (value: string) =>
  value.toLocaleLowerCase().normalize("NFKD").replace(/[\\u0300-\\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a || !b) return Math.max(a.length, b.length);
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = Math.min(
        current[j - 1]! + 1,
        previous[j]! + 1,
        previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[b.length]!;
}

function fuzzyTokenMatch(query: string, candidate: string): boolean {
  if (candidate.includes(query)) return true;
  const maxDistance = query.length >= 9 ? 2 : query.length >= 5 ? 1 : 0;
  if (!maxDistance) return false;
  return candidate.split(" ").some((token) =>
    Math.abs(token.length - query.length) <= maxDistance &&
    editDistance(query, token) <= maxDistance
  );
}

export function categoryJobTypes(category: ServiceCategoryOption): string[] {
  const adminTypes = (category.jobTypes ?? []).map((job) => job.trim()).filter(Boolean);
  if (adminTypes.length) return adminTypes;
  const legacy = tradeOf((category.pricingLike || category.slug) as TradeKey);
  return [...(legacy?.problems ?? [])];
}

export function searchServiceCategories<T extends ServiceCategoryOption>(
  categories: T[],
  rawQuery: string,
): T[] {
  const query = normalize(rawQuery);
  if (!query) return categories;
  return categories.filter((category) => {
    const searchable = normalize([category.name, category.slug, ...(category.keywords ?? [])].join(" "));
    if (searchable.includes(query)) return true;
    return query.split(" ").every((part) =>
      searchable.split(" ").some((token) => fuzzyTokenMatch(part, token))
    );
  });
}
