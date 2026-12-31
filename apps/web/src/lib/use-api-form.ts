'use client';

import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, type DefaultValues, type FieldValues, type Path, type UseFormProps } from 'react-hook-form';
import type { z } from 'zod';
import { ApiFailure, messageOf } from './api';

/**
 * React Hook Form with the schema the API uses. The server's own field messages land next to their
 * fields, so both checks read the same to the person filling in the form.
 */
export function useApiForm<S extends z.ZodType<FieldValues, FieldValues>>(
  schema: S,
  { onSubmit, ...options }: Omit<UseFormProps<z.input<S>, unknown, z.output<S>>, 'resolver' | 'defaultValues'> & { defaultValues?: DefaultValues<z.input<S>>; onSubmit: (values: z.output<S>) => Promise<unknown> },
) {
  type In = z.input<S>;
  const [formError, setFormError] = useState<string>();
  const form = useForm<In, unknown, z.output<S>>({ mode: 'onTouched', ...options, resolver: zodResolver(schema) });

  const submit = form.handleSubmit(async (values) => {
    setFormError(undefined);
    try {
      await onSubmit(values);
    } catch (err) {
      const fields = err instanceof ApiFailure ? Object.entries(err.fields) : [];
      let placed = 0;
      for (const [name, message] of fields) {
        if (form.getValues(name as Path<In>) === undefined && !(name in (form.formState.defaultValues ?? {}))) continue;
        form.setError(name as Path<In>, { message }, { shouldFocus: placed === 0 });
        placed++;
      }
      if (!placed) setFormError(messageOf(err));
    }
  });

  /** Dot paths work too: err('address.city'). */
  const err = (name: Path<In>): string | undefined => form.getFieldState(name, form.formState).error?.message;
  return { ...form, submit, err, formError, busy: form.formState.isSubmitting };
}
