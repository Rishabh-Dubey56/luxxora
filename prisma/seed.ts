import { PERMISSIONS, ROLE_DEFINITIONS, ROLES, type PermissionKey, type RoleKey } from '@luxora/shared-types';
import argon2 from 'argon2';
import { createPrismaClient, Prisma, type OrderStatus, type User } from './src/index.js';
import { BRANDS, CATEGORIES } from './seed-data/categories.js';
import { PRODUCTS } from './seed-data/products.js';
import { DEMO_CUSTOMERS, DEMO_REVIEWS } from './seed-data/reviews.js';
import type { SeedColor, SeedProduct } from './seed-data/types.js';

/**
 * Fills an empty database. Safe to run again: rows that already exist are left as they are.
 *
 *   pnpm db:seed                  store setup, catalogue, homepage, and demo accounts, orders and reviews
 *   SEED_DEMO=false pnpm db:seed  store setup, catalogue and homepage only
 *   SEED_CATALOG=false            store setup only (roles, delivery options, homepage sections)
 *
 * Demo people, orders and reviews are never created when NODE_ENV is production.
 */
try {
  process.loadEnvFile(new URL('../.env', import.meta.url));
} catch {
  // Real environments pass variables directly.
}
const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set');
const isProd = process.env.NODE_ENV === 'production';
const withCatalog = process.env.SEED_CATALOG !== 'false';
const withDemo = withCatalog && !isProd && process.env.SEED_DEMO !== 'false';
const db = createPrismaClient(url);

const DAY = 86_400_000;
const now = Date.now();
const ago = (days: number) => new Date(now - days * DAY);

/** Same numbers on every run, so screenshots and tests are stable. */
let state = 20_261_231;
const random = () => {
  state = (state * 1_664_525 + 1_013_904_223) % 4_294_967_296;
  return state / 4_294_967_296;
};
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(random() * xs.length)]!;

async function setup() {
  for (const key of Object.keys(PERMISSIONS) as PermissionKey[]) await db.permission.upsert({ where: { key }, create: { key, description: PERMISSIONS[key] }, update: { description: PERMISSIONS[key] } });
  for (const key of ROLES) {
    const { name, description, permissions } = ROLE_DEFINITIONS[key];
    const role = await db.role.upsert({ where: { key }, create: { key, name, description }, update: { name, description } });
    const wanted = await db.permission.findMany({ where: { key: { in: permissions } }, select: { id: true } });
    await db.rolePermission.createMany({ data: wanted.map((p) => ({ roleId: role.id, permissionId: p.id })), skipDuplicates: true });
  }
  const methods = [
    { code: 'standard', name: 'Standard delivery', description: 'Tracked to your door', price: 99, freeAbove: 1999, minDays: 3, maxDays: 6, sortOrder: 0 },
    { code: 'express', name: 'Express delivery', description: 'Priority dispatch the same day', price: 249, freeAbove: null, minDays: 1, maxDays: 2, sortOrder: 1 },
  ];
  // Only for a new shop, so an option that staff changed or removed does not come back.
  if (!(await db.shippingMethod.count())) await db.shippingMethod.createMany({ data: methods });
  const sections: Prisma.HomeSectionCreateInput[] = [
    { type: 'CATEGORIES', title: 'Find your world', subtitle: 'Eight collections, one standard.', config: { limit: 8 } },
    { type: 'TRENDING', title: 'Trending now', subtitle: 'What people are choosing this month.', config: { limit: 8 } },
    { type: 'SPOTLIGHT', title: 'In the spotlight', subtitle: '', config: {} },
    { type: 'NEW_ARRIVALS', title: 'New arrivals', subtitle: 'Fresh from the studio.', config: { limit: 8 } },
    { type: 'BEST_SELLERS', title: 'Best sellers', subtitle: 'The pieces people come back for.', config: { limit: 8 } },
    { type: 'LIMITED_OFFERS', title: 'Limited-time offers', subtitle: 'These prices end when the clock does.', config: { limit: 4 } },
    { type: 'EXCLUSIVE_DEALS', title: 'Exclusive deals', subtitle: 'Our deepest price cuts right now.', config: { limit: 8 } },
    { type: 'BRANDS', title: 'Featured brands', subtitle: '', config: { limit: 8 } },
    { type: 'TESTIMONIALS', title: 'Worn, used and loved', subtitle: 'From people who bought it here.', config: { limit: 6 } },
    { type: 'NEWSLETTER', title: 'Be first to know', subtitle: 'New arrivals and private offers, about twice a month.', config: {} },
  ];
  for (const [i, s] of sections.entries()) await db.homeSection.upsert({ where: { type: s.type }, create: { ...s, sortOrder: i * 10 }, update: {} });
}

