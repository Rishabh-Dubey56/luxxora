import type { Metadata } from 'next';
import Link from 'next/link';
import { MailCheck, PackageCheck, Truck } from 'lucide-react';
import type { AdminShippingMethod, PublicConfig } from '@luxora/shared-types';
import { Page, PageHead } from '@/components/layout/page-head';
import { rupees } from '@/lib/format';
import { serverApi } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Delivery', description: 'What delivery costs, how long it takes and how to follow your parcel.' };

const STEPS = [
  { icon: MailCheck, title: 'Confirmed', text: 'You get an email with your receipt as soon as the payment is checked, or as soon as you confirm a cash on delivery order.' },
  { icon: Truck, title: 'On the road', text: 'When the parcel leaves us we email the courier and tracking number. The same details sit on the order page.' },
  { icon: PackageCheck, title: 'With you', text: 'Your seven days for a return or an exchange start on the day the parcel arrives.' },
];

export default async function ShippingPage() {
  const [methods, config] = await Promise.all([serverApi<AdminShippingMethod[]>('/content/shipping'), serverApi<PublicConfig>('/content/config')]);
  return (
    <Page>
      <PageHead title="Delivery" crumbs={[{ name: 'Delivery' }]}>We deliver across India. The exact dates for your address show at checkout, before you pay.</PageHead>
      <div className="grid gap-4 md:grid-cols-2">
        {methods.map((m) => (
          <section key={m.code} className="rounded-xl border border-line bg-surface p-6 sm:p-8">
            <h2 className="text-2xl tracking-tight">{m.name}</h2>
            <p className="mt-2 text-muted">{m.description}</p>
            <p className="nums mt-8 font-display text-4xl font-semibold tracking-tight">{m.minDays} to {m.maxDays} <span className="text-xl text-muted">days</span></p>
            <p className="nums mt-3">{rupees(m.price)}{m.freeAbove && <span className="text-good">, free on orders of {rupees(m.freeAbove)} or more</span>}</p>
          </section>
        ))}
      </div>
      <ol className="mt-16 grid gap-10 md:grid-cols-3">
        {STEPS.map(({ icon: Icon, title, text }) => <li key={title}><Icon className="size-7 text-neon" strokeWidth={1.6} aria-hidden /><h2 className="mt-4 text-xl tracking-tight">{title}</h2><p className="mt-2 text-muted">{text}</p></li>)}
      </ol>
      <div className="prose mt-16 max-w-2xl">
        <h2>Cash on delivery</h2>
        <p>{config.cod.enabled ? `You can pay the courier on orders up to ${rupees(config.cod.maxAmount)}. We send you a link to confirm the order first, and start packing once you have pressed it. Orders nobody confirms are cancelled after two days.` : 'Cash on delivery is not available at the moment. You can pay with UPI, cards, netbanking or a wallet.'}</p>
        <h2>If you are not home</h2>
        <p>The courier tries again on the next working day. A parcel that comes back to us is cancelled, and anything you paid is refunded.</p>
        <h2>Something is late or damaged</h2>
        <p>Open the order in <Link href="/account/orders">your account</Link> and choose Contact support, or use the <Link href="/support">support page</Link>. Please keep the packaging if something arrived damaged.</p>
      </div>
    </Page>
  );
}
