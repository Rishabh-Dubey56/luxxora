'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Banknote, CreditCard, Sparkles } from 'lucide-react';
import type { Me } from '@luxora/shared-types';
import type { PreferencesInput } from '@luxora/validation';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { keys, useChange } from '@/lib/queries';
import { off } from '../ui/button';
import { Switch } from '../ui/form';

function usePreferences(user: Me) {
  const router = useRouter();
  const [prefs, setPrefs] = useState(user.preferences);
  const save = useChange((v: PreferencesInput) => api('/account/preferences', { method: 'PATCH', body: v }), { done: 'Saved', refresh: [keys.me], onDone: () => router.refresh() });
  return {
    prefs,
    busy: save.isPending,
    set: (v: Partial<Me['preferences']>) => {
      const before = prefs;
      setPrefs({ ...prefs, ...v });
      save.mutate(v, { onError: () => setPrefs(before) });
    },
  };
}

export function MessagePreferences({ user }: { user: Me }) {
  const { prefs, set, busy } = usePreferences(user);
  return (
    <div className="space-y-4">
      <Switch label="Order updates by email" description="Shipping and delivery news. Receipts and security emails always arrive." checked={prefs.emailOrderUpdates} onChange={(e) => set({ emailOrderUpdates: e.target.checked })} {...off(busy)} />
      <Switch label="Offers and new arrivals by email" checked={prefs.emailMarketing} onChange={(e) => set({ emailMarketing: e.target.checked })} {...off(busy)} />
      <Switch label="Updates in your account" description="The list on this page and the dot on your profile picture." checked={prefs.inAppUpdates} onChange={(e) => set({ inAppUpdates: e.target.checked })} {...off(busy)} />
    </div>
  );
}

const CHOICES = [
  { value: null, title: 'Ask me each time', text: 'Nothing is chosen for you.', icon: Sparkles },
  { value: 'RAZORPAY', title: 'Pay online', text: 'UPI, cards, netbanking and wallets through Razorpay.', icon: CreditCard },
  { value: 'COD', title: 'Cash on delivery', text: 'Pay the courier. You confirm each order first.', icon: Banknote },
] as const;

export function PaymentPreference({ user }: { user: Me }) {
  const { prefs, set, busy } = usePreferences(user);
  return (
    <fieldset>
      <legend className="sr-only">How you like to pay</legend>
      <div className="grid gap-3 md:grid-cols-3">
        {CHOICES.map(({ value, title, text, icon: Icon }) => {
          const on = prefs.preferredPayment === value;
          return (
            <label key={title} className={cn('rounded-lg border p-5 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-neon', on ? 'border-neon bg-primary/12' : 'border-line hover:border-line-strong')}>
              <input type="radio" name="preferred-payment" className="sr-only" checked={on} onChange={() => set({ preferredPayment: value })} {...off(busy)} />
              <Icon className={cn('mb-4 size-6', on ? 'text-neon' : 'text-muted')} aria-hidden />
              <span className="block font-semibold">{title}</span>
              <span className="mt-1 block text-sm text-muted">{text}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
