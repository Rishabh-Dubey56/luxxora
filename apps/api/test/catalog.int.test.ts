import sharp from 'sharp';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { World, type Client } from './helpers.js';

let w: World;
let admin: Client & { userId: string };
beforeAll(async () => {
  w = await World.boot();
  admin = await w.user('ADMIN');
});
afterAll(() => w.close());

const category = async (over: object = {}) => (await admin.post('/categories', { name: 'Audio', slug: `cat-${crypto.randomUUID().slice(0, 8)}`, ...over })).body;
const brand = async (over: object = {}) => (await admin.post('/brands', { name: `Brand ${crypto.randomUUID().slice(0, 8)}`, slug: `brand-${crypto.randomUUID().slice(0, 8)}`, ...over })).body;
let n = 0;
async function draft(over: Record<string, unknown> = {}) {
  n++;
  return {
    name: `Aura Headphones ${n}`, slug: `aura-headphones-${n}`, description: 'Wireless headphones with deep, quiet sound.', status: 'ACTIVE', brandId: over.brandId ?? (await brand()).id, categoryId: over.categoryId ?? (await category()).id,
    images: [{ url: '/media/a.webp', alt: 'Front', isCutout: true, variantSku: `AURA-${n}-BLK` }],
    variants: [{ sku: `AURA-${n}-BLK`, color: 'Black', colorHex: '#111111', price: 9999, compareAtPrice: 12_999, initialStock: 7 }, { sku: `AURA-${n}-WHT`, color: 'White', colorHex: '#ffffff', price: 10_499, initialStock: 0 }],
    ...over,
  };
}
const make = async (over: Record<string, unknown> = {}) => {
  const r = await admin.post('/products', await draft(over));
  if (r.status !== 201) throw new Error(JSON.stringify(r.body));
  return r.body;
};

describe('managing products', () => {
  it('creates a product with variants, stock and images, and shows it at once', async () => {
    const p = await make();
    expect(p.variants).toMatchObject([{ sku: expect.stringContaining('BLK'), onHand: 7, compareAtPrice: '12999.00' }, { onHand: 0 }]);
    const shown = (await w.guest().get(`/products/${p.slug}`)).body;
    expect(shown).toMatchObject({ price: '9999.00', compareAtPrice: '12999.00', discountPct: 23, priceVaries: true, inStock: true, variants: [{ available: 7 }, { available: 0 }] });
    expect(shown.images[0].variantId).toBe(p.variants[0].id);
    expect(await w.db.stockMovement.count({ where: { variantId: p.variants[0].id, type: 'RECEIPT', actorId: admin.userId } })).toBe(1);
    expect(await w.db.auditLog.count({ where: { entityId: p.id, action: 'product.create' } })).toBe(1);
  });

  it('changes only what was sent', async () => {
    const p = await make();
    const r = await admin.patch(`/products/${p.id}`, { tagline: 'Hear more' });
    expect(r.body).toMatchObject({ tagline: 'Hear more', name: p.name, status: 'ACTIVE', isReturnable: true });
    expect(r.body.variants).toHaveLength(2);
  });

  it('prices offers by the clock', async () => {
    const p = await make();
    const variants = p.variants.map(({ onHand: _o, reserved: _r, ...v }: Record<string, unknown>) => v);
    variants[0] = { ...variants[0], salePrice: 7999, saleEndsAt: new Date(Date.now() + 3_600_000) };
    expect((await admin.patch(`/products/${p.id}`, { variants })).status).toBe(200);
    const shown = (await w.guest().get(`/products/${p.slug}`)).body;
    expect(shown).toMatchObject({ price: '7999.00', compareAtPrice: '12999.00', saleEndsAt: expect.any(String) });
    expect((await w.guest().get(`/products?ids=${p.id}&maxPrice=8000`)).body.total).toBe(1);
  });

  it('explains what is wrong with a form', async () => {
    const bad = await admin.post('/products', await draft({ name: '', slug: 'Not A Slug', variants: [{ sku: 'A', price: 0, compareAtPrice: 1 }] }));
    expect(bad.status).toBe(400);
    expect(Object.keys(bad.body.fields)).toEqual(expect.arrayContaining(['name', 'slug', 'variants.0.sku', 'variants.0.price']));
    const p = await make();
    expect((await admin.post('/products', await draft({ slug: p.slug }))).body.fields).toHaveProperty('slug');
    const clash = await draft();
    expect((await admin.post('/products', { ...clash, variants: [{ sku: p.variants[0].sku, price: 5 }] })).body.fields).toEqual({ 'variants.0.sku': 'Already in use' });
    expect((await admin.post('/products', await draft({ modelUrl: 'javascript:alert(1)' }))).status).toBe(400);
  });

  it('hides drafts, and archives instead of deleting what was sold', async () => {
    const hidden = await make({ status: 'DRAFT' });
    expect((await w.guest().get(`/products/${hidden.slug}`)).status).toBe(404);
    expect((await admin.del(`/products/${hidden.id}`)).body).toEqual({ outcome: 'deleted' });
    const sold = await make();
    await w.order(await w.user(), [{ variantId: sold.variants[0].id }]);
    expect((await admin.del(`/products/${sold.id}`)).body).toEqual({ outcome: 'archived' });
    expect((await w.guest().get(`/products/${sold.slug}`)).status).toBe(404);
    expect(await w.db.product.count({ where: { id: sold.id } })).toBe(1);
  });

  it('switches off a sold variant that is removed, and deletes an unsold one', async () => {
    const p = await make();
    await w.order(await w.user(), [{ variantId: p.variants[0].id }]);
    const r = await admin.patch(`/products/${p.id}`, { variants: [{ sku: `NEW-${n}`, price: 500, initialStock: 1 }] });
    expect(r.body.variants.map((v: { sku: string; isActive: boolean }) => [v.sku, v.isActive]).sort()).toEqual([[p.variants[0].sku, false], [`NEW-${n}`, true]].sort());
    expect((await w.guest().get(`/products/${p.slug}`)).body.variants).toHaveLength(1);
  });
});

