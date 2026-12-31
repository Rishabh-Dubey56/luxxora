'use client';

import { CircleAlert } from 'lucide-react';
import { Page } from '@/components/layout/page-head';
import { EmptyState } from '@/components/ui/bits';
import { Button, ButtonLink } from '@/components/ui/button';

export default function ShopError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <Page>
      <EmptyState icon={CircleAlert} title="This page did not load" action={<><Button onClick={reset}>Try again</Button><ButtonLink href="/" variant="outline">Go home</ButtonLink></>}>
        Something went wrong on our side. Your cart and orders are safe.{error.digest && <span className="nums mt-2 block text-sm">Reference {error.digest}</span>}
      </EmptyState>
    </Page>
  );
}
