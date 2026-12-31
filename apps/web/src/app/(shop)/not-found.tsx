import type { Metadata } from 'next';
import { Compass } from 'lucide-react';
import { Page } from '@/components/layout/page-head';
import { EmptyState } from '@/components/ui/bits';
import { ButtonLink } from '@/components/ui/button';

export const metadata: Metadata = { title: 'Page not found' };

export default function NotFound() {
  return <Page><EmptyState icon={Compass} title="We could not find that page" action={<><ButtonLink href="/shop">Browse the shop</ButtonLink><ButtonLink href="/support" variant="outline">Contact support</ButtonLink></>}>The link may be old, or the product may have left the store.</EmptyState></Page>;
}
