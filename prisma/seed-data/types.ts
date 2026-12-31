/** Colour keys match the render file names: {slug}-{key}-front.webp */
export interface SeedColor {
  key: string;
  name: string;
  hex: string;
}
export interface SeedSize {
  label: string;
  /** Added to the base price. */
  extra?: number;
}
export interface SeedProduct {
  slug: string;
  name: string;
  brand: string;
  category: string;
  tagline: string;
  description: string;
  highlights: string[];
  /** Group, label, value. */
  specs: [string, string, string][];
  tags: string[];
  hsn: string;
  price: number;
  mrp?: number;
  colors: SeedColor[];
  sizes?: SeedSize[];
  /** Units per variant. */
  stock: number;
  /** Days since it went on sale. */
  age: number;
  featured?: boolean;
  /** Timed offer: offer price and how many days it still runs. */
  offer?: { price: number; days: number };
  returnable?: boolean;
}
