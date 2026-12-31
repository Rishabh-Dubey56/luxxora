'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, ThumbsUp } from 'lucide-react';
import type { Page, ReviewDto, ReviewEligibility, ReviewSummary } from '@luxora/shared-types';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatDate, plural } from '@/lib/format';
import { useMe } from '@/lib/queries';
import { Stars } from '../ui/bits';
import { Button, ButtonLink, off } from '../ui/button';
import { Select } from '../ui/form';
import { toast } from '../ui/toast';
import { ReviewForm } from './review-form';

export type ReviewPage = Page<ReviewDto> & { summary: ReviewSummary };
const WHY: Record<NonNullable<ReviewEligibility['reason']>, string> = {
  SIGN_IN: 'Sign in to review something you bought.',
  NOT_PURCHASED: 'Only people who bought this can review it.',
  NOT_DELIVERED: 'You can review this once it has been delivered.',
  ALREADY_REVIEWED: 'You have already reviewed this. Thank you.',
};

function Review({ review: r, slug }: { review: ReviewDto; slug: string }) {
  const client = useQueryClient();
  const { user } = useMe();
  const [vote, setVote] = useState({ helpfulCount: r.helpfulCount, votedHelpful: r.votedHelpful });
  const toggle = useMutation({
    mutationFn: () => api<typeof vote>(`/reviews/${r.id}/helpful`, { method: 'POST' }),
    onSuccess: (v) => { setVote(v); void client.invalidateQueries({ queryKey: ['reviews', slug], refetchType: 'none' }); },
    onError: (err) => toast.error(err),
  });
  return (
    <li className="border-b border-line py-7 first:pt-0 last:border-0">
      <article>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Stars value={r.rating} />
          <h3 className="text-lg tracking-tight">{r.title}</h3>
        </div>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-sm text-muted">
          <span className="font-semibold text-fg/85">{r.author}</span>
          {r.isVerifiedPurchase && <span className="inline-flex items-center gap-1 text-good"><BadgeCheck className="size-4" aria-hidden />Verified purchase</span>}
          <time dateTime={r.createdAt}>{formatDate(r.createdAt)}</time>
        </p>
        <p className="mt-3.5 max-w-prose leading-relaxed whitespace-pre-line text-fg/85">{r.body}</p>
        {r.images.length > 0 && (
          <ul className="mt-4 flex flex-wrap gap-3">
            {r.images.map((url, i) => <li key={url}><a href={url} target="_blank" rel="noopener" className="relative block size-24 overflow-hidden rounded-md border border-line hover:border-line-strong"><Image src={url} alt={`Photo ${i + 1} from ${r.author}`} fill sizes="96px" className="object-cover" /></a></li>)}
          </ul>
        )}
        <button type="button" aria-pressed={vote.votedHelpful} onClick={() => (user ? toggle.mutate() : toast.error('Sign in to mark reviews as helpful.'))} {...off(toggle.isPending)} className={cn('nums mt-4 inline-flex h-9 items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors', vote.votedHelpful ? 'border-neon bg-primary/20 text-fg' : 'border-line text-muted hover:border-line-strong hover:text-fg')}>
          <ThumbsUp className="size-3.5" aria-hidden />Helpful{vote.helpfulCount > 0 && ` (${vote.helpfulCount})`}
        </button>
      </article>
    </li>
  );
}

