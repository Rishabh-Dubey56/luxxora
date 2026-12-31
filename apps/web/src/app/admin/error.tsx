'use client';

import { CircleAlert } from 'lucide-react';
import { EmptyState } from '@/components/ui/bits';
import { Button, ButtonLink } from '@/components/ui/button';

export default function AdminError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <EmptyState icon={CircleAlert} title="This page did not load" action={<><Button onClick={reset}>Try again</Button><ButtonLink href="/admin" variant="outline">Dashboard</ButtonLink></>}>
      Nothing was changed.{error.digest && <span className="nums mt-2 block text-sm">Reference {error.digest}</span>}
    </EmptyState>
  );
}