const image = (p: SeedProduct, c: SeedColor, kind: 'front' | 'alt' | 'stage') => `/products/${p.slug}-${c.key}-${kind}.webp`;
const skuOf = (p: SeedProduct, c: SeedColor, size?: string) =>
  [p.slug.split('-').map((w) => (/\d/.test(w) ? w : w.slice(0, 3))).join('-'), c.key.slice(0, 3), size?.replace(/[^A-Za-z0-9]/g, '')].filter(Boolean).join('-').toUpperCase();

async function catalog() {
  for (const [i, c] of CATEGORIES.entries()) {
    const parent = await db.category.upsert({
      where: { slug: c.slug },
      create: { slug: c.slug, name: c.name, description: c.description, imageUrl: `/products/${c.cover}-front.webp`, sortOrder: i * 10, seoTitle: `${c.name} online`, seoDescription: c.description },
      update: {},
    });
    for (const [j, child] of c.children.entries()) await db.category.upsert({ where: { slug: child.slug }, create: { ...child, parentId: parent.id, sortOrder: j * 10 }, update: {} });
  }
  for (const [i, { featured, ...b }] of BRANDS.entries()) await db.brand.upsert({ where: { slug: b.slug }, create: { ...b, isFeatured: featured, sortOrder: i * 10 }, update: {} });

  const categories = new Map((await db.category.findMany({ include: { parent: true } })).map((c) => [c.slug, c]));
  const brands = new Map((await db.brand.findMany()).map((b) => [b.slug, b]));
  for (const p of PRODUCTS) {
    if (await db.product.findUnique({ where: { slug: p.slug } })) continue;
    const category = categories.get(p.category)!;
    const brand = brands.get(p.brand)!;
    const saleEndsAt = p.offer ? new Date(now + p.offer.days * DAY) : null;
    const list = p.mrp ?? p.price;
    const [lead] = p.colors;
    await db.product.create({
      data: {
        slug: p.slug, name: p.name, tagline: p.tagline, description: p.description, brandId: brand.id, categoryId: category.id, status: 'ACTIVE',
        specs: p.specs.map(([group, label, value]) => ({ group, label, value })), highlights: p.highlights, tags: p.tags, modelUrl: `/models/${p.slug}.glb`,
        taxRate: 18, hsnCode: p.hsn, isFeatured: !!p.featured, isReturnable: p.returnable ?? true, publishedAt: ago(p.age), createdAt: ago(p.age),
        minPrice: p.offer?.price ?? p.price, maxDiscountPct: Math.floor(((list - (p.offer?.price ?? p.price)) / list) * 100), inStock: true,
        searchText: [brand.name, category.name, category.parent?.name, ...p.tags].filter(Boolean).join(' '),
        seoTitle: `${p.name} by ${brand.name}`.slice(0, 70), seoDescription: p.tagline,
        variants: {
          create: p.colors.flatMap((c, i) =>
            (p.sizes ?? [{ label: '' }]).map((s, j) => {
              const extra = 'extra' in s ? (s.extra ?? 0) : 0;
              // The last colour of a few items runs low, so stock warnings and filters have something to show.
              const onHand = i === p.colors.length - 1 && p.stock % 4 === 0 ? Math.max(2, Math.floor(p.stock / 10)) : p.stock;
              return {
                sku: skuOf(p, c, s.label), color: c.name, colorHex: c.hex, size: s.label || null, price: p.price + extra, compareAtPrice: p.mrp ? p.mrp + extra : null,
                salePrice: p.offer ? p.offer.price + extra : null, saleStartsAt: p.offer ? ago(1) : null, saleEndsAt, sortOrder: i * 10 + j,
                inventory: { create: { onHand, lowStockThreshold: Math.min(8, Math.max(3, Math.floor(p.stock / 6))) } },
                movements: { create: { type: 'RECEIPT' as const, onHandDelta: onHand, onHandAfter: onHand, reservedAfter: 0, reason: 'Opening stock', createdAt: ago(p.age) } },
              };
            }),
          ),
        },
      },
    });
    const product = await db.product.findUniqueOrThrow({ where: { slug: p.slug }, include: { variants: { orderBy: { sortOrder: 'asc' } } } });
    // One picture belongs to one variant row, so colours with several sizes repeat theirs for each size.
    const perVariant = product.variants.map((v) => ({ variantId: v.id, color: p.colors.find((c) => c.name === v.color)! }));
    await db.productImage.createMany({
      data: [
        ...perVariant.map(({ variantId, color }) => ({ variantId, url: image(p, color, 'front'), alt: `${p.name} in ${color.name}`, isCutout: true })),
        { variantId: null, url: image(p, lead!, 'alt'), alt: `${p.name} from another angle`, isCutout: true },
        { variantId: null, url: image(p, lead!, 'stage'), alt: `${p.name} on a glowing platform`, isCutout: false },
      ].map((x, sortOrder) => ({ ...x, productId: product.id, sortOrder })),
    });
  }

  const headphones = categories.get('headphones')!;
  const coupons: Prisma.CouponCreateInput[] = [
    { code: 'WELCOME10', description: '10% off your first order, up to ₹2,000', type: 'PERCENT', value: 10, maxDiscount: 2000, minOrderAmount: 999, perUserLimit: 1 },
    { code: 'EXTRA500', description: '₹500 off orders of ₹4,999 or more', type: 'FIXED', value: 500, minOrderAmount: 4999, perUserLimit: 3 },
    { code: 'AUDIO15', description: '15% off headphones, up to ₹4,000', type: 'PERCENT', value: 15, maxDiscount: 4000, perUserLimit: 1, usageLimit: 500, categories: { connect: { id: headphones.id } } },
  ];
  for (const c of coupons) await db.coupon.upsert({ where: { code: c.code }, create: c, update: {} });

  if (!(await db.banner.count())) {
    const id = async (slug: string) => (await db.product.findUniqueOrThrow({ where: { slug }, select: { id: true } })).id;
    await db.banner.createMany({
      data: [
        { placement: 'HERO', eyebrow: 'Next-gen audio', title: 'Wireless Headphones', subtitle: 'Immersive sound. Ultimate comfort. Designed for your lifestyle.', ctaLabel: 'Shop Now', ctaHref: '/shop', secondaryLabel: 'Explore Collection', secondaryHref: '/category/headphones', imageUrl: '/hero/auralis-aura-one.webp', productId: await id('auralis-aura-one'), sortOrder: 0 },
        { placement: 'HERO', eyebrow: 'Spatial computing', title: 'See Beyond the Screen', subtitle: '4K to each eye. Hands free. Your next room is not a room.', ctaLabel: 'Shop Now', ctaHref: '/product/voltara-vision-one', secondaryLabel: 'Explore Collection', secondaryHref: '/category/electronics', imageUrl: '/hero/voltara-vision-one.webp', productId: await id('voltara-vision-one'), sortOrder: 10 },
        { placement: 'HERO', eyebrow: 'Smart watches', title: 'Time, Reimagined', subtitle: 'Your heart, your sleep and your day on one bright sapphire screen.', ctaLabel: 'Shop Now', ctaHref: '/product/chronova-s2', secondaryLabel: 'Explore Collection', secondaryHref: '/category/smart-watches', imageUrl: '/hero/chronova-s2.webp', productId: await id('chronova-s2'), sortOrder: 20 },
        { placement: 'PROMO', eyebrow: 'Home accessories', title: 'Lift the light', subtitle: 'Halo turns on when two small magnets meet in mid-air.', ctaLabel: 'See the lamp', ctaHref: '/product/lumeo-halo-lamp', imageUrl: '/products/lumeo-halo-lamp-black-stage.webp', productId: await id('lumeo-halo-lamp'), sortOrder: 0 },
        { placement: 'PROMO', eyebrow: 'Gaming', title: 'Type like rain', subtitle: 'Strike 75, with switches you tune key by key.', ctaLabel: 'Meet the keyboard', ctaHref: '/product/phantix-strike-75', imageUrl: '/products/phantix-strike-75-black-stage.webp', productId: await id('phantix-strike-75'), sortOrder: 10 },
      ],
    });
  }
}

