import { Injectable } from '@nestjs/common';
import type { Prisma } from '@luxora/database';
import type { AdminProductDetail, AdminProductRow, Page, ProductCard, ProductDetail, ProductListing, SpecDto } from '@luxora/shared-types';
import type { adminProductQuery, ProductInput, ProductPatch, ProductQuery } from '@luxora/validation';
import type { z } from 'zod';
import { badRequest, conflict, notFound } from '../common/errors.js';
import { str, strOrNull } from '../common/money.js';
import { pageArgs, toPage } from '../common/paging.js';
import { PrismaService, type Db } from '../common/prisma.service.js';
import { RedisService } from '../common/redis.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { cardInclude, toCard, toDetail, withStock, type ProductWithCard } from './product.mapper.js';
import { SearchProvider } from './search.js';

const PUBLIC = { status: 'ACTIVE', brand: { isActive: true }, category: { isActive: true } } satisfies Prisma.ProductWhereInput;

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly search: SearchProvider,
    private readonly inventory: InventoryService,
  ) {}

  // ───────────── public reads

  async list(q: ProductQuery): Promise<ProductListing> {
    const key = `list:${JSON.stringify(q)}`;
    return this.redis.cached('catalog', key, 30, async () => {
      const found = await this.search.search(q);
      return { ...toPage(await this.cards(found.ids), found.total, q), facets: found.facets };
    });
  }

  suggest(term: string) {
    return this.redis.cached('catalog', `suggest:${term.toLowerCase()}`, 60, () => this.search.suggest(term));
  }

  /** Cards for these ids, in this order, leaving out anything no longer on sale. */
  async cards(ids: string[]): Promise<ProductCard[]> {
    if (!ids.length) return [];
    const rows = await this.prisma.product.findMany({ where: { id: { in: ids }, ...PUBLIC }, include: cardInclude });
    const byId = new Map(rows.map((r) => [r.id, r]));
    return ids.map((id) => byId.get(id)).filter((r): r is ProductWithCard => !!r).map((r) => toCard(r));
  }

  async cardsWhere(where: Prisma.ProductWhereInput, orderBy: Prisma.ProductOrderByWithRelationInput[], take: number): Promise<ProductCard[]> {
    const rows = await this.prisma.product.findMany({ where: { AND: [where, PUBLIC] }, include: cardInclude, orderBy, take });
    return rows.map((r) => toCard(r));
  }

  async detail(slug: string): Promise<ProductDetail> {
    const product = await this.redis.cached('catalog', `detail:${slug}`, 20, async () => {
      const p = await this.prisma.product.findFirst({ where: { slug, ...PUBLIC }, include: { ...cardInclude, category: { include: { parent: true } } } });
      if (!p) throw notFound('Product');
      const crumbs = [p.category.parent, p.category].filter((c) => !!c).map((c) => ({ name: c.name, slug: c.slug }));
      return toDetail(p, crumbs);
    });
    // Text and pictures may be a few seconds old. "Only 2 left" may not.
    return withStock(product, await this.prisma.inventory.findMany({ where: { variantId: { in: product.variants.map((v) => v.id) } } }));
  }

  /** Same category first, then the same brand, then what sells. */
  async related(slug: string, take = 8): Promise<ProductCard[]> {
    return this.redis.cached('catalog', `related:${slug}:${take}`, 120, async () => {
      const p = await this.prisma.product.findUnique({ where: { slug }, select: { id: true, categoryId: true, brandId: true } });
      if (!p) throw notFound('Product');
      const picks: ProductCard[] = [];
      for (const where of [{ categoryId: p.categoryId }, { brandId: p.brandId }, {}]) {
        if (picks.length >= take) break;
        picks.push(...(await this.cardsWhere({ ...where, id: { notIn: [p.id, ...picks.map((x) => x.id)] } }, [{ inStock: 'desc' }, { soldCount: 'desc' }], take - picks.length)));
      }
      return picks;
    });
  }

  async sitemap(): Promise<{ products: { slug: string; updatedAt: string }[]; categories: { slug: string; updatedAt: string }[] }> {
    const [products, categories] = await Promise.all([
      this.prisma.product.findMany({ where: PUBLIC, select: { slug: true, updatedAt: true }, take: 45_000 }),
      this.prisma.category.findMany({ where: { isActive: true }, select: { slug: true, updatedAt: true } }),
    ]);
    const iso = (x: { slug: string; updatedAt: Date }) => ({ slug: x.slug, updatedAt: x.updatedAt.toISOString() });
    return { products: products.map(iso), categories: categories.map(iso) };
  }

  // ───────────── back office

  async adminList(q: z.infer<typeof adminProductQuery>): Promise<Page<AdminProductRow>> {
    const where: Prisma.ProductWhereInput = {
      status: q.status,
      categoryId: q.categoryId,
      brandId: q.brandId,
      ...(q.q && {
        OR: [
          { name: { contains: q.q, mode: 'insensitive' } },
          { slug: { contains: q.q.toLowerCase() } },
          { variants: { some: { sku: { contains: q.q.toUpperCase() } } } },
          { brand: { name: { contains: q.q, mode: 'insensitive' } } },
        ],
      }),
    };
    const [rows, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        include: { brand: true, category: true, images: { orderBy: { sortOrder: 'asc' }, take: 1 }, variants: { include: { inventory: true } } },
        orderBy: { updatedAt: 'desc' },
        ...pageArgs(q),
      }),
      this.prisma.product.count({ where }),
    ]);
    return toPage(
      rows.map((p) => ({
        id: p.id,
        slug: p.slug,
        name: p.name,
        brand: p.brand.name,
        category: p.category.name,
        status: p.status,
        image: p.images[0]?.url ?? null,
        price: str(p.minPrice),
        variantCount: p.variants.length,
        stock: p.variants.reduce((s, v) => s + (v.inventory ? v.inventory.onHand - v.inventory.reserved : 0), 0),
        soldCount: p.soldCount,
        isFeatured: p.isFeatured,
        updatedAt: p.updatedAt.toISOString(),
      })),
      total,
      q,
    );
  }

  async adminDetail(id: string): Promise<AdminProductDetail> {
    const p = await this.prisma.product.findUnique({
      where: { id },
      include: { images: { orderBy: { sortOrder: 'asc' } }, variants: { orderBy: { sortOrder: 'asc' }, include: { inventory: true } } },
    });
    if (!p) throw notFound('Product');
    return {
      id: p.id,
      slug: p.slug,
      name: p.name,
      tagline: p.tagline,
      description: p.description,
      brandId: p.brandId,
      categoryId: p.categoryId,
      status: p.status,
      specs: p.specs as unknown as SpecDto[],
      highlights: p.highlights,
      tags: p.tags,
      modelUrl: p.modelUrl,
      taxRate: p.taxRate.toString(),
      hsnCode: p.hsnCode,
      isFeatured: p.isFeatured,
      isReturnable: p.isReturnable,
      seoTitle: p.seoTitle,
      seoDescription: p.seoDescription,
      images: p.images.map((i) => ({ id: i.id, url: i.url, alt: i.alt, isCutout: i.isCutout, variantId: i.variantId })),
      variants: p.variants.map((v) => ({
        id: v.id,
        sku: v.sku,
        color: v.color,
        colorHex: v.colorHex,
        size: v.size,
        attributes: v.attributes as Record<string, string>,
        price: str(v.price),
        compareAtPrice: strOrNull(v.compareAtPrice),
        salePrice: strOrNull(v.salePrice),
        saleStartsAt: v.saleStartsAt?.toISOString() ?? null,
        saleEndsAt: v.saleEndsAt?.toISOString() ?? null,
        isActive: v.isActive,
        sortOrder: v.sortOrder,
        onHand: v.inventory?.onHand ?? 0,
        reserved: v.inventory?.reserved ?? 0,
        lowStockThreshold: v.inventory?.lowStockThreshold ?? 0,
      })),
      updatedAt: p.updatedAt.toISOString(),
    };
  }

  async create(input: ProductInput, actorId: string): Promise<AdminProductDetail> {
    const id = await this.prisma.tx(async (tx) => {
      const { images, variants, ...fields } = input;
      await this.assertSlugFree(tx, input.slug);
      const product = await tx.product.create({
        data: { ...fields, specs: fields.specs, searchText: await this.searchText(tx, input), publishedAt: input.status === 'ACTIVE' ? new Date() : null },
      });
      await this.saveVariants(tx, product.id, variants, actorId);
      await this.saveImages(tx, product.id, images);
      await this.inventory.refreshListing(tx, [product.id]);
      return product.id;
    });
    await this.redis.bump('catalog');
    return this.adminDetail(id);
  }

  async update(id: string, patch: ProductPatch, actorId: string): Promise<AdminProductDetail> {
    await this.prisma.tx(async (tx) => {
      const before = await tx.product.findUnique({ where: { id } });
      if (!before) throw notFound('Product');
      const { images, variants, ...fields } = patch;
      if (fields.slug && fields.slug !== before.slug) await this.assertSlugFree(tx, fields.slug, id);
      const merged = { brandId: fields.brandId ?? before.brandId, categoryId: fields.categoryId ?? before.categoryId, tags: fields.tags ?? before.tags };
      await tx.product.update({
        where: { id },
        data: {
          ...fields,
          searchText: await this.searchText(tx, merged),
          publishedAt: fields.status === 'ACTIVE' ? (before.publishedAt ?? new Date()) : before.publishedAt,
        },
      });
      if (variants) await this.saveVariants(tx, id, variants, actorId);
      if (images) await this.saveImages(tx, id, images);
      await this.inventory.refreshListing(tx, [id]);
    });
    await this.redis.bump('catalog');
    return this.adminDetail(id);
  }

  /** Products that were ever sold are archived so order history keeps its links. Unsold ones are deleted. */
  async remove(id: string): Promise<{ outcome: 'archived' | 'deleted' }> {
    const product = await this.prisma.product.findUnique({ where: { id }, include: { _count: { select: { orderItems: true } } } });
    if (!product) throw notFound('Product');
    const sold = product._count.orderItems > 0;
    if (sold) await this.prisma.product.update({ where: { id }, data: { status: 'ARCHIVED' } });
    else await this.prisma.product.delete({ where: { id } });
    await this.redis.bump('catalog');
    return { outcome: sold ? 'archived' : 'deleted' };
  }

  private async assertSlugFree(tx: Db, slug: string, exceptId?: string) {
    const taken = await tx.product.findFirst({ where: { slug, NOT: { id: exceptId } }, select: { id: true } });
    if (taken) throw conflict('SLUG_TAKEN', 'Another product uses this web address', { slug: 'Another product uses this web address' });
  }

  private async searchText(tx: Db, p: { brandId: string; categoryId: string; tags: string[] }): Promise<string> {
    const [brand, category] = await Promise.all([
      tx.brand.findUnique({ where: { id: p.brandId } }),
      tx.category.findUnique({ where: { id: p.categoryId }, include: { parent: true } }),
    ]);
    if (!brand) throw badRequest('BRAND', 'Choose a brand', { brandId: 'Choose a brand' });
    if (!category) throw badRequest('CATEGORY', 'Choose a category', { categoryId: 'Choose a category' });
    return [brand.name, category.name, category.parent?.name, ...p.tags].filter(Boolean).join(' ');
  }

  /** Makes the stored variants match the submitted list. Sold variants are switched off instead of deleted. */
  private async saveVariants(tx: Db, productId: string, variants: ProductInput['variants'], actorId: string) {
    const existing = await tx.productVariant.findMany({ where: { productId }, include: { _count: { select: { orderItems: true } } } });
    const keep = new Set(variants.map((v) => v.id).filter(Boolean));
    for (const old of existing.filter((v) => !keep.has(v.id))) {
      if (old._count.orderItems) await tx.productVariant.update({ where: { id: old.id }, data: { isActive: false } });
      else await tx.productVariant.delete({ where: { id: old.id } });
    }
    for (const [sortOrder, v] of variants.entries()) {
      const { id, initialStock, lowStockThreshold, ...data } = v;
      const clash = await tx.productVariant.findFirst({ where: { sku: v.sku, NOT: { id } }, select: { id: true } });
      if (clash) throw conflict('SKU_TAKEN', `SKU ${v.sku} is already in use`, { [`variants.${sortOrder}.sku`]: 'Already in use' });
      if (id) {
        if (!existing.some((e) => e.id === id)) throw badRequest('VARIANT', 'That variant belongs to another product');
        await tx.productVariant.update({ where: { id }, data: { ...data, sortOrder, inventory: { update: { lowStockThreshold } } } });
      } else {
        const created = await tx.productVariant.create({ data: { ...data, productId, sortOrder, inventory: { create: { lowStockThreshold } } } });
        if (initialStock > 0) await this.inventory.adjust(tx, created.id, initialStock, { actorId, reason: 'Opening stock' });
      }
    }
  }

  private async saveImages(tx: Db, productId: string, images: ProductInput['images']) {
    const variants = await tx.productVariant.findMany({ where: { productId }, select: { id: true, sku: true } });
    const bySku = new Map(variants.map((v) => [v.sku, v.id]));
    await tx.productImage.deleteMany({ where: { productId } });
    await tx.productImage.createMany({
      data: images.map((i, sortOrder) => ({ productId, url: i.url, alt: i.alt, isCutout: i.isCutout, sortOrder, variantId: i.variantSku ? (bySku.get(i.variantSku) ?? null) : null })),
    });
  }
}

