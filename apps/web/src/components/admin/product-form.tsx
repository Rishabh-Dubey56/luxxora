'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useFieldArray } from 'react-hook-form';
import { ArrowLeft, ArrowRight, Box, ChevronDown, ExternalLink, Plus, Trash2, Upload } from 'lucide-react';
import type { AdminProductDetail, BrandDto, CategoryDto } from '@luxora/shared-types';
import { productSchema, type ProductFormValues } from '@luxora/validation';
import { api, messageOf } from '@/lib/api';
import { cn } from '@/lib/cn';
import { rupees } from '@/lib/format';
import { useApiForm } from '@/lib/use-api-form';
import { Badge, ErrorState, Skeleton } from '../ui/bits';
import { Button, IconButton } from '../ui/button';
import { ConfirmButton } from '../ui/confirm';
import { Checkbox, Field, FormError, Input, Select, Switch, Textarea } from '../ui/form';
import { toast } from '../ui/toast';
import { CategoryOptions, FormSection, slugify, toLocalInput, UploadButton, useCategories } from './fields';
import { adminKey, AdminHead } from './kit';
import { useBrands } from './products';
import { useCan } from './shell';

const NEW_VARIANT = { sku: '', color: '', colorHex: '', size: '', attributes: {}, price: '', compareAtPrice: '', salePrice: '', saleStartsAt: '', saleEndsAt: '', isActive: true, initialStock: 0, lowStockThreshold: 5 } as unknown as ProductFormValues['variants'][number];

function toForm(p: AdminProductDetail): ProductFormValues {
  const sku = new Map(p.variants.map((v) => [v.id, v.sku]));
  return {
    name: p.name, slug: p.slug, tagline: p.tagline, description: p.description, brandId: p.brandId, categoryId: p.categoryId, status: p.status, specs: p.specs, highlights: p.highlights, tags: p.tags, modelUrl: p.modelUrl ?? '',
    taxRate: Number(p.taxRate), hsnCode: p.hsnCode ?? '', isFeatured: p.isFeatured, isReturnable: p.isReturnable, seoTitle: p.seoTitle ?? '', seoDescription: p.seoDescription ?? '',
    images: p.images.map((i) => ({ url: i.url, alt: i.alt, isCutout: i.isCutout, variantSku: (i.variantId && sku.get(i.variantId)) || '' })),
    variants: p.variants.map((v) => ({ id: v.id, sku: v.sku, color: v.color ?? '', colorHex: v.colorHex ?? '', size: v.size ?? '', attributes: v.attributes, price: v.price, compareAtPrice: v.compareAtPrice ?? '', salePrice: v.salePrice ?? '', saleStartsAt: toLocalInput(v.saleStartsAt), saleEndsAt: toLocalInput(v.saleEndsAt), isActive: v.isActive, initialStock: 0, lowStockThreshold: v.lowStockThreshold })),
  };
}

const EMPTY = { name: '', slug: '', tagline: '', description: '', brandId: '', categoryId: '', status: 'DRAFT', specs: [], highlights: [], tags: [], modelUrl: '', taxRate: 18, hsnCode: '', isFeatured: false, isReturnable: true, seoTitle: '', seoDescription: '', images: [], variants: [NEW_VARIANT] } as ProductFormValues;