const STAFF: [string, string, RoleKey][] = [
  ['Super Admin', 'super', 'SUPER_ADMIN'],
  ['Store Admin', 'admin', 'ADMIN'],
  ['Product Manager', 'products', 'PRODUCT_MANAGER'],
  ['Order Manager', 'orders', 'ORDER_MANAGER'],
  ['Inventory Manager', 'inventory', 'INVENTORY_MANAGER'],
  ['Support Manager', 'support', 'SUPPORT_MANAGER'],
];

async function demo() {
  if (await db.user.findUnique({ where: { email: 'super@luxora.test' } })) return;
  const password = process.env.SEED_PASSWORD ?? 'Luxora-demo-2026';
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 });
  const roles = new Map((await db.role.findMany()).map((r) => [r.key, r.id]));
  const customerRole = { roleId: roles.get('CUSTOMER')! };
  for (const [name, local, role] of STAFF)
    await db.user.create({ data: { name, email: `${local}@luxora.test`, passwordHash, emailVerifiedAt: ago(90), createdAt: ago(90), roles: { create: [customerRole, { roleId: roles.get(role)! }] } } });
  const address = (name: string, line1: string, city: string, st: string, postalCode: string, phone: string) => ({ fullName: name, phone, line1, line2: null, landmark: null, city, state: st, postalCode, country: 'IN' });
  const asha = await db.user.create({
    data: {
      name: 'Asha Verma', email: 'customer@luxora.test', phone: '+919876543210', passwordHash, emailVerifiedAt: ago(40), createdAt: ago(40), roles: { create: customerRole },
      addresses: { create: { ...address('Asha Verma', '12 Residency Road', 'Bengaluru', 'Karnataka', '560025', '+919876543210'), label: 'Home', isDefault: true } },
    },
  });

  // Fictional shoppers. They have no password, so nobody can sign in as them.
  const people: { user: User; ship: ReturnType<typeof address> }[] = [];
  for (const [i, [name, local, line1, city, st, pin]] of DEMO_CUSTOMERS.entries()) {
    const phone = `+9198${String(10_000_000 + i * 713_131).slice(0, 8)}`;
    const ship = address(name, line1, city, st, pin, phone);
    const user = await db.user.create({ data: { name, email: `${local}@example.com`, phone, emailVerifiedAt: ago(100), createdAt: ago(95 - i * 6), roles: { create: customerRole }, addresses: { create: { ...ship, label: 'Home', isDefault: true } } } });
    people.push({ user, ship });
  }
  const products = await db.product.findMany({ include: { variants: { orderBy: { sortOrder: 'asc' }, include: { images: true } }, brand: true } });
  const bySlug = new Map(products.map((p) => [p.slug, p]));
  type Product = (typeof products)[number];

  let serial = 0;
  /** Writes one finished order. Every demo order is cash on delivery, so no online payment is ever invented. */
  async function order(who: (typeof people)[number], items: { product: Product; quantity: number }[], days: number, status: OrderStatus) {
    const created = ago(days);
    const at = (extra: number) => new Date(Math.min(created.getTime() + extra * DAY, now - 60_000));
    const lines = items.map(({ product, quantity }) => {
      const variant = product.variants[0]!;
      const total = variant.price.times(quantity);
      return { product, variant, quantity, total, tax: total.times(18).dividedBy(118).toDecimalPlaces(2) };
    });
    const subtotal = lines.reduce((s, l) => s.plus(l.total), new Prisma.Decimal(0));
    const fee = new Prisma.Decimal(subtotal.greaterThanOrEqualTo(1999) ? 0 : 99);
    const total = subtotal.plus(fee);
    const path: OrderStatus[] = ['PENDING', 'CONFIRMED', 'PROCESSING', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED'];
    const steps = status === 'CANCELLED' ? (['PENDING', 'CONFIRMED', 'CANCELLED'] as OrderStatus[]) : path.slice(0, path.indexOf(status) + 1);
    const when: Record<string, number> = { PENDING: 0, CONFIRMED: 0.05, PROCESSING: 0.4, PACKED: 0.8, SHIPPED: 1.2, OUT_FOR_DELIVERY: 3.6, DELIVERED: 4, CANCELLED: 0.3 };
    const text: Record<string, string> = { PENDING: 'Order placed. Waiting for you to confirm cash on delivery.', CONFIRMED: 'Cash on delivery confirmed', PROCESSING: 'Processing.', PACKED: 'Packed.', SHIPPED: 'Shipped with BlueRoute, tracking BR', OUT_FOR_DELIVERY: 'Out for delivery.', DELIVERED: 'Delivered.', CANCELLED: 'Cancelled: Changed my mind' };
    const sold = steps.includes('CONFIRMED') && status !== 'CANCELLED';
    const delivered = status === 'DELIVERED';
    const code = String(++serial).padStart(4, '0');
    const tracking = `BR9${code}77${code.slice(-2)}`;
    const row = await db.order.create({
      data: {
        number: `LX${created.toISOString().slice(2, 10).replaceAll('-', '')}-D${code}`, userId: who.user.id, status, paymentMethod: 'COD', paymentStatus: delivered ? 'PAID' : 'COD_DUE', stockState: status === 'CANCELLED' ? 'RELEASED' : sold ? 'COMMITTED' : 'RESERVED',
        subtotal, shippingFee: fee, total, taxIncluded: lines.reduce((s, l) => s.plus(l.tax), new Prisma.Decimal(0)), customerName: who.user.name, customerEmail: who.user.email, customerPhone: who.user.phone!, shippingAddress: who.ship,
        shippingMethodCode: 'standard', shippingMethodName: 'Standard delivery', estimatedFrom: new Date(created.getTime() + 3 * DAY), estimatedTo: new Date(created.getTime() + 6 * DAY), idempotencyKey: `demo-order-${code}`,
        reservationExpiresAt: status === 'PENDING' ? new Date(created.getTime() + 2 * DAY) : null, confirmedAt: steps.includes('CONFIRMED') ? at(0.05) : null, deliveredAt: delivered ? at(4) : null, cancelledAt: status === 'CANCELLED' ? at(0.3) : null, cancelReason: status === 'CANCELLED' ? 'Changed my mind' : null, createdAt: created,
        items: { create: lines.map((l) => ({ productId: l.product.id, variantId: l.variant.id, productName: l.product.name, productSlug: l.product.slug, brandName: l.product.brand.name, variantLabel: [l.variant.color, l.variant.size].filter(Boolean).join(' / '), sku: l.variant.sku, imageUrl: l.variant.images[0]?.url, unitPrice: l.variant.price, compareAtPrice: l.variant.compareAtPrice, quantity: l.quantity, taxRate: 18, taxIncluded: l.tax, lineTotal: l.total, hsnCode: l.product.hsnCode, isReturnable: l.product.isReturnable })) },
        events: { create: [...steps.map((s, i) => ({ fromStatus: steps[i - 1] ?? null, toStatus: s, message: s === 'SHIPPED' ? `Shipped with BlueRoute, tracking ${tracking}.` : text[s]!, createdAt: at(when[s]!) })), { message: 'Demonstration order created by the seed script.', isPublic: false, createdAt: created }] },
        payments: { create: { provider: 'COD', amount: total, receipt: `demo-${code}`, status: delivered ? 'CAPTURED' : status === 'CANCELLED' ? 'CANCELLED' : 'CREATED', capturedAt: delivered ? at(4) : null, instrument: delivered ? 'cash' : null, createdAt: created } },
        shipments: steps.includes('SHIPPED') ? { create: { carrier: 'BlueRoute', trackingNumber: tracking, shippedAt: at(1.2), deliveredAt: delivered ? at(4) : null, createdAt: at(1.2) } } : undefined,
      },
      include: { items: true },
    });
    for (const l of lines) {
      if (status === 'CANCELLED') continue;
      // The units come out of extra opening stock, so today's availability matches the catalogue file.
      const inv = await db.inventory.findUniqueOrThrow({ where: { variantId: l.variant.id } });
      if (sold) {
        await db.stockMovement.updateMany({ where: { variantId: l.variant.id, type: 'RECEIPT' }, data: { onHandDelta: { increment: l.quantity }, onHandAfter: { increment: l.quantity } } });
        await db.stockMovement.create({ data: { variantId: l.variant.id, type: 'SALE', onHandDelta: -l.quantity, reservedDelta: -l.quantity, onHandAfter: inv.onHand, reservedAfter: 0, orderId: row.id, createdAt: at(0.05) } });
        await db.product.update({ where: { id: l.product.id }, data: { soldCount: { increment: l.quantity } } });
      } else {
        await db.inventory.update({ where: { variantId: l.variant.id }, data: { reserved: { increment: l.quantity } } });
        await db.stockMovement.create({ data: { variantId: l.variant.id, type: 'RESERVATION', reservedDelta: l.quantity, onHandAfter: inv.onHand, reservedAfter: inv.reserved + l.quantity, orderId: row.id, createdAt: created } });
      }
    }
    return row;
  }

  // Delivered orders that the reviews belong to.
  const featured = new Set(['auralis-aura-one:0', 'vertiq-air-14:0', 'noctelle-meridian:1', 'phantix-strike-75:0', 'lumeo-halo-lamp:0', 'voltara-lumen-r7:0']);
  let turn = 0;
  for (const [slug, reviews] of Object.entries(DEMO_REVIEWS)) {
    const product = bySlug.get(slug)!;
    const shelf = (now - product.publishedAt!.getTime()) / DAY;
    for (const [i, [rating, title, body]] of reviews.entries()) {
      const who = people[turn++ % people.length]!;
      const days = Math.max(6, shelf * (0.95 - i * 0.2));
      const row = await order(who, [{ product, quantity: 1 }], days, 'DELIVERED');
      await db.review.create({ data: { productId: product.id, userId: who.user.id, orderItemId: row.items[0]!.id, rating, title, body, status: 'APPROVED', isFeatured: featured.has(`${slug}:${i}`), helpfulCount: 0, createdAt: new Date(Math.min(now - 3_600_000, row.deliveredAt!.getTime() + (1 + random()) * DAY * 0.5)) } });
    }
    const agg = await db.review.aggregate({ where: { productId: product.id }, _avg: { rating: true }, _count: true });
    await db.product.update({ where: { id: product.id }, data: { ratingAvg: Number((agg._avg.rating ?? 0).toFixed(2)), ratingCount: agg._count } });
  }

  // A steady flow of everyday orders at different stages.
  const everyday = products.filter((p) => p.minPrice.lessThan(35_000));
  const stages: [number, OrderStatus][] = [
    ...Array.from({ length: 34 }, (_, i): [number, OrderStatus] => [5 + i * 1.7, i % 11 === 6 ? 'CANCELLED' : 'DELIVERED']),
    [4.2, 'OUT_FOR_DELIVERY'], [3.8, 'OUT_FOR_DELIVERY'], [3.1, 'SHIPPED'], [2.6, 'SHIPPED'], [2.2, 'SHIPPED'], [1.6, 'PACKED'], [1.3, 'PACKED'], [0.9, 'PROCESSING'], [0.7, 'PROCESSING'], [0.5, 'CONFIRMED'], [0.3, 'CONFIRMED'], [0.12, 'PENDING'], [0.05, 'PENDING'],
  ];
  for (const [days, status] of stages) {
    const items = new Map<string, { product: Product; quantity: number }>();
    for (let n = random() < 0.4 ? 2 : 1; n > 0; n--) {
      const product = pick(everyday);
      if (product.publishedAt! < ago(days)) items.set(product.id, { product, quantity: random() < 0.2 ? 2 : 1 });
    }
    if (!items.size) items.set('x', { product: bySlug.get('noctelle-slimfold')!, quantity: 1 });
    await order(pick(people), [...items.values()], days, status);
  }

  // The demo customer has an order at each stage worth trying: old, returnable, on the road and cancelled.
  const own = { user: asha, ship: address('Asha Verma', '12 Residency Road', 'Bengaluru', 'Karnataka', '560025', '+919876543210') };
  for (const [slug, days, status] of [['noctelle-meridian', 38, 'DELIVERED'], ['lumeo-halo-lamp', 21, 'CANCELLED'], ['phantix-strike-75', 6, 'DELIVERED'], ['auralis-pulse-buds', 3.7, 'OUT_FOR_DELIVERY']] as const)
    await order(own, [{ product: bySlug.get(slug)!, quantity: 1 }], days, status);

  // Something for each back-office queue.
  const packed = await db.order.findFirstOrThrow({ where: { status: 'PACKED' }, orderBy: { createdAt: 'desc' } });
  const wish = { reason: 'I ordered the wrong colour', at: ago(0.1) };
  await db.order.update({
    where: { id: packed.id },
    data: { cancelRequestedAt: wish.at, cancelRequestReason: wish.reason, events: { create: { message: `Cancellation requested: ${wish.reason}`, actorType: 'CUSTOMER', actorId: packed.userId, createdAt: wish.at } } },
  });
  const bought = await db.orderItem.findMany({ where: { order: { status: 'DELIVERED' }, review: null, productId: { not: null } }, include: { order: true }, orderBy: { id: 'desc' } });
  for (const item of bought) {
    if (await db.review.count({ where: { productId: item.productId!, userId: item.order.userId } })) continue;
    await db.review.create({ data: { productId: item.productId!, userId: item.order.userId, orderItemId: item.id, rating: 4, title: 'Good so far', body: 'Arrived quickly and well packed. I will update this review after a month of use.', status: 'PENDING' } });
    break;
  }
  await db.supportTicket.create({
    data: { number: 'T-DEMO0001', userId: people[2]!.user.id, name: people[2]!.user.name, email: people[2]!.user.email, topic: 'Product question', subject: 'Will the Air 14 drive two monitors?', messages: { create: { authorType: 'CUSTOMER', authorId: people[2]!.user.id, body: 'I would like to connect two 4K monitors to the Air 14 at the same time. Is that possible with the two Thunderbolt ports?' } } },
  });
  await db.newsletterSubscriber.createMany({ data: people.slice(0, 7).map(({ user }, i) => ({ email: user.email, status: 'SUBSCRIBED' as const, source: 'website', confirmedAt: ago(40 - i * 4), createdAt: ago(40 - i * 4) })) });
  console.log(`Demo accounts (password ${password}): customer@luxora.test, ${STAFF.map(([, local]) => `${local}@luxora.test`).join(', ')}`);
}

try {
  await setup();
  if (withCatalog) await catalog();
  if (withDemo) await demo();
  if (withCatalog) {
    const [products, orders, reviews] = await Promise.all([db.product.count(), db.order.count(), db.review.count()]);
    console.log(`Seed finished: ${products} products, ${orders} orders, ${reviews} reviews.`);
  } else console.log('Roles, permissions, delivery options and homepage sections are in place.');
} finally {
  await db.$disconnect();
}
