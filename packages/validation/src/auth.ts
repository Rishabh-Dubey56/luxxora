import { z } from 'zod';
import { email, optionalPhone, password, phone, text } from './common.js';

export const registerSchema = z
  .object({
    name: text(2, 80, 'Enter your full name'),
    email,
    phone: optionalPhone,
    password,
    confirmPassword: z.string(),
    acceptTerms: z.boolean().refine((v) => v, 'Accept the terms to continue'),
    marketing: z.boolean().default(false),
  })
  .refine((v) => v.password === v.confirmPassword, { path: ['confirmPassword'], message: 'Passwords do not match' });

export const loginSchema = z.object({ email, password: z.string().min(1, 'Enter your password').max(128) });
export const mfaLoginSchema = z.object({ challenge: z.string().min(20).max(200), code: text(6, 20, 'Enter the 6-digit code') });
export const tokenSchema = z.object({ token: z.string().min(1).max(200) });
export const forgotPasswordSchema = z.object({ email });
export const resetPasswordSchema = z
  .object({ token: z.string().min(1).max(200), password, confirmPassword: z.string() })
  .refine((v) => v.password === v.confirmPassword, { path: ['confirmPassword'], message: 'Passwords do not match' });
export const changePasswordSchema = z
  .object({ currentPassword: z.string().max(128).default(''), password, confirmPassword: z.string() })
  .refine((v) => v.password === v.confirmPassword, { path: ['confirmPassword'], message: 'Passwords do not match' });
export const stepUpSchema = z.object({
  password: z.string().max(128).optional(),
  code: z.string().trim().max(20).optional(),
});
export const mfaCodeSchema = z.object({ code: text(6, 20, 'Enter the 6-digit code') });

export const profileSchema = z.object({ name: text(2, 80, 'Enter your full name'), phone: optionalPhone });
export const preferencesSchema = z.object({
  emailOrderUpdates: z.boolean().optional(),
  emailMarketing: z.boolean().optional(),
  inAppUpdates: z.boolean().optional(),
  preferredPayment: z.enum(['RAZORPAY', 'COD']).nullable().optional(),
});

export const INDIAN_STATES = [
  'Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir',
  'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya',
  'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura',
  'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
] as const;

const addressFields = {
  fullName: text(2, 80, 'Enter the name for delivery'),
  phone,
  line1: text(5, 160, 'Enter the house number and street'),
  line2: z.string().trim().max(160).optional(),
  landmark: z.string().trim().max(120).optional(),
  city: text(2, 80, 'Enter the city'),
  state: z.enum(INDIAN_STATES, 'Choose a state'),
  postalCode: z.string().trim().regex(/^[1-9]\d{5}$/, 'Enter a 6-digit PIN code'),
  country: z.literal('IN', 'Delivery is available in India only').default('IN'),
};
export const shippingAddressSchema = z.object(addressFields);
export const addressSchema = z.object({
  ...addressFields,
  label: z.string().trim().min(1, 'Name this address').max(30).default('Home'),
  isDefault: z.boolean().default(false),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type AddressInput = z.infer<typeof addressSchema>;
export type ShippingAddressInput = z.infer<typeof shippingAddressSchema>;
export type ProfileInput = z.infer<typeof profileSchema>;
export type PreferencesInput = z.infer<typeof preferencesSchema>;
