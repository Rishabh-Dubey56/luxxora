'use client';

import { AuthShell } from '@/components/auth/shell';
import { Button } from '@/components/ui/button';

export default function AuthError({ reset }: { reset: () => void }) {
  return <AuthShell title="This page did not load" intro="Something went wrong on our side. Your account is safe."><Button size="lg" onClick={reset}>Try again</Button></AuthShell>;
}
