import type { Metadata } from 'next';
import Link from 'next/link';
import { ChevronDown, Mail, Package, RotateCcw, Truck } from 'lucide-react';
import type { PublicConfig } from '@luxora/shared-types';
import { Page, PageHead } from '@/components/layout/page-head';
import { SupportForm } from '@/components/support/support-form';
import { serverApi } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Support', description: 'Answers about orders, delivery, returns and payments, and a direct line to our team.' };

const LINKS = [
  { icon: Package, title: 'Track an order', text: 'See where your parcel is', href: '/account/orders' },
  { icon: Truck, title: 'Delivery', text: 'Costs and times', href: '/shipping' },
  { icon: RotateCcw, title: 'Returns and refunds', text: 'Send something back or swap it', href: '/returns' },
];
const QUESTIONS: [string, string][] = [
  ['Where is my order?', 'Open your account and choose Orders. Each order shows how far it has come, the courier and the tracking number. We also email you when it ships.'],
  ['My payment went through but the order says it is waiting', 'We confirm an order only after Razorpay tells us the payment is good. That can take a minute. If the order cannot be confirmed any more, the money goes back to you by itself.'],
  ['How do I confirm a cash on delivery order?', 'Press the link in the email we sent you, or the button on the order page. We start packing after that.'],
  ['Can I change my address after ordering?', 'Not on the order itself. If we have not packed it yet, cancel it and order again, or write to us and we will try to help.'],
  ['How do I get an invoice?', 'Every confirmed order has an Invoice button on its page in your account.'],
  ['Why does a product look different in 3D?', 'The 3D view shows shape and finish under studio light. Colours can look a little different on your screen and in daylight.'],
];

export default async function SupportPage({ searchParams }: PageProps<'/support'>) {
  const [{ order }, config] = [await searchParams, await serverApi<PublicConfig>('/content/config')];
  const orderRef = typeof order === 'string' && /^[A-Z0-9-]{4,40}$/i.test(order) ? order : undefined;
  return (
    <Page>
      <PageHead title="How can we help?" crumbs={[{ name: 'Support' }]} />
      <ul className="grid gap-4 md:grid-cols-3">
        {LINKS.map(({ icon: Icon, title, text, href }) => <li key={href}><Link href={href} className="group flex h-full items-center gap-5 rounded-xl border border-line bg-surface p-5 transition-colors hover:border-line-strong hover:bg-card"><Icon className="size-7 shrink-0 text-neon transition-transform group-hover:-translate-y-0.5" strokeWidth={1.6} aria-hidden /><span><span className="block font-semibold">{title}</span><span className="text-sm text-muted">{text}</span></span></Link></li>)}
      </ul>
      <div className="mt-16 grid gap-14 lg:grid-cols-[1fr_1.1fr] lg:gap-20">
        <section aria-labelledby="faq">
          <h2 id="faq" className="text-heading">Common questions</h2>
          <div className="mt-6 divide-y divide-line border-y border-line">
            {QUESTIONS.map(([q, a]) => (
              <details key={q} name="faq" className="group">
                <summary className="flex list-none items-center justify-between gap-5 py-4.5 font-semibold hover:text-neon [&::-webkit-details-marker]:hidden">{q}<ChevronDown className="size-4.5 shrink-0 text-muted transition-transform group-open:rotate-180" aria-hidden /></summary>
                <p className="pb-5 leading-relaxed text-fg/80">{a}</p>
              </details>
            ))}
          </div>
        </section>
        <section aria-labelledby="write" id="contact" className="rounded-xl border border-line bg-surface p-5 sm:p-8">
          <h2 id="write" className="text-heading">Write to us</h2>
          <p className="mt-2 mb-7 flex items-center gap-2 text-muted"><Mail className="size-4 text-neon" aria-hidden />or email <a href={`mailto:${config.supportEmail}`} className="font-semibold text-fg hover:text-neon">{config.supportEmail}</a></p>
          <SupportForm orderRef={orderRef} />
        </section>
      </div>
    </Page>
  );
}
