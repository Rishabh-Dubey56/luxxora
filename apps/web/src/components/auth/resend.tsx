'use client';

import { useMutation } from '@tanstack/react-query';
import { api, messageOf } from '@/lib/api';
import { Button } from '../ui/button';

export function ResendVerification({ email }: { email: string }) {
  const resend = useMutation({ mutationFn: () => api('/auth/resend-verification', { method: 'POST', body: { email } }) });
  return (
    <div aria-live="polite" className="text-sm">
      {resend.isSuccess ? <p className="text-good">Sent. Check your inbox and spam folder.</p> : <Button variant="outline" size="sm" loading={resend.isPending} onClick={() => resend.mutate()}>Send the link again</Button>}
      {resend.error && <p className="mt-2 text-bad">{messageOf(resend.error)}</p>}
    </div>
  );
}
