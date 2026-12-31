import { SORTS, type ProductSort } from '@luxora/validation';

/** What a shopper can narrow a listing by. The address bar is the only place this is stored. */
export interface Filters {
  q?: string;
  category: string[];
  brand: string[];
  minPrice?: number;
  maxPrice?: number;
  rating?: number;
  discount?: number;
  inStock?: boolean;
  sort?: ProductSort;
  page: number;
}

type RawParams = Record<string, string | string[] | undefined>;
export const SORT_LABELS: Record<ProductSort, string> = {
  relevance: 'Best match', popular: 'Most popular', newest: 'Newest', 'price-asc': 'Price: low to high', 'price-desc': 'Price: high to low', rating: 'Highest rated', discount: 'Biggest saving',
};

const list = (v: RawParams[string]) => [...new Set([v ?? []].flat().flatMap((x) => x.split(',')).map((x) => x.trim()).filter((x) => /^[a-z0-9-]{1,120}$/.test(x)))].slice(0, 30);
const number = (v: RawParams[string], min: number, max: number) => {
  const n = Number([v ?? ''].flat()[0] || NaN);
  return n >= min && n <= max ? n : undefined;
};

/** Reads an address someone may have typed by hand. Anything that makes no sense is left out. */
export function readFilters(raw: RawParams): Filters {
  const sort = [raw.sort ?? ''].flat()[0] as ProductSort;
  const q = [raw.q ?? ''].flat()[0]?.trim().slice(0, 120);
  return {
    q: q || undefined,
    category: list(raw.category),
    brand: list(raw.brand),
    minPrice: number(raw.minPrice, 0, 10_000_000),
    maxPrice: number(raw.maxPrice, 0, 10_000_000),
    rating: number(raw.rating, 1, 5),
    discount: Math.trunc(number(raw.discount, 1, 90) ?? 0) || undefined,
    inStock: [raw.inStock].flat()[0] === 'true' || undefined,
    sort: SORTS.includes(sort) ? sort : undefined,
    page: Math.trunc(number(raw.page, 1, 10_000) ?? 1),
  };
}

export function toQuery(f: Partial<Filters>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(f)) {
    if (value === undefined || value === false || (Array.isArray(value) && !value.length) || (key === 'page' && value === 1)) continue;
    params.set(key, String(value));
  }
  // Commas are legal in a query and far easier to read than %2C.
  return params.toString().replace(/%2C/g, ',');
}
export const withQuery = (path: string, f: Partial<Filters>) => {
  const query = toQuery(f);
  return query ? `${path}?${query}` : path;
};

/** How many choices are active, not counting the search words, order or page. */
export const activeCount = (f: Filters) => f.category.length + f.brand.length + Number(f.minPrice !== undefined || f.maxPrice !== undefined) + Number(!!f.rating) + Number(!!f.discount) + Number(!!f.inStock);
