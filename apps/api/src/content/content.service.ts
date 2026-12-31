import { Inject, Injectable } from '@nestjs/common';
import type { HomeSection, Prisma, ShippingMethod } from '@luxora/database';
import type {
  AdminBanner, AdminHomeSection, AdminShippingMethod, BannerDto, HomeContent, HomeSectionDto, ProductCard, PublicConfig, SpecDto,
} from '@luxora/shared-types';
import type { BannerInput, HomeSectionInput, shippingMethodSchema } from '@luxora/validation';
import type { z } from 'zod';
import { CategoriesService } from '../categories/categories.service.js';
import { conflict, notFound } from '../common/errors.js';
import { str, strOrNull } from '../common/money.js';
import { PrismaService } from '../common/prisma.service.js';
import { RedisService } from '../common/redis.service.js';
import { ENV, razorpayMode, type Env } from '../config/env.js';
import { cardInclude, toCard } from '../products/product.mapper.js';
import { ProductsService } from '../products/products.service.js';
import { publicName } from '../reviews/reviews.service.js';

interface SectionConfig {
  productIds?: string[];
  limit?: number;
}
type BannerRow = Prisma.BannerGetPayload<{ include: { product: { include: typeof cardInclude } } }>;

@Injectable()
export class ContentService {
  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly products: ProductsService,
    private readonly categories: CategoriesService,
  ) {}

  /** Settings the storefront needs. Holds the public Razorpay key id only, never a secret. */
  config(): PublicConfig {
    const mode = razorpayMode(this.env);
    return {
      razorpay: { enabled: mode !== 'off', mode, scriptUrl: this.env.RAZORPAY_SCRIPT_URL },
      cod: { enabled: this.env.COD_ENABLED, maxAmount: str(this.env.COD_MAX_AMOUNT) },
      googleLogin: !!(this.env.GOOGLE_CLIENT_ID && this.env.GOOGLE_CLIENT_SECRET),
      supportEmail: this.env.SUPPORT_EMAIL,
    };
  }

  // ───────────── homepage

  home(): Promise<HomeContent> {
    return this.redis.cached('content', 'home', 30, async () => {
      const [hero, promo, rows] = await Promise.all([
        this.banners('HERO'),
        this.banners('PROMO'),
        this.prisma.homeSection.findMany({ where: { isActive: true }, orderBy: { sortOrder: 'asc' } }),
      ]);
      const sections = await Promise.all(rows.map((r) => this.section(r, promo)));
      return { hero, sections: sections.filter((s): s is HomeSectionDto => !!s) };
    });
  }

  private async banners(placement: 'HERO' | 'PROMO'): Promise<BannerDto[]> {
    const now = new Date();
    const rows = await this.prisma.banner.findMany({
      where: { placement, isActive: true, AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }] },
      orderBy: { sortOrder: 'asc' },
      include: { product: { include: cardInclude } },
    });
    return rows.map((b) => this.toBanner(b));
  }

  private toBanner(b: BannerRow): BannerDto {
    const p = b.product?.status === 'ACTIVE' ? b.product : null;
    return {
      id: b.id, placement: b.placement, eyebrow: b.eyebrow, title: b.title, subtitle: b.subtitle, ctaLabel: b.ctaLabel, ctaHref: b.ctaHref,
      secondaryLabel: b.secondaryLabel, secondaryHref: b.secondaryHref, imageUrl: b.imageUrl,
      product: p ? { ...toCard(p), modelUrl: p.modelUrl, specs: p.specs as unknown as SpecDto[], highlights: p.highlights } : null,
    };
  }

  /** Hand-picked products come first; without a pick each section falls back to live store data. */
  private async pick(cfg: SectionConfig, fallback: (take: number) => Promise<ProductCard[]>): Promise<ProductCard[]> {
    const take = cfg.limit ?? 8;
    const chosen = cfg.productIds?.length ? await this.products.cards(cfg.productIds) : [];
    return chosen.length ? chosen.slice(0, take) : fallback(take);
  }

  /** A section with nothing to show is left out, so the page never has an empty shelf. */
  private async section(row: HomeSection, promo: BannerDto[]): Promise<HomeSectionDto | null> {
    const cfg = row.config as SectionConfig;
    const base = { id: row.id, type: row.type, title: row.title, subtitle: row.subtitle };
    const now = new Date();
    const list = (products: ProductCard[], extra: Partial<HomeSectionDto> = {}) => (products.length ? { ...base, ...extra, products } : null);
    switch (row.type) {
      case 'CATEGORIES': {
        const categories = (await this.categories.tree()).slice(0, cfg.limit ?? 8);
        return categories.length ? { ...base, categories } : null;
      }
      case 'SPOTLIGHT':
        return promo.length ? { ...base, banners: promo } : null;
      case 'TRENDING': {
        // Sales in the last 30 days, then overall popularity for a young store.
        const since = new Date(now.getTime() - 30 * 86_400_000);
        return list(
          await this.pick(cfg, async (take) => {
            const hot = await this.prisma.orderItem.groupBy({
              by: ['productId'],
              where: { productId: { not: null }, order: { confirmedAt: { gte: since }, status: { notIn: ['CANCELLED', 'REFUNDED'] } } },
              _sum: { quantity: true },
              orderBy: { _sum: { quantity: 'desc' } },
              take: take * 2,
            });
            const cards = (await this.products.cards(hot.map((h) => h.productId!))).slice(0, take);
            if (cards.length >= take) return cards;
            return [...cards, ...(await this.products.cardsWhere({ id: { notIn: cards.map((c) => c.id) } }, [{ ratingAvg: 'desc' }, { ratingCount: 'desc' }, { soldCount: 'desc' }], take - cards.length))];
          }),
        );
      }
      case 'NEW_ARRIVALS':
        return list(await this.pick(cfg, (take) => this.products.cardsWhere({}, [{ publishedAt: 'desc' }, { id: 'desc' }], take)));
      case 'BEST_SELLERS':
        return list(await this.pick(cfg, (take) => this.products.cardsWhere({ soldCount: { gt: 0 } }, [{ soldCount: 'desc' }, { ratingAvg: 'desc' }], take)));
      case 'EXCLUSIVE_DEALS':
        return list(await this.pick(cfg, (take) => this.products.cardsWhere({ maxDiscountPct: { gt: 0 }, inStock: true }, [{ maxDiscountPct: 'desc' }, { soldCount: 'desc' }], take)));
      case 'LIMITED_OFFERS': {
        const products = await this.products.cardsWhere(
          { inStock: true, variants: { some: { isActive: true, salePrice: { not: null }, saleEndsAt: { gt: now }, OR: [{ saleStartsAt: null }, { saleStartsAt: { lte: now } }] } } },
          [{ maxDiscountPct: 'desc' }],
          cfg.limit ?? 8,
        );
        const ends = products.map((p) => p.saleEndsAt).filter((x): x is string => !!x).sort();
        return list(products, { endsAt: ends[0] ?? null });
      }
      case 'BRANDS': {
        const brands = (await this.categories.brands()).filter((b) => b.isFeatured).slice(0, cfg.limit ?? 8);
        return brands.length ? { ...base, brands } : null;
      }
      case 'TESTIMONIALS': {
        const reviews = await this.prisma.review.findMany({
          where: { status: 'APPROVED', isFeatured: true, product: { status: 'ACTIVE' } },
          include: { user: { select: { name: true } }, product: { select: { name: true, slug: true } } },
          orderBy: { createdAt: 'desc' },
          take: cfg.limit ?? 6,
        });
        return reviews.length ? { ...base, testimonials: reviews.map((r) => ({ id: r.id, author: publicName(r.user.name), rating: r.rating, title: r.title, body: r.body, product: r.product })) } : null;
      }
      case 'NEWSLETTER':
        return base;
    }
  }

  // ───────────── back office

  async adminBanners(): Promise<AdminBanner[]> {
    const rows = await this.prisma.banner.findMany({ orderBy: [{ placement: 'asc' }, { sortOrder: 'asc' }], include: { product: { select: { name: true } } } });
    return rows.map(({ product, createdAt: _c, updatedAt: _u, ...b }) => ({ ...b, productName: product?.name ?? null, startsAt: b.startsAt?.toISOString() ?? null, endsAt: b.endsAt?.toISOString() ?? null }));
  }

  async saveBanner(id: string | null, input: BannerInput): Promise<{ id: string }> {
    const row = id ? await this.prisma.banner.update({ where: { id }, data: input }) : await this.prisma.banner.create({ data: input });
    await this.redis.bump('content');
    return { id: row.id };
  }

  async removeBanner(id: string): Promise<void> {
    await this.prisma.banner.delete({ where: { id } });
    await this.redis.bump('content');
  }

  async adminSections(): Promise<AdminHomeSection[]> {
    const rows = await this.prisma.homeSection.findMany({ orderBy: { sortOrder: 'asc' } });
    const ids = [...new Set(rows.flatMap((r) => (r.config as SectionConfig).productIds ?? []))];
    const names = new Map((await this.prisma.product.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map((p) => [p.id, p.name]));
    return rows.map((r) => {
      const config = r.config as SectionConfig;
      return { id: r.id, type: r.type, title: r.title, subtitle: r.subtitle, config, products: (config.productIds ?? []).map((id) => ({ id, name: names.get(id) ?? 'Removed product' })), isActive: r.isActive, sortOrder: r.sortOrder };
    });
  }

  async saveSection(id: string, input: HomeSectionInput): Promise<void> {
    if (!(await this.prisma.homeSection.findUnique({ where: { id } }))) throw notFound('Section');
    await this.prisma.homeSection.update({ where: { id }, data: input });
    await this.redis.bump('content');
  }

  async shippingMethods(onlyActive = false): Promise<AdminShippingMethod[]> {
    return (await this.prisma.shippingMethod.findMany({ where: onlyActive ? { isActive: true } : undefined, orderBy: { sortOrder: 'asc' } })).map((m) => this.toMethod(m));
  }

  private toMethod(m: ShippingMethod): AdminShippingMethod {
    return { id: m.id, code: m.code, name: m.name, description: m.description, price: str(m.price), freeAbove: strOrNull(m.freeAbove), minDays: m.minDays, maxDays: m.maxDays, isActive: m.isActive, sortOrder: m.sortOrder };
  }

  async saveShippingMethod(id: string | null, input: z.infer<typeof shippingMethodSchema>): Promise<AdminShippingMethod> {
    const clash = await this.prisma.shippingMethod.findUnique({ where: { code: input.code } });
    if (clash && clash.id !== id) throw conflict('CODE_TAKEN', 'That code already exists', { code: 'That code already exists' });
    if (id && !input.isActive && !(await this.prisma.shippingMethod.count({ where: { isActive: true, id: { not: id } } })))
      throw conflict('LAST_METHOD', 'Keep at least one delivery option active, or nobody can check out');
    const row = id ? await this.prisma.shippingMethod.update({ where: { id }, data: input }) : await this.prisma.shippingMethod.create({ data: input });
    return this.toMethod(row);
  }
}
