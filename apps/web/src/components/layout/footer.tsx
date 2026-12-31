import Link from 'next/link';
import { BRAND, type CategoryDto } from '@luxora/shared-types';
import { Logo } from '../brand/logo';

const HELP = [
  { label: 'Support', href: '/support' },
  { label: 'Track an order', href: '/account/orders' },
  { label: 'Delivery', href: '/shipping' },
  { label: 'Returns and refunds', href: '/returns' },
];
const COMPANY = [
  { label: `About ${BRAND.name}`, href: '/about' },
  { label: 'Shop everything', href: '/shop' },
  { label: 'New arrivals', href: '/new-arrivals' },
  { label: 'Privacy', href: '/privacy' },
  { label: 'Terms', href: '/terms' },
];

function Column({ title, links }: { title: string; links: { label: string; href: string }[] }) {
  return (
    <div>
      <h2 className="font-sans text-sm font-semibold text-muted">{title}</h2>
      <ul className="mt-4 space-y-3">
        {links.map((l) => <li key={l.href}><Link href={l.href} className="text-[0.95rem] text-fg/80 transition-colors hover:text-neon">{l.label}</Link></li>)}
      </ul>
    </div>
  );
}

export function Footer({ categories }: { categories: CategoryDto[] }) {
  return (
    <footer className="relative mt-24 border-t border-line bg-surface">
      <div className="container-x grid gap-12 py-14 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          <Logo className="h-24" />
          <p className="mt-4 max-w-xs font-display text-xl tracking-tight text-fg/90">{BRAND.phrase}</p>
        </div>
        <Column title="Categories" links={categories.map((c) => ({ label: c.name, href: `/category/${c.slug}` }))} />
        <Column title="Help" links={HELP} />
        <Column title={BRAND.name} links={COMPANY} />
      </div>
      <div className="container-x flex flex-wrap items-center justify-between gap-4 border-t border-line py-6 text-sm text-muted">
        <p>© {new Date().getFullYear()} {BRAND.name}. Prices include GST. Delivery within India.</p>
        <p>UPI, cards, netbanking, wallets and cash on delivery</p>
      </div>
    </footer>
  );
}