describe('shop listing', () => {
  it('filters, counts, sorts and pages', async () => {
    const parent = await category({ name: 'Sound' });
    const child = await category({ name: 'Earbuds', parentId: parent.id });
    const [b1, b2] = [await brand({ name: 'One' }), await brand({ name: 'Two' })];
    const mk = (price: number, over: object) => make({ categoryId: child.id, brandId: b1.id, ...over, variants: [{ sku: `S-${crypto.randomUUID().slice(0, 8)}`, price, compareAtPrice: price === 300 ? 600 : null, initialStock: price === 200 ? 0 : 3 }] });
    const [a, b, c] = [await mk(100, {}), await mk(200, { brandId: b2.id }), await mk(300, { categoryId: parent.id })];
    const g = w.guest();
    const get = async (q: string) => (await g.get(`/products?category=${parent.slug}&${q}`)).body;
    const ids = (r: { items: { id: string }[] }) => r.items.map((i) => i.id);

    const all = await get('sort=price-asc');
    expect(ids(all)).toEqual([a.id, b.id, c.id]);
    expect(all.facets).toMatchObject({ price: { min: 100, max: 300 }, brands: [{ name: 'One', count: 2 }, { name: 'Two', count: 1 }] });
    // Products in a subcategory count towards the category at the top of its branch.
    expect(all.facets.categories.filter((c: { slug: string }) => [parent.slug, child.slug].includes(c.slug))).toEqual([{ name: 'Sound', slug: parent.slug, count: 3 }]);
    expect(ids(await get('sort=price-desc&pageSize=2&page=2'))).toEqual([a.id]);
    expect(ids(await get(`brand=${b2.slug}`))).toEqual([b.id]);
    expect(ids(await get(`brand=${b1.slug},${b2.slug}&minPrice=150&maxPrice=250`))).toEqual([b.id]);
    expect(ids(await get('discount=50'))).toEqual([c.id]);
    expect(ids(await get('inStock=true&sort=price-asc'))).toEqual([a.id, c.id]);
    expect((await get('rating=4')).total).toBe(0);
    expect((await g.get(`/products?category=${child.slug}`)).body.total).toBe(2);
    expect((await g.get('/products?pageSize=1000')).status).toBe(400);
    expect((await g.get('/products?sort=price;drop table')).status).toBe(400);
  });

  it('finds products by part of a word, a typo or the brand, and treats input as text', async () => {
    const b = await brand({ name: 'Zephyrine' });
    const p = await make({ name: 'Nimbus Soundbar', brandId: b.id });
    const g = w.guest();
    const search = async (q: string) => (await g.get(`/products?q=${encodeURIComponent(q)}`)).body.items.map((i: { id: string }) => i.id);
    for (const q of ['nimb', 'soundbar', 'nimbas', 'zephyrine', 'NIMBUS sound']) expect([q, await search(q)]).toEqual([q, expect.arrayContaining([p.id])]);
    for (const q of ["'; DROP TABLE \"Product\"; --", '%', '&|!:*', '<script>']) expect([q, Array.isArray(await search(q))]).toEqual([q, true]);
    const s = (await g.get('/products/suggest?q=nimb')).body;
    expect(s.products[0]).toMatchObject({ slug: p.slug, brand: 'Zephyrine', price: '9999.00' });
    expect((await g.get('/products/suggest?q=zeph')).body.brands).toMatchObject([{ name: 'Zephyrine' }]);
  });

  it('suggests related products without the product itself', async () => {
    const c = await category();
    const [a, b] = [await make({ categoryId: c.id }), await make({ categoryId: c.id })];
    const list = (await w.guest().get(`/products/${a.slug}/related`)).body;
    expect(list[0].id).toBe(b.id);
    expect(list.map((x: { id: string }) => x.id)).not.toContain(a.id);
  });
});

