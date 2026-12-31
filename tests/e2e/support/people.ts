/** Accounts the tests use. Nothing here exists outside a test database. */
export const PASSWORD = 'Luxora-demo-2026';

export const SHOPPERS = ['login', 'password', 'wishlist', 'cart', 'cod', 'online', 'declined', 'abandoned', 'cancel', 'exchange', 'review', 'profile', 'settings', 'changepass', 'mfa', 'tracking', 'suspend', 'invite', 'mobile', 'access', 'a11y'] as const;
export type Shopper = (typeof SHOPPERS)[number];
export const shopperEmail = (who: Shopper) => `${who}@e2e.test`;

/** Staff accounts from the demo seed. */
export const STAFF = { super: 'super@luxora.test', admin: 'admin@luxora.test', products: 'products@luxora.test', orders: 'orders@luxora.test', inventory: 'inventory@luxora.test', support: 'support@luxora.test' } as const;

export const ADDRESS = { fullName: 'Riya Sen', phone: '9876543210', line1: '14 Lake View Road', city: 'Kolkata', state: 'West Bengal', postalCode: '700029', country: 'IN' };
