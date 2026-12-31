interface SeedCategory {
  slug: string;
  name: string;
  description: string;
  /** Product whose render illustrates the category. */
  cover: string;
  children: { slug: string; name: string; description: string }[];
}

export const CATEGORIES: SeedCategory[] = [
  {
    slug: 'headphones', name: 'Headphones', description: 'Over-ear, open-back and in-ear listening, tuned for detail.', cover: 'auralis-aura-one-obsidian',
    children: [
      { slug: 'over-ear', name: 'Over-Ear', description: 'Full-size headphones for long listening.' },
      { slug: 'earbuds', name: 'Earbuds', description: 'Small, wireless and ready for the commute or the gym.' },
    ],
  },
  {
    slug: 'smartphones', name: 'Smartphones', description: 'Flagship cameras, folding screens and all-day batteries.', cover: 'kairon-x1-pro-void',
    children: [
      { slug: 'flagship-phones', name: 'Flagship Phones', description: 'The best cameras and displays we carry.' },
      { slug: 'foldable-phones', name: 'Foldables', description: 'A tablet that folds into a pocket.' },
    ],
  },
  {
    slug: 'laptops', name: 'Laptops', description: 'Thin, fast machines for work, study and studio time.', cover: 'vertiq-studio-16-graphite',
    children: [
      { slug: 'ultraportables', name: 'Ultraportables', description: 'Light enough to forget in your bag.' },
      { slug: 'creator-laptops', name: 'Creator Laptops', description: 'Colour-accurate screens and serious graphics.' },
    ],
  },
  {
    slug: 'smart-watches', name: 'Smart Watches', description: 'Health, time and notifications on your wrist.', cover: 'chronova-orbit-obsidian',
    children: [
      { slug: 'smartwatches', name: 'Smartwatches', description: 'Full-featured watches with bright always-on displays.' },
      { slug: 'fitness-bands', name: 'Fitness Bands', description: 'Slim trackers that last for weeks.' },
    ],
  },
  {
    slug: 'gaming-accessories', name: 'Gaming Accessories', description: 'Mice, keyboards, controllers and headsets built for response.', cover: 'phantix-vortex-black',
    children: [
      { slug: 'mice-keyboards', name: 'Mice & Keyboards', description: 'Fast sensors and hot-swappable switches.' },
      { slug: 'controllers-headsets', name: 'Controllers & Headsets', description: 'Precise sticks and positional sound.' },
    ],
  },
  {
    slug: 'electronics', name: 'Electronics', description: 'Speakers, displays, cameras and power for everyday life.', cover: 'voltara-resonance-360-charcoal',
    children: [
      { slug: 'speakers-displays', name: 'Speakers & Displays', description: 'Sound and picture for any room.' },
      { slug: 'cameras-spatial', name: 'Cameras & Spatial', description: 'Capture the world or step into another.' },
      { slug: 'charging-power', name: 'Charging & Power', description: 'Keep everything topped up.' },
    ],
  },
  {
    slug: 'fashion', name: 'Fashion', description: 'Eyewear, watches, bags and small pieces with a quiet edge.', cover: 'noctelle-eclipse-black',
    children: [
      { slug: 'watches-jewellery', name: 'Watches & Jewellery', description: 'Mechanical watches and polished metal.' },
      { slug: 'eyewear-headwear', name: 'Eyewear & Headwear', description: 'Sunglasses and caps.' },
      { slug: 'bags-wallets', name: 'Bags & Wallets', description: 'Carry less, carry better.' },
    ],
  },
  {
    slug: 'home-accessories', name: 'Home Accessories', description: 'Light, scent and objects that change a room.', cover: 'lumeo-halo-lamp-black',
    children: [
      { slug: 'lighting-clocks', name: 'Lighting & Clocks', description: 'Lamps and clocks that glow.' },
      { slug: 'decor-fragrance', name: 'Decor & Fragrance', description: 'Vases, candles and diffusers.' },
    ],
  },
];

/** Demonstration brands. None of them is a real company. */
export const BRANDS = [
  { slug: 'auralis', name: 'Auralis', description: 'Headphones and earbuds tuned by ear, then checked by machine.', featured: true },
  { slug: 'kairon', name: 'Kairon', description: 'Phones built around light: better cameras, better screens.', featured: true },
  { slug: 'vertiq', name: 'Vertiq', description: 'Laptops cut from a single block of aluminium.', featured: true },
  { slug: 'chronova', name: 'Chronova', description: 'Watches that know your heart as well as the hour.', featured: true },
  { slug: 'phantix', name: 'Phantix', description: 'Gaming gear measured in milliseconds.', featured: true },
  { slug: 'voltara', name: 'Voltara', description: 'Everyday electronics with a studio finish.', featured: true },
  { slug: 'noctelle', name: 'Noctelle', description: 'Accessories for people who dress in the dark, on purpose.', featured: true },
  { slug: 'lumeo', name: 'Lumeo', description: 'Objects for the home, designed around light.', featured: true },
];
