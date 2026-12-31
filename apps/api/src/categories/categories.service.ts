import { Injectable } from '@nestjs/common';
import type { Category } from '@luxora/database';
import type { BrandDto, CategoryDetail, CategoryDto } from '@luxora/shared-types';
import type { BrandInput, CategoryInput } from '@luxora/validation';
import { badRequest, conflict, notFound } from '../common/errors.js';
import { PrismaService } from '../common/prisma.service.js';
import { RedisService } from '../common/redis.service.js';

@Injectable()
export class CategoriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  /** Nested tree. A parent's product count includes its children. */
  async tree(includeInactive = false): Promise<CategoryDto[]> {
    return this.redis.cached('catalog', `categories:${includeInactive}`, 120, async () => {
      const [rows, counts] = await Promise.all([
        this.prisma.category.findMany({ where: includeInactive ? {} : { isActive: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
        this.prisma.product.groupBy({ by: ['categoryId'], where: { status: 'ACTIVE', brand: { isActive: true } }, _count: true }),
      ]);
      const count = new Map(counts.map((c) => [c.categoryId, c._count]));
      const build = (parentId: string | null): CategoryDto[] =>
        rows
          .filter((r) => r.parentId === parentId)
          .map((r) => {
            const children = build(r.id);
            return { ...this.fields(r), productCount: (count.get(r.id) ?? 0) + children.reduce((s, c) => s + c.productCount, 0), children };
          });
      return build(null);
    });
  }

  private fields(r: Category) {
    return { id: r.id, parentId: r.parentId, name: r.name, slug: r.slug, description: r.description, imageUrl: r.imageUrl, isActive: r.isActive, sortOrder: r.sortOrder };
  }

  async detail(slug: string): Promise<CategoryDetail> {
    const flat = (list: CategoryDto[]): CategoryDto[] => list.flatMap((c) => [c, ...flat(c.children)]);
    const all = flat(await this.tree());
    const found = all.find((c) => c.slug === slug);
    if (!found) throw notFound('Category');
    const row = await this.prisma.category.findUniqueOrThrow({ where: { id: found.id } });
    const parent = all.find((c) => c.id === found.parentId);
    return { ...found, parent: parent ? { name: parent.name, slug: parent.slug } : null, seoTitle: row.seoTitle, seoDescription: row.seoDescription };
  }

  async create(input: CategoryInput): Promise<Category> {
    await this.assertParent(null, input.parentId ?? null);
    await this.assertSlug(input.slug);
    const row = await this.prisma.category.create({ data: input });
    await this.redis.bump('catalog');
    return row;
  }

  async update(id: string, input: Partial<CategoryInput>): Promise<Category> {
    if (!(await this.prisma.category.findUnique({ where: { id } }))) throw notFound('Category');
    if (input.parentId !== undefined) await this.assertParent(id, input.parentId ?? null);
    if (input.slug) await this.assertSlug(input.slug, id);
    const row = await this.prisma.category.update({ where: { id }, data: input });
    await this.redis.bump('catalog');
    return row;
  }

  async remove(id: string): Promise<void> {
    const c = await this.prisma.category.findUnique({ where: { id }, include: { _count: { select: { products: true, children: true } } } });
    if (!c) throw notFound('Category');
    if (c._count.products || c._count.children) throw conflict('IN_USE', 'Move its products and subcategories first, or switch the category off');
    await this.prisma.category.delete({ where: { id } });
    await this.redis.bump('catalog');
  }

  private async assertSlug(slug: string, exceptId?: string) {
    if (await this.prisma.category.findFirst({ where: { slug, NOT: { id: exceptId } } })) throw conflict('SLUG_TAKEN', 'Another category uses this web address', { slug: 'Already in use' });
  }

  /** Two levels keep navigation simple and make cycles impossible. */
  private async assertParent(id: string | null, parentId: string | null) {
    if (!parentId) return;
    const parent = await this.prisma.category.findUnique({ where: { id: parentId } });
    const bad = (message: string) => badRequest('BAD_PARENT', message, { parentId: message });
    if (!parent) throw bad('Choose a valid parent');
    if (parent.id === id || parent.parentId) throw bad('Choose a top-level category as the parent');
    if (id && (await this.prisma.category.count({ where: { parentId: id } }))) throw bad('This category has subcategories, so it must stay at the top level');
  }

  // ───────────── brands

  async brands(includeInactive = false): Promise<BrandDto[]> {
    return this.redis.cached('catalog', `brands:${includeInactive}`, 120, async () => {
      const rows = await this.prisma.brand.findMany({
        where: includeInactive ? {} : { isActive: true },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        include: { _count: { select: { products: { where: { status: 'ACTIVE' } } } } },
      });
      return rows.map((b) => ({
        id: b.id, name: b.name, slug: b.slug, description: b.description, logoUrl: b.logoUrl, isActive: b.isActive, isFeatured: b.isFeatured, productCount: b._count.products,
      }));
    });
  }

  async createBrand(input: BrandInput) {
    const row = await this.prisma.brand.create({ data: input });
    await this.redis.bump('catalog');
    return row;
  }

  async updateBrand(id: string, input: Partial<BrandInput>) {
    const row = await this.prisma.brand.update({ where: { id }, data: input });
    await this.redis.bump('catalog');
    return row;
  }

  async removeBrand(id: string): Promise<void> {
    if (await this.prisma.product.count({ where: { brandId: id } })) throw conflict('IN_USE', 'This brand still has products. Switch it off instead.');
    await this.prisma.brand.delete({ where: { id } });
    await this.redis.bump('catalog');
  }
}
