import type { ImageDto, ProductDetail, VariantDto } from '@luxora/shared-types';

/**
 * Pictures for the chosen variant first, then the ones that fit every variant. A colour that comes in
 * several sizes stores its picture once per size, so repeats are dropped by address.
 */
export function imagesFor(p: ProductDetail, variant: VariantDto | undefined): ImageDto[] {
  const sameColor = new Set(p.variants.filter((v) => v.color === variant?.color).map((v) => v.id));
  const mine = p.images.filter((i) => i.variantId && sameColor.has(i.variantId));
  const shared = p.images.filter((i) => !i.variantId);
  const list = mine.length || shared.length ? [...mine, ...shared] : p.images;
  return [...new Map(list.map((i) => [i.url, i])).values()];
}
