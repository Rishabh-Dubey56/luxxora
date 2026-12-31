import type { Prisma } from '@luxora/database';
import type { ImageDto, ProductCard, ProductDetail, SpecDto, VariantDto } from '@luxora/shared-types';
import { str, strOrNull } from '../common/money.js';
import { effectivePrice } from './pricing.js';

const NEW_FOR_DAYS = 45;
/** Exact stock is commercially sensitive, so the public API stops counting here. */
const STOCK_CAP = 20;

export const cardInclude = {
  brand: { select: { name: true, slug: true } },
  category: { select: { name: true, slug: true } },
  images: { orderBy: { sortOrder: 'asc' } },
  variants: { where: { isActive: true }, orderBy: { sortOrder: 'asc' }, include: { inventory: true } },
} satisfies Prisma.ProductInclude;
export type ProductWithCard = Prisma.ProductGetPayload<{ include: typeof cardInclude }>;

const toImage = (i: ProductWithCard['images'][number]): ImageDto => ({ id: i.id, url: i.url, alt: i.alt, isCutout: i.isCutout, variantId: i.variantId });
type Stock = { onHand: number; reserved: number; lowStockThreshold: number } | null | undefined;
const available = (v: { inventory: Stock }) => Math.max(0, (v.inventory?.onHand ?? 0) - (v.inventory?.reserved ?? 0));
const shelf = (inventory: Stock) => {
  const free = available({ inventory });
  return { available: Math.min(free, STOCK_CAP), lowStock: free > 0 && free <= (inventory?.lowStockThreshold ?? 0) };
};

export const variantLabel = (v: { color: string | null; size: string | null; attributes: unknown }): string =>
  [v.color, v.size, ...Object.values((v.attributes ?? {}) as Record<string, string>)].filter(Boolean).join(' / ') || 'Standard';

export function toCard(p: ProductWithCard, now = new Date()): ProductCard {
  const priced = p.variants.map((v) => ({ v, e: effectivePrice(v, now) }));
  // Lead with the cheapest variant that can be bought, so the card price is real.
  const lead = [...priced].sort((a, b) => Number(available(b.v) > 0) - Number(available(a.v) > 0) || a.e.price.comparedTo(b.e.price))[0];
  const main = p.images.find((i) => i.variantId === lead?.v.id) ?? p.images[0];
  const hover = p.images.find((i) => i.id !== main?.id && !i.variantId) ?? p.images.find((i) => i.id !== main?.id && i.variantId === main?.variantId);
  const colors = new Map(p.variants.filter((v) => v.color && v.colorHex).map((v) => [v.color!, v.colorHex!]));
  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    tagline: p.tagline,
    brand: p.brand,
    category: p.category,
    image: main ? toImage(main) : null,
    hoverImage: hover ? toImage(hover) : null,
    price: str(lead?.e.price ?? p.minPrice),
    compareAtPrice: strOrNull(lead?.e.compareAt),
    discountPct: lead?.e.discountPct ?? 0,
    priceVaries: new Set(priced.map((x) => str(x.e.price))).size > 1,
    saleEndsAt: lead?.e.saleEndsAt?.toISOString() ?? null,
    ratingAvg: p.ratingAvg.toNumber(),
    ratingCount: p.ratingCount,
    inStock: p.variants.some((v) => available(v) > 0),
    isNew: !!p.publishedAt && now.getTime() - p.publishedAt.getTime() < NEW_FOR_DAYS * 86_400_000,
    colors: [...colors].map(([name, hex]) => ({ name, hex })),
    defaultVariantId: p.variants.length === 1 ? p.variants[0]!.id : null,
  };
}

function toVariant(v: ProductWithCard['variants'][number], now = new Date()): VariantDto {
  const e = effectivePrice(v, now);
  return {
    id: v.id,
    sku: v.sku,
    color: v.color,
    colorHex: v.colorHex,
    size: v.size,
    attributes: v.attributes as Record<string, string>,
    price: str(e.price),
    compareAtPrice: strOrNull(e.compareAt),
    discountPct: e.discountPct,
    saleEndsAt: e.saleEndsAt?.toISOString() ?? null,
    ...shelf(v.inventory),
  };
}

/** Puts current stock into a product that came from the cache. */
export function withStock(p: ProductDetail, rows: (NonNullable<Stock> & { variantId: string })[]): ProductDetail {
  const byId = new Map(rows.map((r) => [r.variantId, r]));
  const variants = p.variants.map((v) => ({ ...v, ...shelf(byId.get(v.id)) }));
  return { ...p, variants, inStock: variants.some((v) => v.available > 0) };
}

export function toDetail(p: ProductWithCard, breadcrumbs: ProductDetail['breadcrumbs']): ProductDetail {
  return {
    ...toCard(p),
    description: p.description,
    highlights: p.highlights,
    specs: p.specs as unknown as SpecDto[],
    images: p.images.map(toImage),
    variants: p.variants.map((v) => toVariant(v)),
    modelUrl: p.modelUrl,
    isReturnable: p.isReturnable,
    seoTitle: p.seoTitle,
    seoDescription: p.seoDescription,
    breadcrumbs,
  };
}