export function Reviews({ slug, name, initial }: { slug: string; name: string; initial: ReviewPage }) {
  const [sort, setSort] = useState('helpful');
  const [rating, setRating] = useState<number>();
  const [writing, setWriting] = useState(false);
  const { user } = useMe();
  const untouched = sort === 'helpful' && !rating;
  const query = useInfiniteQuery({
    queryKey: ['reviews', slug, sort, rating],
    queryFn: ({ pageParam }) => api<ReviewPage>(`/products/${slug}/reviews?sort=${sort}&page=${pageParam}${rating ? `&rating=${rating}` : ''}`),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.pageCount ? last.page + 1 : undefined),
    placeholderData: keepPreviousData,
    // The server rendered the first page for guests. Members need their own votes on it.
    ...(untouched && { initialData: { pages: [initial], pageParams: [1] }, staleTime: user ? 0 : 60_000 }),
  });
  const can = useQuery({ queryKey: ['eligibility', slug, user?.id], queryFn: () => api<ReviewEligibility>(`/products/${slug}/reviews/eligibility`) });
  const { summary } = initial;
  const items = query.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <section id="reviews" aria-labelledby="reviews-title" className="grid gap-12 lg:grid-cols-[20rem_1fr] lg:gap-20">
      <div>
        <h2 id="reviews-title" className="text-heading">Reviews</h2>
        {summary.count > 0 && (
          <>
            <div className="mt-6 flex items-end gap-4">
              <span className="font-display text-6xl leading-none font-semibold tracking-tighter">{summary.average.toFixed(1)}</span>
              <span className="pb-1"><Stars value={summary.average} className="text-lg" /><span className="nums mt-1 block text-sm text-muted">{plural(summary.count, 'review')}</span></span>
            </div>
            <ul className="mt-6 space-y-1.5">
              {[5, 4, 3, 2, 1].map((n) => {
                const count = summary.distribution[n - 1]!;
                return (
                  <li key={n}>
                    <button type="button" aria-pressed={rating === n} disabled={!count} onClick={() => setRating(rating === n ? undefined : n)} className={cn('nums grid w-full grid-cols-[2.6rem_1fr_1.5rem] items-center gap-3 rounded-sm py-1 text-sm off:opacity-45', rating === n ? 'text-neon' : 'text-muted enabled:hover:text-fg')}>
                      <span className="text-left">{n} star<span className="sr-only">{n === 1 ? ':' : 's:'}</span></span>
                      <span className="h-1.5 overflow-hidden rounded-full bg-white/10"><span className="block h-full rounded-full bg-primary" style={{ width: `${(count / summary.count) * 100}%` }} /></span>
                      <span className="text-right">{count}<span className="sr-only"> {count === 1 ? 'review' : 'reviews'}</span></span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
        <div className="mt-7">
          {can.data?.canReview ? <Button variant="outline" onClick={() => setWriting(true)}>Write a review</Button> : can.data?.reason === 'SIGN_IN' ? <ButtonLink variant="outline" href={`/login?next=${encodeURIComponent(`/product/${slug}#reviews`)}`}>Sign in to review</ButtonLink> : can.data?.reason && <p className="text-sm text-muted">{WHY[can.data.reason]}</p>}
        </div>
      </div>
      <div className="min-w-0">
        {summary.count === 0 ? (
          <p className="rounded-lg border border-line bg-surface p-8 text-muted">No reviews yet. {can.data?.canReview ? 'Yours would be the first.' : 'Once someone has lived with it for a while, their review will show here.'}</p>
        ) : (
          <>
            <div className="mb-7 flex items-center justify-between gap-4">
              <p role="status" className="text-sm text-muted">{rating ? <>Showing {rating}-star reviews. <button type="button" className="font-semibold text-neon hover:underline" onClick={() => setRating(undefined)}>Show all</button></> : 'From people who bought it'}</p>
              <label className="shrink-0"><span className="sr-only">Sort reviews</span><Select value={sort} onChange={(e) => setSort(e.target.value)} className="h-10 rounded-full text-sm"><option value="helpful">Most helpful</option><option value="newest">Newest</option><option value="highest">Highest rated</option><option value="lowest">Lowest rated</option></Select></label>
            </div>
            <ul className={cn('transition-opacity', query.isPlaceholderData && 'opacity-50')}>{items.map((r) => <Review key={`${r.id}-${r.votedHelpful}`} review={r} slug={slug} />)}</ul>
            {query.hasNextPage && <Button variant="outline" loading={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>Show more reviews</Button>}
          </>
        )}
        {summary.count > 0 && !user && <p className="mt-6 text-sm text-muted">Bought this from us? <Link href={`/login?next=${encodeURIComponent(`/product/${slug}#reviews`)}`} className="text-neon underline underline-offset-2">Sign in</Link> to add your own.</p>}
      </div>
      <ReviewForm slug={slug} name={name} open={writing} onClose={(sent) => { setWriting(false); if (sent) void can.refetch(); }} />
    </section>
  );
}
