'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion, useIsPresent } from 'framer-motion';
import { Banknote, Check, ChevronDown, CreditCard, Lock, ShoppingBag } from 'lucide-react';
import type { AddressDto, CheckoutQuote, Me, OrderDetail, PublicConfig } from '@luxora/shared-types';
import { checkoutSchema } from '@luxora/validation';
import { api, ApiFailure, messageOf } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatShortDate, plural, rupees } from '@/lib/format';
import { usePayOrder } from '@/lib/pay';
import { keys } from '@/lib/queries';
import { useApiForm } from '@/lib/use-api-form';
import { AddressLines } from '../account/address';
import { AddressFields, EMPTY_ADDRESS } from '../account/address-fields';
import { CouponField } from '../cart/coupon';
import { Totals } from '../cart/totals';
import { EmptyState, ErrorState, Skeleton } from '../ui/bits';
import { Button, ButtonLink } from '../ui/button';
import { Checkbox, Field, FormError, Input } from '../ui/form';
import { toast } from '../ui/toast';

const STEPS = ['Your details', 'Delivery address', 'Delivery method', 'Payment'] as const;
const STEP_FIELDS = [['contact'], ['address', 'saveAddress'], ['shippingMethod'], ['paymentMethod']] as const;

/** Folds open and shut. While a finished step folds away it takes no more clicks or focus. */
function StepBody({ children }: { children: ReactNode }) {
  const present = useIsPresent();
  return <motion.div inert={!present} initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1, transitionEnd: { overflow: 'visible' } }} exit={{ height: 0, opacity: 0, overflow: 'hidden' }} transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }} style={{ overflow: 'hidden' }}><div className="px-5 pb-6 sm:px-6 sm:pb-7">{children}</div></motion.div>;
}

function Step({ index, at, title, summary, onEdit, children }: { index: number; at: number; title: string; summary?: ReactNode; onEdit: () => void; children: ReactNode }) {
  const open = index === at;
  const done = index < at;
  const ref = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  // Moving on puts the keyboard and the screen at the start of the new step.
  useEffect(() => {
    if (open && !first.current) ref.current?.focus();
    first.current = false;
  }, [open]);
  return (
    <section aria-labelledby={`step-${index}`} className={cn('scroll-mt-28 rounded-xl border bg-surface transition-colors', open ? 'border-line-strong' : 'border-line')}>
      <div className="flex items-center gap-4 p-5 sm:p-6">
        <span aria-hidden className={cn('nums grid size-9 shrink-0 place-items-center rounded-full border text-sm font-bold', done ? 'border-fill bg-fill text-white' : open ? 'border-neon text-neon shadow-[0_0_18px_rgb(139_92_246/0.55)]' : 'border-line text-muted')}>{done ? <Check className="size-4" strokeWidth={3} /> : index + 1}</span>
        <h2 ref={ref} id={`step-${index}`} tabIndex={-1} className={cn('flex-1 text-xl tracking-tight outline-none', !open && !done && 'text-muted')}>{title}</h2>
        {done && <button type="button" onClick={onEdit} className="rounded-full px-3 py-1.5 text-sm font-semibold text-neon hover:bg-primary/14">Change<span className="sr-only"> {title.toLowerCase()}</span></button>}
      </div>
      {done && summary && <div className="px-5 pb-5 text-fg/80 sm:px-6 sm:pb-6 sm:pl-19">{summary}</div>}
      <AnimatePresence initial={false}>
        {open && <StepBody>{children}</StepBody>}
      </AnimatePresence>
    </section>
  );
}

function Choice({ name, value, checked, onChange, disabled, children, aside }: { name: string; value: string; checked: boolean; onChange: () => void; disabled?: boolean; children: ReactNode; aside?: ReactNode }) {
  return (
    <label className={cn('flex items-start gap-4 rounded-lg border p-4 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-neon sm:p-5', checked ? 'border-neon bg-primary/12' : 'border-line', disabled ? 'cursor-not-allowed opacity-55' : 'cursor-pointer hover:border-line-strong')}>
      <input type="radio" name={name} value={value} checked={checked} onChange={onChange} disabled={disabled} className="peer sr-only" />
      <span aria-hidden className={cn('mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border', checked ? 'border-neon' : 'border-line-strong')}>{checked && <span className="size-2.5 rounded-full bg-neon" />}</span>
      <span className="min-w-0 flex-1">{children}</span>
      {aside}
    </label>
  );
}

