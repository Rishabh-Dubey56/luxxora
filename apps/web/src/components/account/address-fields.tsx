'use client';

import type { FieldValues, Path, UseFormRegister } from 'react-hook-form';
import { INDIAN_STATES } from '@luxora/validation';
import { Field, Input, Select } from '../ui/form';

/** The delivery address inputs, shared by checkout and the address book. `prefix` places them in a larger form. */
export function AddressFields<T extends FieldValues>({ register, err, prefix = '' }: { register: UseFormRegister<T>; err: (name: Path<T>) => string | undefined; prefix?: string }) {
  const at = (name: string) => `${prefix}${name}` as Path<T>;
  const f = (name: string) => ({ ...register(at(name)) });
  return (
    <div className="grid gap-5 sm:grid-cols-6">
      <Field label="Name for delivery" error={err(at('fullName'))} className="sm:col-span-3"><Input autoComplete="shipping name" {...f('fullName')} /></Field>
      <Field label="Mobile number for delivery" error={err(at('phone'))} className="sm:col-span-3"><Input type="tel" inputMode="tel" autoComplete="shipping tel" {...f('phone')} /></Field>
      <Field label="Address" error={err(at('line1'))} className="sm:col-span-6"><Input autoComplete="shipping address-line1" placeholder="House number, building, street" {...f('line1')} /></Field>
      <Field label="Area" optional error={err(at('line2'))} className="sm:col-span-3"><Input autoComplete="shipping address-line2" {...f('line2')} /></Field>
      <Field label="Landmark" optional error={err(at('landmark'))} className="sm:col-span-3"><Input placeholder="Near the metro station" {...f('landmark')} /></Field>
      <Field label="PIN code" error={err(at('postalCode'))} className="sm:col-span-2"><Input inputMode="numeric" maxLength={6} autoComplete="shipping postal-code" {...f('postalCode')} /></Field>
      <Field label="City" error={err(at('city'))} className="sm:col-span-2"><Input autoComplete="shipping address-level2" {...f('city')} /></Field>
      <Field label="State" error={err(at('state'))} className="sm:col-span-2">
        <Select autoComplete="shipping address-level1" defaultValue="" {...f('state')}><option value="" disabled>Choose</option>{INDIAN_STATES.map((s) => <option key={s}>{s}</option>)}</Select>
      </Field>
      <Field label="Country" hint="We deliver within India." className="sm:col-span-6"><Select {...f('country')}><option value="IN">India</option></Select></Field>
    </div>
  );
}

export const EMPTY_ADDRESS = { fullName: '', phone: '', line1: '', line2: '', landmark: '', city: '', state: '' as never, postalCode: '', country: 'IN' as const };