describe('categories', () => {
  it('builds a tree, refuses loops and protects what is in use', async () => {
    const top = await category({ name: 'Top' });
    const sub = await category({ name: 'Sub', parentId: top.id });
    await make({ categoryId: sub.id });
    const tree = (await w.guest().get('/categories')).body;
    expect(tree.find((c: { id: string }) => c.id === top.id)).toMatchObject({ productCount: 1, children: [{ id: sub.id, productCount: 1 }] });
    expect((await admin.patch(`/categories/${top.id}`, { parentId: sub.id })).status).toBe(400);
    expect((await admin.del(`/categories/${sub.id}`)).status).toBe(409);
    expect((await admin.patch(`/categories/${sub.id}`, { isActive: false })).status).toBe(200);
    expect((await w.guest().get(`/categories/${sub.slug}`)).status).toBe(404);
  });
});

describe('uploads', () => {
  const send = async (client: Client, path: string, bytes: Buffer, name = 'x.png') => {
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(bytes)]), name);
    return client.post(path, form);
  };
  it('re-encodes images and drops their metadata', async () => {
    const photo = await sharp({ create: { width: 3000, height: 1500, channels: 3, background: '#8b5cf6' } }).jpeg().withExif({ IFD0: { Copyright: 'SECRET-LOCATION' } }).toBuffer();
    const r = await send(admin, '/admin/media/images', photo, '../../evil.php');
    expect(r.body).toMatchObject({ width: 2000, height: 1000, url: expect.stringMatching(/^\/media\/catalog\/[0-9a-f-]+\.webp$/) });
    const saved = await fetch(`${w.base.replace('/api/v1', '')}${r.body.url}`);
    expect(saved.headers.get('content-type')).toBe('image/webp');
    expect(saved.headers.get('x-content-type-options')).toBe('nosniff');
    expect(Buffer.from(await saved.arrayBuffer()).includes('SECRET-LOCATION')).toBe(false);
  });
  it('refuses anything that is not what it claims to be', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    for (const bad of [svg, Buffer.from('<?php system($_GET[0]);'), Buffer.alloc(0)]) expect((await send(admin, '/admin/media/images', bad)).status).toBe(400);
    expect((await send(admin, '/admin/media/images', Buffer.alloc(13 * 1024 * 1024))).status).toBe(413);
    expect((await send(admin, '/admin/media/models', svg, 'm.glb')).body.code).toBe('BAD_MODEL');
    const customer = await w.user();
    expect((await send(customer, '/admin/media/images', svg)).status).toBe(403);
    const png = await sharp({ create: { width: 10, height: 10, channels: 3, background: 'red' } }).png().toBuffer();
    expect((await send(customer, '/reviews/photos', png)).body.url).toMatch(/^\/media\/reviews\//);
    expect((await send(w.guest(), '/reviews/photos', png)).status).toBe(401);
  });
  it('takes a glTF model the shop can open, and says what is wrong with others', async () => {
    const glb = (extra: object = {}) => {
      const json = Buffer.from(JSON.stringify({ asset: { version: '2.0' }, ...extra }));
      const head = Buffer.alloc(20);
      head.write('glTF', 0, 'latin1');
      head.writeUInt32LE(2, 4);
      head.writeUInt32LE(20 + json.length, 8);
      head.writeUInt32LE(json.length, 12);
      head.write('JSON', 16, 'latin1');
      return Buffer.concat([head, json]);
    };
    expect((await send(admin, '/admin/media/models', glb({ extensionsRequired: ['KHR_draco_mesh_compression'] }), 'm.glb')).body.message).toContain('Draco');
    expect((await send(admin, '/admin/media/models', glb({ images: [{ uri: 'wood.png' }] }), 'm.glb')).body.message).toContain('one .glb file');
    const good = glb({ extensionsRequired: ['EXT_meshopt_compression'] });
    const r = await send(admin, '/admin/media/models', good, 'm.glb');
    expect(r.body.url).toMatch(/^\/media\/models\/.*\.glb$/);
    expect(await readFile(path.join(process.env.MEDIA_LOCAL_DIR!, r.body.url.replace('/media/', '')))).toEqual(good);
  });
});