function Summary({ quote, refresh, children }: { quote: CheckoutQuote; refresh: () => void; children?: ReactNode }) {
  const { cart } = quote;
  const method = quote.shippingOptions.find((o) => o.code === quote.selectedShipping);
  return (
    <div className="space-y-6">
      <ul className="max-h-80 space-y-4 overflow-y-auto pr-1">
        {cart.lines.map((l) => (
          <li key={l.id} className="flex items-center gap-4">
            <span className="plinth relative size-16 shrink-0 rounded-md border border-line bg-card">{l.image && <Image src={l.image} alt="" fill sizes="64px" className="object-contain p-1.5" />}</span>
            <span className="min-w-0 flex-1"><span className="line-clamp-2 text-[0.95rem] leading-snug font-semibold">{l.name}</span><span className="block text-sm text-muted">{[l.variantLabel, `Qty ${l.quantity}`].filter(Boolean).join(', ')}</span></span>
            <span className="nums text-[0.95rem] font-medium">{rupees(l.lineTotal)}</span>
          </li>
        ))}
      </ul>
      <CouponField cart={cart} onChange={refresh} />
      <Totals subtotal={cart.subtotal} discount={cart.discount} coupon={cart.coupon?.code} shipping={cart.shipping} shippingLabel={method?.name} total={quote.total} taxIncluded={cart.taxIncluded} />
      {children}
    </div>
  );
}