function Form({ product, brands, categories }: { product: AdminProductDetail | null; brands: BrandDto[]; categories: CategoryDto[] }) {
  const router = useRouter();
  const client = useQueryClient();
  const can = useCan();
  const locked = !can('products:write');
  const form = useApiForm(productSchema, {
    defaultValues: product ? toForm(product) : EMPTY,
    onSubmit: async (v) => {
      const saved = await api<AdminProductDetail>(product ? `/products/${product.id}` : '/products', { method: product ? 'PATCH' : 'POST', body: v });
      await client.invalidateQueries({ queryKey: adminKey('/admin/products') });
      toast.ok(product ? 'Product saved' : 'Product added');
      if (product) client.setQueryData(['admin', 'product', product.id], saved);
      else router.replace(`/admin/products/${saved.id}`);
    },
  });
  const { register, err, setValue, control } = form;
  const variants = useFieldArray({ control, name: 'variants', keyName: 'key' });
  const specs = useFieldArray({ control, name: 'specs', keyName: 'key' });
  const images = useFieldArray({ control, name: 'images', keyName: 'key' });
  const v = form.watch();
  const [slugTouched, setSlugTouched] = useState(!!product);
  useEffect(() => {
    if (!slugTouched) setValue('slug', slugify(v.name ?? ''));
  }, [v.name, slugTouched, setValue]);
  const [lines, setLines] = useState({ highlights: (product?.highlights ?? []).join('\n'), tags: (product?.tags ?? []).join(', ') });
  const errors = form.formState.errors;
  const stock = new Map(product?.variants.map((x) => [x.id, x]));

  return (
    <form noValidate onSubmit={form.submit}>
      <AdminHead
        back={{ label: 'Products', href: '/admin/products' }}
        title={product ? product.name : 'Add a product'}
        aside={
          <>
            {product?.status === 'ACTIVE' && <Link href={`/product/${product.slug}`} target="_blank" className="inline-flex items-center gap-2 px-2 text-sm font-semibold text-neon hover:underline">See it in the shop<ExternalLink className="size-4" aria-hidden /></Link>}
            {product && !locked && (
              <ConfirmButton variant="ghost" title={`Delete ${product.name}?`} body="A product someone has ordered is archived instead, so past orders keep their details." action="Delete" onConfirm={async () => {
                const { outcome } = await api<{ outcome: string }>(`/products/${product.id}`, { method: 'DELETE' });
                await client.invalidateQueries({ queryKey: adminKey('/admin/products') });
                toast.ok(outcome === 'deleted' ? 'Product deleted' : 'Product archived, because it has orders');
                router.replace('/admin/products');
              }}>Delete</ConfirmButton>
            )}
            {!locked && <Button type="submit" loading={form.busy}>{product ? 'Save changes' : 'Add product'}</Button>}
          </>
        }
      />
      <fieldset disabled={locked} className="grid items-start gap-6 xl:grid-cols-[1fr_21rem]">
        <div className="min-w-0 space-y-6">
          {(form.formError || Object.keys(errors).length > 0) && <FormError>{form.formError ?? 'Some fields need another look. They are marked in red.'}</FormError>}
          <FormSection title="Basics">
            <Field label="Name" error={err('name')}><Input {...register('name')} /></Field>
            <Field label="Web address" error={err('slug')} hint={`/product/${v.slug || '...'}`}><Input {...register('slug', { onChange: () => setSlugTouched(true) })} /></Field>
            <Field label="Short line" optional hint="Sits under the name on cards and on the product page." error={err('tagline')}><Input {...register('tagline')} /></Field>
            <Field label="Description" error={err('description')}><Textarea rows={7} {...register('description')} /></Field>
            <Field label="Highlights" optional hint="One per line, up to ten." error={err('highlights')}><Textarea rows={4} value={lines.highlights} onChange={(e) => { setLines({ ...lines, highlights: e.target.value }); setValue('highlights', e.target.value.split('\n').map((x) => x.trim()).filter(Boolean), { shouldDirty: true }); }} /></Field>
          </FormSection>

          <FormSection title="Pictures" text="The first picture leads. Pictures tied to an option show when a shopper picks it. Tick cutout for pictures with a see-through background.">
            {images.fields.length > 0 && (
              <ul className="grid gap-4 sm:grid-cols-2">
                {images.fields.map((image, i) => (
                  <li key={image.key} className="flex gap-4 rounded-lg border border-line p-3">
                    <span className="plinth relative size-24 shrink-0 overflow-hidden rounded-md bg-card"><Image src={image.url} alt="" fill sizes="96px" className="object-contain p-1.5" />{i === 0 && <Badge tone="solid" className="absolute top-1 left-1">First</Badge>}</span>
                    <div className="min-w-0 flex-1 space-y-2">
                      <Input aria-label={`Description of picture ${i + 1}`} placeholder="Describe the picture" className="h-9 text-sm" {...register(`images.${i}.alt`)} />
                      <Select aria-label={`Option shown in picture ${i + 1}`} className="h-9 text-sm" {...register(`images.${i}.variantSku`)}><option value="">All options</option>{v.variants?.filter((x) => x.sku).map((x) => <option key={x.sku} value={x.sku}>{[x.color, x.size].filter(Boolean).join(', ') || x.sku}</option>)}</Select>
                      <div className="flex items-center justify-between">
                        <Checkbox className="[&_label]:text-sm" {...register(`images.${i}.isCutout`)}>Cutout</Checkbox>
                        <span className="flex"><IconButton label={`Move picture ${i + 1} earlier`} disabled={!i} className="size-8" onClick={() => images.move(i, i - 1)}><ArrowLeft className="size-4" aria-hidden /></IconButton><IconButton label={`Move picture ${i + 1} later`} disabled={i === images.fields.length - 1} className="size-8" onClick={() => images.move(i, i + 1)}><ArrowRight className="size-4" aria-hidden /></IconButton><IconButton label={`Remove picture ${i + 1}`} className="size-8 hover:text-bad" onClick={() => images.remove(i)}><Trash2 className="size-4" aria-hidden /></IconButton></span>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <UploadButton kind="images" multiple onUploaded={(url) => images.append({ url, alt: form.getValues('name'), isCutout: false, variantSku: '' })}><Upload className="size-4.5" aria-hidden />Upload pictures</UploadButton>
          </FormSection>

          <FormSection title="Options, prices and offers" text="Each colour, size or capacity has its own SKU, price and stock.">
            {err('variants') && <p className="text-sm text-bad">{err('variants')}</p>}
            <div className="space-y-3">
              {variants.fields.map((field, i) => {
                const x = v.variants?.[i];
                const known = x?.id ? stock.get(x.id) : undefined;
                const bad = !!errors.variants?.[i];
                const at = `variants.${i}` as const;
                return (
                  <details key={field.key} open={!known || bad || undefined} className={cn('group rounded-lg border', bad ? 'border-bad' : 'border-line')}>
                    <summary className="flex list-none items-center gap-4 p-4 [&::-webkit-details-marker]:hidden">
                      <span aria-hidden className="size-6 shrink-0 rounded-full border border-white/20" style={{ background: (x?.colorHex as string) || 'transparent' }} />
                      <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{[x?.color, x?.size].filter(Boolean).join(', ') || `Option ${i + 1}`}</span><span className="nums block truncate text-sm text-muted">{x?.sku || 'No SKU yet'}{known && `, ${known.onHand} in stock`}</span></span>
                      {x && !x.isActive && <Badge tone="plain">Hidden</Badge>}
                      {Number(x?.price) > 0 && <span className="nums text-right font-semibold">{rupees(String(x!.price))}{Number(x?.salePrice) > 0 && <span className="block text-sm font-normal text-muted">{rupees(String(x!.salePrice))} on offer</span>}</span>}
                      <ChevronDown className="size-4.5 text-muted transition-transform group-open:rotate-180" aria-hidden />
                    </summary>
                    <div className="grid gap-5 border-t border-line p-4 sm:grid-cols-6">
                      <Field label="SKU" error={err(`${at}.sku`)} className="sm:col-span-3"><Input autoCapitalize="characters" {...register(`${at}.sku`)} /></Field>
                      <Field label="Size or capacity" optional error={err(`${at}.size`)} className="sm:col-span-3"><Input {...register(`${at}.size`)} /></Field>
                      <Field label="Colour name" optional error={err(`${at}.color`)} className="sm:col-span-3"><Input {...register(`${at}.color`)} /></Field>
                      <Field label="Colour code" optional error={err(`${at}.colorHex`)} className="sm:col-span-3"><Input placeholder="#8B5CF6" {...register(`${at}.colorHex`)} /></Field>
                      <Field label="Price" error={err(`${at}.price`)} className="sm:col-span-2"><Input inputMode="decimal" {...register(`${at}.price`)} /></Field>
                      <Field label="Original price" optional error={err(`${at}.compareAtPrice`)} className="sm:col-span-2"><Input inputMode="decimal" {...register(`${at}.compareAtPrice`)} /></Field>
                      <Field label="Offer price" optional error={err(`${at}.salePrice`)} className="sm:col-span-2"><Input inputMode="decimal" {...register(`${at}.salePrice`)} /></Field>
                      <Field label="Offer starts" optional error={err(`${at}.saleStartsAt`)} className="sm:col-span-3"><Input type="datetime-local" {...register(`${at}.saleStartsAt`)} /></Field>
                      <Field label="Offer ends" optional error={err(`${at}.saleEndsAt`)} className="sm:col-span-3"><Input type="datetime-local" {...register(`${at}.saleEndsAt`)} /></Field>
                      {known ? <p className="self-end pb-3 text-sm text-muted sm:col-span-3">{known.onHand} in stock, {known.reserved} held for orders. <Link href={`/admin/inventory?q=${encodeURIComponent(known.sku)}`} className="font-semibold text-neon hover:underline">Adjust stock</Link></p>
                        : <Field label="Opening stock" error={err(`${at}.initialStock`)} className="sm:col-span-3"><Input type="number" min={0} {...register(`${at}.initialStock`)} /></Field>}
                      <Field label="Warn me below" error={err(`${at}.lowStockThreshold`)} className="sm:col-span-3"><Input type="number" min={0} {...register(`${at}.lowStockThreshold`)} /></Field>
                      <div className="flex items-center justify-between sm:col-span-6"><Checkbox {...register(`${at}.isActive`)}>Can be bought</Checkbox>{variants.fields.length > 1 && <Button size="sm" variant="ghost" onClick={() => variants.remove(i)}><Trash2 className="size-4" aria-hidden />Remove option</Button>}</div>
                    </div>
                  </details>
                );
              })}
            </div>
            <Button variant="outline" onClick={() => { const last = form.getValues('variants').at(-1); variants.append({ ...NEW_VARIANT, price: last?.price ?? '', compareAtPrice: last?.compareAtPrice ?? '' }); }}><Plus className="size-4.5" aria-hidden />Add option</Button>
          </FormSection>

          <FormSection title="Specifications">
            {specs.fields.length > 0 && (
              <ul className="space-y-3">
                {specs.fields.map((s, i) => (
                  <li key={s.key} className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[1fr_1fr_1.6fr_auto]">
                    <Input aria-label={`Group ${i + 1}`} placeholder="Group" className="col-start-1 sm:col-auto" aria-invalid={!!err(`specs.${i}.group`) || undefined} {...register(`specs.${i}.group`)} />
                    <Input aria-label={`Name ${i + 1}`} placeholder="Name" className="col-start-1 sm:col-auto" aria-invalid={!!err(`specs.${i}.label`) || undefined} {...register(`specs.${i}.label`)} />
                    <Input aria-label={`Value ${i + 1}`} placeholder="Value" className="col-start-1 sm:col-auto" aria-invalid={!!err(`specs.${i}.value`) || undefined} {...register(`specs.${i}.value`)} />
                    <IconButton label={`Remove specification ${i + 1}`} className="col-start-2 row-start-1 hover:text-bad sm:col-auto sm:row-auto" onClick={() => specs.remove(i)}><Trash2 className="size-4" aria-hidden /></IconButton>
                  </li>
                ))}
              </ul>
            )}
            <Button variant="outline" onClick={() => specs.append({ group: form.getValues('specs')?.at(-1)?.group ?? 'General', label: '', value: '' })}><Plus className="size-4.5" aria-hidden />Add specification</Button>
          </FormSection>
        </div>

        <div className="space-y-6">
          <FormSection title="Visibility">
            <Field label="Status" error={err('status')} hint={v.status === 'ACTIVE' ? 'Shoppers can find and buy it.' : v.status === 'DRAFT' ? 'Only staff can see it.' : 'Hidden from the shop. Past orders keep it.'}><Select {...register('status')}><option value="DRAFT">Draft</option><option value="ACTIVE">On sale</option><option value="ARCHIVED">Archived</option></Select></Field>
            <Switch label="Featured" description="Can appear in trending products." {...register('isFeatured')} />
            <Switch label="Can be returned" {...register('isReturnable')} />
          </FormSection>
          <FormSection title="Where it belongs">
            <Field label="Brand" error={err('brandId')}><Select {...register('brandId')}><option value="">Choose a brand</option>{brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>
            <Field label="Category" error={err('categoryId')}><Select {...register('categoryId')}><option value="">Choose a category</option><CategoryOptions categories={categories} /></Select></Field>
            <Field label="Search words" optional hint="Separate them with commas." error={err('tags')}><Input value={lines.tags} onChange={(e) => { setLines({ ...lines, tags: e.target.value }); setValue('tags', e.target.value.split(',').map((x) => x.trim()).filter(Boolean), { shouldDirty: true }); }} /></Field>
          </FormSection>
          <FormSection title="3D model" text="A .glb file, best under 2 MB.">
            {v.modelUrl ? <p className="flex items-center gap-3 rounded-md border border-line p-3 text-sm"><Box className="size-5 shrink-0 text-neon" aria-hidden /><span className="min-w-0 flex-1 truncate">{(v.modelUrl as string).split('/').pop()}</span><button type="button" className="font-semibold text-muted hover:text-bad" onClick={() => setValue('modelUrl', '', { shouldDirty: true })}>Remove</button></p> : <p className="text-sm text-muted">Without one, the product page shows pictures only.</p>}
            <UploadButton kind="models" onUploaded={(url) => setValue('modelUrl', url, { shouldDirty: true })}><Upload className="size-4.5" aria-hidden />{v.modelUrl ? 'Replace model' : 'Upload model'}</UploadButton>
          </FormSection>
          <FormSection title="Tax">
            <Field label="GST rate in percent" error={err('taxRate')} hint="Prices already include it."><Input type="number" min={0} max={28} step="0.01" {...register('taxRate')} /></Field>
            <Field label="HSN code" optional error={err('hsnCode')}><Input {...register('hsnCode')} /></Field>
          </FormSection>
          <FormSection title="Search engines">
            <Field label="Title" optional error={err('seoTitle')}><Input {...register('seoTitle')} /></Field>
            <Field label="Description" optional error={err('seoDescription')}><Textarea rows={3} {...register('seoDescription')} /></Field>
          </FormSection>
        </div>
      </fieldset>
      {!locked && <Button type="submit" size="lg" className="mt-6" loading={form.busy}>{product ? 'Save changes' : 'Add product'}</Button>}
    </form>
  );
}

/** `id` is "new" when adding a product. */
export function ProductAdmin({ id }: { id: string }) {
  const isNew = id === 'new';
  const product = useQuery({ queryKey: ['admin', 'product', id], enabled: !isNew, queryFn: () => api<AdminProductDetail>(`/admin/products/${id}`) });
  const categories = useCategories();
  const brands = useBrands();
  const error = product.error ?? categories.error ?? brands.error;
  if (error) return <><AdminHead title="Product" back={{ label: 'Products', href: '/admin/products' }} /><ErrorState message={messageOf(error)} /></>;
  if ((!isNew && !product.data) || !categories.data || !brands.data) return <div role="status" className="space-y-5"><span className="sr-only">Loading</span><Skeleton className="h-12 w-80" /><div className="grid gap-6 xl:grid-cols-[1fr_21rem]"><Skeleton className="h-[34rem]" /><Skeleton className="h-96" /></div></div>;
  return <Form key={product.data?.updatedAt ?? 'new'} product={product.data ?? null} brands={brands.data} categories={categories.data} />;
}
