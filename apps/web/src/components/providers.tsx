'use client';

import { Suspense, useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'framer-motion';
import { ApiFailure } from '@/lib/api';
import { SessionHint } from '@/lib/queries';
import { StepUpDialog } from './auth/step-up';
import { NavProgress } from './layout/nav-progress';
import { Toaster } from './ui/toast';

export function Providers({ hasSession, nonce, children }: { hasSession: boolean; nonce?: string; children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: (count, err) => count < 2 && !(err instanceof ApiFailure && err.status >= 400 && err.status < 500), refetchOnWindowFocus: false },
        },
      }),
  );
  return (
    <SessionHint value={hasSession}>
      <QueryClientProvider client={client}>
        <MotionConfig reducedMotion="user" nonce={nonce}>
          <Suspense><NavProgress /></Suspense>
          {children}
          <StepUpDialog />
          <Toaster />
        </MotionConfig>
      </QueryClientProvider>
    </SessionHint>
  );
}