export function CheckoutView({ user, addresses, config }: { user: Me; addresses: AddressDto[]; config: PublicConfig }) {
  const router = useRouter();
  const client = useQueryClient();
  const saved = addresses.find((a) => a.isDefault) ?? addresses[0];
  const [step, setStep] = useState(0);
  const [chosen, setChosen] = useState<string>(saved?.id ?? 'new');
  // One key for this visit: pressing the button twice, or again after a lost answer, can only ever make one order.
  const [key] = useState(() => crypto.randomUUID());
  const [placed, setPlaced] = useState(false);
  const { pay } = usePayOrder(config.razorpay.scriptUrl);

  const fromBook = (a: AddressDto) => ({ fullName: a.fullName, phone: a.phone, line1: a.line1, line2: a.line2 ?? '', landmark: a.landmark ?? '', city: a.city, state: a.state as never, postalCode: a.postalCode, country: 'IN' as const });
  const form = useApiForm(checkoutSchema, {
    defaultValues: { contact: { name: user.name, email: user.email, phone: user.phone ?? saved?.phone ?? '' }, address: saved ? fromBook(saved) : EMPTY_ADDRESS, saveAddress: !saved, shippingMethod: '', paymentMethod: user.preferences.preferredPayment ?? undefined },
    onSubmit: async (values) => {
      let order: OrderDetail;
      try {
        order = await api<OrderDetail>('/orders', { method: 'POST', body: { ...values, expectedTotal: quote.data!.total }, headers: { 'Idempotency-Key': key } });
      } catch (err) {
        if (err instanceof ApiFailure) {
          const at = STEP_FIELDS.findIndex((names) => Object.keys(err.fields).some((f) => names.some((n) => f === n || f.startsWith(`${n}.`))));
          if (at >= 0) setStep(at);
          if (['TOTAL_CHANGED', 'CART_CHANGED', 'COUPON', 'OUT_OF_STOCK', 'EMPTY_CART'].includes(err.code)) void quote.refetch();
        }
        throw err;
      }
      setPlaced(true);
      scrollTo(0, 0);
      const complete = `/checkout/complete/${order.id}`;
      if (order.paymentMethod === 'COD') return router.replace(complete);
      try {
        const result = await pay(order.id);
        router.replace(result === 'dismissed' ? `/account/orders/${order.id}` : complete);
        if (result === 'dismissed') toast.error('Your order is saved but not paid yet. You can pay from this page.');
      } catch (err) {
        toast.error(err);
        router.replace(`/account/orders/${order.id}`);
      } finally {
        void client.invalidateQueries({ queryKey: keys.cart });
      }
    },
  });
  const v = form.watch();
  const quote = useQuery({
    queryKey: ['quote', v.shippingMethod],
    enabled: !placed,
    queryFn: () => api<CheckoutQuote>('/checkout/validate', { method: 'POST', body: v.shippingMethod ? { shippingMethod: v.shippingMethod } : {} }),
    placeholderData: keepPreviousData,
  });
  const q = quote.data;

  // The server decides what is offered. Start on its choice and drop anything it no longer allows.
  useEffect(() => {
    if (!q || placed) return;
    if (!q.shippingOptions.some((o) => o.code === form.getValues('shippingMethod'))) form.setValue('shippingMethod', q.selectedShipping);
    const method = form.getValues('paymentMethod');
    if (!q.paymentMethods.some((m) => m.method === method && m.available)) {
      const first = q.paymentMethods.find((m) => m.available);
      if (first) form.setValue('paymentMethod', first.method);
    }
  }, [q, placed, form]);

  if (placed) return <div role="status" className="grid min-h-[50dvh] place-items-center text-center"><div><span className="mx-auto mb-6 block size-10 animate-spin rounded-full border-2 border-line-strong border-t-neon" aria-hidden /><p className="font-display text-xl">{v.paymentMethod === 'COD' ? 'Placing your order' : 'Waiting for your payment'}</p></div></div>;
  if (quote.error && !q) return <ErrorState message={messageOf(quote.error)} retry={<Button onClick={() => void quote.refetch()}>Try again</Button>} />;
  if (!q) return <div className="grid gap-10 lg:grid-cols-[1fr_24rem]"><div className="space-y-4">{STEPS.map((s) => <Skeleton key={s} className="h-20" />)}</div><Skeleton className="h-96" /></div>;
  if (!q.cart.lines.length) return <EmptyState icon={ShoppingBag} title="Your cart is empty" action={<ButtonLink href="/shop">Start shopping</ButtonLink>}>Add something first, then come back to check out.</EmptyState>;

  const next = async () => {
    if (await form.trigger(STEP_FIELDS[step], { shouldFocus: true })) setStep(step + 1);
  };
  const nextButton = <Button size="lg" className="mt-7" onClick={() => void next()}>Continue</Button>;
  const pickAddress = (id: string) => {
    setChosen(id);
    const book = addresses.find((a) => a.id === id);
    const contact = form.getValues('contact');
    form.setValue('address', book ? fromBook(book) : { ...EMPTY_ADDRESS, fullName: contact.name, phone: contact.phone });
    form.setValue('saveAddress', !book);
    form.clearErrors('address');
  };
  const shipping = q.shippingOptions.find((o) => o.code === v.shippingMethod);
  const online = v.paymentMethod === 'RAZORPAY';
  const refresh = () => void quote.refetch();

  return (
    <form onSubmit={form.submit} noValidate className="grid items-start gap-8 lg:grid-cols-[1fr_24rem] lg:gap-12">
      <details className="group rounded-xl border border-line bg-surface lg:hidden">
        <summary className="flex list-none items-center justify-between gap-4 p-5 font-semibold [&::-webkit-details-marker]:hidden"><span className="flex items-center gap-2">Order summary<ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden /></span><span className="nums text-lg">{rupees(q.total)}</span></summary>
        <div className="border-t border-line p-5"><Summary quote={q} refresh={refresh} /></div>
      </details>
      <div className="min-w-0 space-y-4">
        {q.cart.hasIssues && <FormError>Something in your cart cannot be bought right now. <Link href="/cart" className="font-semibold text-neon underline">Update your cart</Link> to continue.</FormError>}
        <Step index={0} at={step} title={STEPS[0]} onEdit={() => setStep(0)} summary={<>{v.contact.name}<br />{v.contact.email}<br /><span className="nums">{v.contact.phone}</span></>}>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Full name" error={form.err('contact.name')} className="sm:col-span-2"><Input autoComplete="name" {...form.register('contact.name')} /></Field>
            <Field label="Email" error={form.err('contact.email')} hint="Order updates go here."><Input type="email" inputMode="email" autoComplete="email" {...form.register('contact.email')} /></Field>
            <Field label="Mobile number" error={form.err('contact.phone')}><Input type="tel" inputMode="tel" autoComplete="tel" {...form.register('contact.phone')} /></Field>
          </div>
          {nextButton}
        </Step>
        <Step index={1} at={step} title={STEPS[1]} onEdit={() => setStep(1)} summary={<AddressLines address={{ ...v.address, line2: v.address.line2 || null, landmark: v.address.landmark || null, country: 'IN' }} />}>
          {addresses.length > 0 && (
            <fieldset className="mb-6">
              <legend className="sr-only">Saved addresses</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                {addresses.map((a) => <Choice key={a.id} name="saved-address" value={a.id} checked={chosen === a.id} onChange={() => pickAddress(a.id)}><span className="mb-1.5 block font-semibold">{a.label}{a.isDefault && <span className="ml-2 text-sm font-normal text-muted">Default</span>}</span><AddressLines address={a} className="text-sm" /></Choice>)}
                <Choice name="saved-address" value="new" checked={chosen === 'new'} onChange={() => pickAddress('new')}><span className="font-semibold">Use a new address</span></Choice>
              </div>
            </fieldset>
          )}
          {(chosen === 'new' || !!form.formState.errors.address) && (
            <>
              <AddressFields register={form.register} err={form.err} prefix="address." />
              <Checkbox className="mt-5" {...form.register('saveAddress')}>Save this address to my account</Checkbox>
            </>
          )}
          {nextButton}
        </Step>
        <Step index={2} at={step} title={STEPS[2]} onEdit={() => setStep(2)} summary={shipping && <>{shipping.name}, arrives {formatShortDate(shipping.estimatedFrom)} to {formatShortDate(shipping.estimatedTo)}</>}>
          <fieldset>
            <legend className="sr-only">Delivery method</legend>
            <div className="grid gap-3">
              {q.shippingOptions.map((o) => (
                <Choice key={o.code} name="shipping" value={o.code} checked={v.shippingMethod === o.code} onChange={() => form.setValue('shippingMethod', o.code, { shouldValidate: true })} aside={<span className="nums font-semibold">{Number(o.fee) ? rupees(o.fee) : 'Free'}</span>}>
                  <span className="block font-semibold">{o.name}</span>
                  <span className="mt-0.5 block text-sm text-muted">{o.description}</span>
                  <span className="mt-1.5 block text-sm text-lilac">Arrives {formatShortDate(o.estimatedFrom)} to {formatShortDate(o.estimatedTo)}</span>
                </Choice>
              ))}
            </div>
          </fieldset>
          {nextButton}
        </Step>
        <Step index={3} at={step} title={STEPS[3]} onEdit={() => setStep(3)}>
          <fieldset>
            <legend className="sr-only">Payment method</legend>
            <div className="grid gap-3">
              {q.paymentMethods.map((m) => (
                <Choice key={m.method} name="payment" value={m.method} disabled={!m.available} checked={v.paymentMethod === m.method} onChange={() => form.setValue('paymentMethod', m.method, { shouldValidate: true })} aside={m.method === 'RAZORPAY' ? <CreditCard className="size-5 text-neon" aria-hidden /> : <Banknote className="size-5 text-neon" aria-hidden />}>
                  <span className="block font-semibold">{m.method === 'RAZORPAY' ? 'Pay online' : 'Cash on delivery'}</span>
                  <span className="mt-0.5 block text-sm text-muted">{m.reason ?? (m.method === 'RAZORPAY' ? 'UPI, cards, netbanking and wallets, handled by Razorpay. We never see your card.' : 'We email you a link to confirm the order. Pay the courier when it arrives.')}</span>
                </Choice>
              ))}
            </div>
          </fieldset>
          {online && config.razorpay.mode !== 'live' && <p className="mt-4 rounded-md border border-warn/35 bg-warn/8 px-4 py-3 text-sm text-warn">Test mode: no real money moves in this store yet.</p>}
          <div className="mt-6 space-y-4">
            <FormError>{form.formError ?? form.err('paymentMethod')}</FormError>
            <Button type="submit" size="lg" className="w-full" loading={form.busy} disabled={q.cart.hasIssues || quote.isPlaceholderData || !q.paymentMethods.some((m) => m.available)}>{online && <Lock className="size-4" aria-hidden />}{online ? `Pay ${rupees(q.total)}` : `Place order for ${rupees(q.total)}`}</Button>
            <p className="text-center text-sm text-muted">By ordering you accept our <Link href="/terms" target="_blank" className="underline underline-offset-2 hover:text-fg">terms</Link> and <Link href="/returns" target="_blank" className="underline underline-offset-2 hover:text-fg">return policy</Link>.</p>
          </div>
        </Step>
      </div>
      <section aria-labelledby="order-summary" className="stays hidden rounded-xl border border-line bg-surface p-6 lg:block">
        <h2 id="order-summary" className="mb-5 text-xl tracking-tight">{plural(q.cart.itemCount, 'item')}</h2>
        <Summary quote={q} refresh={refresh} />
      </section>
    </form>
  );
}
