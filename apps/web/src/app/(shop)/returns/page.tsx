import type { Metadata } from 'next';
import Link from 'next/link';
import { RETURN_WINDOW_DAYS } from '@luxora/shared-types';
import { Page, PageHead } from '@/components/layout/page-head';

export const metadata: Metadata = { title: 'Returns and refunds', description: `Send something back or swap it within ${RETURN_WINDOW_DAYS} days of delivery.` };

const STEPS = [
  ['Ask', 'Open the order in your account and choose Return or exchange. Pick the items and tell us why.'],
  ['We answer', 'You hear from us within one working day. If we accept, a courier collects the parcel from your address.'],
  ['We check it', 'Once the item is back with us we look it over. You see each step on the order page.'],
  ['Done', 'We send the refund or ship the replacement, and email you either way.'],
];

export default function ReturnsPage() {
  return (
    <Page>
      <PageHead title="Returns and refunds" crumbs={[{ name: 'Returns and refunds' }]}>You have {RETURN_WINDOW_DAYS} days from delivery to send something back or swap it.</PageHead>
      <ol className="grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map(([title, text], i) => (
          <li key={title} className="relative border-t border-line-strong pt-6">
            <span aria-hidden className="absolute -top-1.5 left-0 size-3 rounded-full bg-neon shadow-[0_0_16px_rgb(192_132_252)]" />
            <h2 className="text-xl tracking-tight"><span className="nums mr-2 text-muted">{i + 1}</span>{title}</h2>
            <p className="mt-2 text-muted">{text}</p>
          </li>
        ))}
      </ol>
      <div className="prose mt-14 max-w-2xl">
        <h2>What can be returned</h2>
        <p>Most things, as long as they are complete, in their original packaging and show no more use than it takes to try them. Items that cannot be returned say so on the product page before you buy.</p>
        <h2>Exchanges</h2>
        <p>You can swap an item for another colour or size of the same product at the same price, if it is in stock. For anything else, return the item and place a new order.</p>
        <h2>Refunds</h2>
        <ul>
          <li>Online payments go back the way you paid. After we send the refund, banks usually take five to seven working days to show it.</li>
          <li>For cash on delivery we contact you and arrange a bank transfer.</li>
          <li>You get back what you paid for the item, after any coupon.</li>
        </ul>
        <h2>Cancelling an order</h2>
        <p>You can cancel from the order page until we have packed the parcel. Anything you paid is refunded in full.</p>
        <p>Questions? <Link href="/support">Write to us</Link> and include your order number.</p>
      </div>
    </Page>
  );
}
