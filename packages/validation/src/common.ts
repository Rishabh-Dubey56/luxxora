import { z } from 'zod';

const trimmed = (max: number) => z.string().trim().max(max, `Keep this under ${max} characters`);
export const text = (min: number, max: number, message = 'This field is required') => trimmed(max).min(min, message);

/** Empty strings from forms count as "not provided". */
export const optionalText = (max: number) =>
  z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), trimmed(max).optional());
export const nullableText = (max: number) =>
  z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? null : v), trimmed(max).nullish());

export const uuid = z.uuid('Choose a valid option');
export const slug = z
  .string()
  .trim()
  .toLowerCase()
  .min(2, 'Use at least 2 characters')
  .max(120, 'Keep this under 120 characters')
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and single hyphens');
export const email = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address').max(254));

/** Indian mobile number, stored as +91XXXXXXXXXX. */
export const phone = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s()-]/g, ''))
  .pipe(z.string().regex(/^(?:\+?91|0)?[6-9]\d{9}$/, 'Enter a 10-digit Indian mobile number'))
  .transform((v) => `+91${v.slice(-10)}`);
export const optionalPhone = z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), phone.optional());

export const password = z
  .string()
  .min(10, 'Use at least 10 characters')
  .max(128, 'Keep this under 128 characters')
  .refine((v) => /[a-z]/i.test(v) && /\d/.test(v), 'Include at least one letter and one number');

/** Accepts numbers or strings and yields a two-decimal string for Decimal columns. */
export const money = z
  .union([z.string().trim(), z.number()])
  .transform((v) => (typeof v === 'number' ? v.toString() : v.replace(/,/g, '')))
  .pipe(z.string().regex(/^\d{1,8}(?:\.\d{1,2})?$/, 'Enter an amount such as 2499 or 2499.50'))
  .transform((v) => Number(v).toFixed(2));
export const positiveMoney = money.refine((v) => Number(v) > 0, 'Enter an amount above zero');
export const optionalMoney = z.preprocess((v) => (v === '' || v === undefined ? null : v), money.nullable());

export const optionalDate = z.preprocess((v) => (v === '' || v === undefined ? null : v), z.coerce.date().nullable());
export const optionalInt = (min: number, max: number) =>
  z.preprocess((v) => (v === '' || v === undefined ? null : v), z.coerce.number().int().min(min).max(max).nullable());

export const pageQuery = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

/** Repeated or comma-separated query values become a clean list. */
export const listParam = z.preprocess((v) => {
  const raw = Array.isArray(v) ? v : v === undefined || v === '' ? [] : [v];
  return [...new Set(raw.flatMap((x) => String(x).split(',')).map((x) => x.trim()).filter(Boolean))];
}, z.array(z.string().max(120)).max(30));

export const flag = z.preprocess(
  (v) => (v === 'true' || v === '1' ? true : v === 'false' || v === '0' ? false : v),
  z.boolean().optional(),
);

/** Internal path or https link; blocks javascript: and protocol-relative URLs. */
export const href = z
  .string()
  .trim()
  .max(500)
  .regex(/^(?:\/(?!\/)[^\s]*|https:\/\/[^\s]+)$/, 'Use a path such as /shop or an https:// link');
/** Media the store serves itself, or an https URL from the configured media host. */
export const mediaUrl = z
  .string()
  .trim()
  .max(500)
  .regex(/^(?:\/(?!\/)[\w\-./]+|https:\/\/[^\s"'<>]+)$/, 'Upload an image or use an https:// link');

/**
 * PATCH version of an object schema. Zod fills defaults even for keys that were left out, which would
 * silently reset stored values, so only keys the caller actually sent are kept.
 */
export function patchOf<S extends z.ZodRawShape>(schema: z.ZodObject<S>) {
  const partial = z.object(schema.shape).partial();
  return z.record(z.string(), z.unknown()).transform((sent, ctx) => {
    const parsed = partial.safeParse(sent);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) ctx.addIssue({ code: 'custom', path: issue.path, message: issue.message });
      return z.NEVER;
    }
    return Object.fromEntries(Object.entries(parsed.data).filter(([key]) => key in sent)) as Partial<z.infer<z.ZodObject<S>>>;
  });
}
