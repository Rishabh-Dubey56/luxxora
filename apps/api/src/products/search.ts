import { Injectable } from '@nestjs/common';
import { Prisma } from '@luxora/database';
import type { Facets, Suggestion } from '@luxora/shared-types';
import type { ProductQuery, ProductSort } from '@luxora/validation';
import { str } from '../common/money.js';
import { PrismaService } from '../common/prisma.service.js';

interface SearchResult {
  ids: string[];
  total: number;
  facets: Facets;
}

/** Swap this binding for Meilisearch, OpenSearch or similar without touching the catalogue code. */
export abstract class SearchProvider {
  abstract search(query: ProductQuery): Promise<SearchResult>;
  abstract suggest(term: string): Promise<Suggestion>;
}

const { sql, join, raw } = Prisma;
type Dimension = 'category' | 'brand' | 'price';

/** Turns user text into a safe prefix query: "wire head" becomes 'wire':* & 'head':*. */
function prefixQuery(text: string): string {
  const words = text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  return words.slice(0, 8).map((w) => `${w}:*`).join(' & ');
}

@Injectable()
export class PostgresSearch extends SearchProvider {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  private match(q: string): Prisma.Sql {
    const prefix = prefixQuery(q);
    if (!prefix) return sql`false`;
    return sql`(p."searchVector" @@ (websearch_to_tsquery('english', ${q}) || to_tsquery('simple', ${prefix}))
      OR word_similarity(${q}, p."name") > 0.45)`;
  }

  /** `omit` drops one filter, so each facet counts what choosing another value would show. */
  private where(q: ProductQuery, omit?: Dimension): Prisma.Sql {
    const parts: Prisma.Sql[] = [sql`p."status" = 'ACTIVE'`, sql`b."isActive"`, sql`c."isActive"`];
    if (q.q) parts.push(this.match(q.q));
    if (q.ids.length) parts.push(sql`p."id"::text = ANY(${q.ids})`);
    if (q.category.length && omit !== 'category')
      parts.push(sql`p."categoryId" IN (
        WITH RECURSIVE tree AS (
          SELECT "id" FROM "Category" WHERE "slug" = ANY(${q.category})
          UNION ALL SELECT k."id" FROM "Category" k JOIN tree ON k."parentId" = tree."id")
        SELECT "id" FROM tree)`);
    if (q.brand.length && omit !== 'brand') parts.push(sql`b."slug" = ANY(${q.brand})`);
    if (omit !== 'price') {
      if (q.minPrice !== undefined) parts.push(sql`p."minPrice" >= ${q.minPrice}`);
      if (q.maxPrice !== undefined) parts.push(sql`p."minPrice" <= ${q.maxPrice}`);
    }
    if (q.rating) parts.push(sql`p."ratingAvg" >= ${q.rating}`);
    if (q.discount) parts.push(sql`p."maxDiscountPct" >= ${q.discount}`);
    if (q.inStock) parts.push(sql`p."inStock"`);
    return sql`FROM "Product" p JOIN "Brand" b ON b."id" = p."brandId" JOIN "Category" c ON c."id" = p."categoryId" WHERE ${join(parts, ' AND ')}`;
  }

  private order(sort: ProductSort, q?: string): Prisma.Sql {
    const tail = ', p."id"';
    if (sort === 'relevance' && q) {
      const prefix = prefixQuery(q) || 'x';
      return sql`ts_rank_cd(p."searchVector", websearch_to_tsquery('english', ${q}) || to_tsquery('simple', ${prefix})) + word_similarity(${q}, p."name") DESC, p."soldCount" DESC, p."id"`;
    }
    const by: Record<ProductSort, string> = {
      popular: 'p."soldCount" DESC, p."ratingCount" DESC',
      relevance: 'p."soldCount" DESC',
      newest: 'p."publishedAt" DESC NULLS LAST',
      'price-asc': 'p."minPrice" ASC',
      'price-desc': 'p."minPrice" DESC',
      rating: 'p."ratingAvg" DESC, p."ratingCount" DESC',
      discount: 'p."maxDiscountPct" DESC',
    };
    return raw(by[sort] + tail);
  }

  async search(q: ProductQuery): Promise<SearchResult> {
    const sort = q.sort ?? (q.q ? 'relevance' : 'popular');
    const [rows, count, categories, brands, price] = await Promise.all([
      this.prisma.$queryRaw<{ id: string }[]>`SELECT p."id" ${this.where(q)} ORDER BY ${this.order(sort, q.q)} LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}`,
      this.prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n ${this.where(q)}`,
      // Counted under the top category, so the list stays short however deep the tree grows.
      this.prisma.$queryRaw<Facets['categories']>`
        WITH RECURSIVE tree AS (
          SELECT "id", "id" AS root FROM "Category" WHERE "parentId" IS NULL
          UNION ALL SELECT k."id", tree.root FROM "Category" k JOIN tree ON k."parentId" = tree."id")
        SELECT r."name", r."slug", count(*)::int AS count FROM (SELECT p."categoryId" ${this.where(q, 'category')}) x
        JOIN tree ON tree."id" = x."categoryId" JOIN "Category" r ON r."id" = tree.root
        GROUP BY r."id" ORDER BY r."sortOrder", r."name"`,
      this.prisma.$queryRaw<Facets['brands']>`SELECT b."name", b."slug", count(*)::int AS count ${this.where(q, 'brand')} GROUP BY b."id" ORDER BY count DESC, b."name"`,
      this.prisma.$queryRaw<{ min: Prisma.Decimal | null; max: Prisma.Decimal | null }[]>`SELECT min(p."minPrice") AS min, max(p."minPrice") AS max ${this.where(q, 'price')}`,
    ]);
    return {
      ids: rows.map((r) => r.id),
      total: count[0]?.n ?? 0,
      facets: { categories, brands, price: { min: Math.floor(Number(price[0]?.min ?? 0)), max: Math.ceil(Number(price[0]?.max ?? 0)) } },
    };
  }

  async suggest(term: string): Promise<Suggestion> {
    const like = `%${term.replace(/[\\%_]/g, '\\$&')}%`;
    const [products, categories, brands] = await Promise.all([
      this.prisma.$queryRaw<{ slug: string; name: string; brand: string; image: string | null; price: Prisma.Decimal }[]>`
        SELECT p."slug", p."name", b."name" AS brand, p."minPrice" AS price,
          (SELECT i."url" FROM "ProductImage" i WHERE i."productId" = p."id" ORDER BY i."sortOrder" LIMIT 1) AS image
        FROM "Product" p JOIN "Brand" b ON b."id" = p."brandId" JOIN "Category" c ON c."id" = p."categoryId"
        WHERE p."status" = 'ACTIVE' AND b."isActive" AND c."isActive" AND ${this.match(term)}
        ORDER BY word_similarity(${term}, p."name") DESC, p."soldCount" DESC LIMIT 6`,
      this.prisma.category.findMany({ where: { isActive: true, name: { contains: term, mode: 'insensitive' } }, select: { slug: true, name: true }, take: 4 }),
      this.prisma.$queryRaw<{ slug: string; name: string }[]>`SELECT "slug", "name" FROM "Brand" WHERE "isActive" AND "name" ILIKE ${like} ORDER BY "name" LIMIT 4`,
    ]);
    return { products: products.map((p) => ({ ...p, price: str(p.price) })), categories, brands };
  }
}

