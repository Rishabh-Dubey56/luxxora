'use client';

import { useId, useState } from 'react';
import Image from 'next/image';
import { ImagePlus, LoaderCircle, Star, X } from 'lucide-react';
import { reviewSchema } from '@luxora/validation';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useApiForm } from '@/lib/use-api-form';
import { Button, off } from '../ui/button';
import { Modal } from '../ui/dialog';
import { Field, FormError, Input, Textarea } from '../ui/form';
import { toast } from '../ui/toast';

const WORDS = ['Poor', 'Fair', 'Good', 'Very good', 'Excellent'];
const MAX_PHOTOS = 4;

function StarInput({ value, onChange, error }: { value: number; onChange: (n: number) => void; error?: string }) {
  const name = useId();
  const [over, setOver] = useState(0);
  const lit = over || value;
  return (
    <fieldset>
      <legend className="text-sm font-semibold text-fg/90">Your rating</legend>
      <div className="mt-2 flex items-center gap-1" onPointerLeave={() => setOver(0)}>
        {WORDS.map((word, i) => (
          <label key={word} onPointerEnter={() => setOver(i + 1)} className="cursor-pointer rounded-sm p-1 has-focus-visible:outline-2 has-focus-visible:outline-neon">
            <input type="radio" name={name} value={i + 1} checked={value === i + 1} onChange={() => onChange(i + 1)} aria-label={`${i + 1} of 5, ${word}`} className="sr-only" />
            <Star className={cn('size-8 transition-colors', i < lit ? 'text-neon' : 'text-white/20')} fill="currentColor" strokeWidth={0} aria-hidden />
          </label>
        ))}
        <span className="ml-2 text-muted" aria-hidden>{lit ? WORDS[lit - 1] : ''}</span>
      </div>
      {error && <p className="mt-1.5 text-sm text-bad">{error}</p>}
    </fieldset>
  );
}

export function ReviewForm({ slug, name, open, onClose }: { slug: string; name: string; open: boolean; onClose: (sent: boolean) => void }) {
  const [uploading, setUploading] = useState(false);
  const form = useApiForm(reviewSchema, {
    defaultValues: { rating: 0, title: '', body: '', images: [] },
    onSubmit: async (v) => {
      await api(`/products/${slug}/reviews`, { method: 'POST', body: v });
      toast.ok('Thank you. Your review appears once we have checked it.');
      onClose(true);
    },
  });
  const images = form.watch('images') ?? [];

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setUploading(true);
    try {
      const added: string[] = [];
      for (const file of [...files].slice(0, MAX_PHOTOS - images.length)) {
        const body = new FormData();
        body.set('file', file);
        added.push((await api<{ url: string }>('/reviews/photos', { method: 'POST', body })).url);
      }
      form.setValue('images', [...images, ...added]);
    } catch (err) {
      toast.error(err);
    } finally {
      setUploading(false);
    }
  }

  return (
    <Modal open={open} onClose={() => onClose(false)} title={`Review ${name}`}>
      <form onSubmit={form.submit} noValidate className="flex flex-col gap-5">
        <StarInput value={Number(form.watch('rating')) || 0} onChange={(n) => form.setValue('rating', n, { shouldValidate: true })} error={form.err('rating')} />
        <Field label="Title" error={form.err('title')}><Input placeholder="Sum it up in a few words" maxLength={100} {...form.register('title')} /></Field>
        <Field label="Your review" error={form.err('body')}><Textarea rows={5} maxLength={2000} placeholder="What do you like, and what should others know?" {...form.register('body')} /></Field>
        <div>
          <p className="text-sm font-semibold text-fg/90">Photos <span className="font-normal text-muted">(optional, up to {MAX_PHOTOS})</span></p>
          <ul className="mt-2 flex flex-wrap gap-3">
            {images.map((url, i) => (
              <li key={url} className="relative size-20 overflow-hidden rounded-md border border-line">
                <Image src={url} alt={`Photo ${i + 1}`} fill sizes="80px" className="object-cover" />
                <button type="button" aria-label={`Remove photo ${i + 1}`} onClick={() => form.setValue('images', images.filter((u) => u !== url))} className="absolute top-1 right-1 grid size-6 place-items-center rounded-full bg-bg/80"><X className="size-3.5" aria-hidden /></button>
              </li>
            ))}
            {images.length < MAX_PHOTOS && (
              <li>
                <label className="grid size-20 place-items-center rounded-md border border-dashed border-line-strong text-neon transition-colors hover:bg-primary/12 has-focus-visible:outline-2 has-focus-visible:outline-neon">
                  <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" aria-label="Add photos" onChange={(e) => { void upload(e.target.files); e.target.value = ''; }} {...off(uploading)} />
                  {uploading ? <LoaderCircle className="size-5 animate-spin" aria-hidden /> : <ImagePlus className="size-5" aria-hidden />}
                </label>
              </li>
            )}
          </ul>
        </div>
        <FormError>{form.formError}</FormError>
        <Button type="submit" loading={form.busy} disabled={uploading}>Send review</Button>
      </form>
    </Modal>
  );
}
