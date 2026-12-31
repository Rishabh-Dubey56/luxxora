/** Single source for brand wording. The logo itself is an image asset, see docs/brand.md. */
const name = 'LUXORA';

export const BRAND = {
  name,
  tagline: 'Shop the extraordinary.',
  phrase: 'Elevate your everyday.',
  description: `${name} is a curated store for audio, computing, wearables, gaming, fashion and home pieces with extraordinary design.`,
} as const;
