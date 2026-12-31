# Brand and design

- [The logo](#the-logo)
- [Replacing the logo](#replacing-the-logo)
- [Design tokens](#design-tokens)
- [Two motifs](#two-motifs)
- [Motion](#motion)
- [3D](#3d)
- [Product pictures and models](#product-pictures-and-models)
- [Words](#words)

## The logo

The uploaded picture is the only source: [`apps/web/brand-source/logo-upload.jpeg`](../apps/web/brand-source/logo-upload.jpeg). `pnpm brand:build` makes every size from it. The script, [`brand.ts`](../apps/web/scripts/brand.ts), trims the phone's screen around the photograph, scales, softens the outer edge into transparency and pads the icons. Shapes, letters, proportions and colours stay as they are.

| Made by the script | Used in |
|---|---|
| `src/components/brand/logo.webp` | Navigation, phone menu, footer, sign-in, customer and admin dashboards, order confirmation |
| `public/brand/logo-email.png` | Emails |
| `apps/api/assets/logo.png` | Invoices |
| `src/app/icon.png`, `apple-icon.png`, `public/brand/icon-*.png` | Browser tab and app icons |
| `public/brand/og.jpg` | Link previews |

Rules: always use the `Logo` component and set only its height. Keep it on the dark background. Never set the name in ordinary type where the logo belongs.

## Replacing the logo

The active source is the vector wordmark [`apps/web/brand-source/logo.svg`](../apps/web/brand-source/logo.svg), which replaces the earlier angled phone screenshot (`logo-upload.jpeg`, whose sign read "LUXXORA"). To replace it with other artwork:

1. Put it into `apps/web/brand-source` as `logo.svg` or `logo.png`. A PNG should be transparent and at least 1000 pixels wide.
2. Run `pnpm brand:build`, look at the results, and commit them.
3. Build and deploy the shop as for any other change.

The file is used whole. Only empty, transparent margins are removed. Any shape works: a wide logo gets a box 2.6 times as wide as high, and icons, emails and invoices show it in the middle of their own shape. The address of the logo changes with the file, so no browser keeps showing the old one.

The name, the tagline and the phrase in all texts come from [`packages/shared-types/src/brand.ts`](../packages/shared-types/src/brand.ts). The sender of emails and the seller on invoices take the name from there too, unless `MAIL_FROM` and `SELLER_NAME` are set.

## Design tokens

All tokens are at the top of [`globals.css`](../apps/web/src/app/globals.css). Components use only their names, so one change reaches every page.

| Role | Token | Value |
|---|---|---|
| Page | `bg` | `#080711` |
| Sections | `surface` | `#100d1d` |
| Cards | `card` | `#171326` |
| Light: rings, edges, focus | `primary`, `accent`, `neon` | `#8b5cf6`, `#a855f7`, `#c084fc` |
| Buttons | `fill` | `#7c3aed`. One step darker than `primary`, so white labels reach a contrast of 4.5 to 1 |
| Text | `fg`, `muted` | `#f8fafc`, `#a1a1aa` |
| Borders | `line` | `rgb(168 85 247 / 0.2)` |

Headlines are set in Space Grotesk and text in Manrope. Both are served by the shop itself. Type sizes, radii, shadows, glow, durations, layers and breakpoints are tokens too.

## Two motifs

The reference video shows a product on a glowing round platform with ribbons of light. Both return in small ways everywhere:

- **The plinth.** A bright ring under whatever matters most: the hero, the product view, the order confirmation, empty pages.
- **The line of light.** One thin violet line for progress and place: under the active menu entry, along the checkout steps, on the delivery timeline.

Use one of them per view. Everything around them stays quiet, which is what makes them glow.

## Motion

- Framer Motion moves pages, menus, dialogs, cards and sections that scroll into view. Small effects such as hover are CSS.
- Three durations: 150, 260 and 600 milliseconds.
- People who prefer less motion get no movement, only short fades. This holds for 3D, the opening scene and scrolling as well.
- The opening scene plays once per visit, only on large screens, and ends at the first click, key or scroll. To see it again, delete the cookie `lx_intro`.

## 3D

Live 3D appears in three places: the hero, the opening scene, and the 3D view on product pages. Everything else that feels deep is CSS perspective.

[`use-3d.ts`](../apps/web/src/lib/use-3d.ts) decides whether it runs. It needs a screen at least 768 pixels wide, a real graphics chip with WebGL 2, 4 GB of memory and 4 processor cores, and neither reduced motion nor data saving. The button in the hero overrides that in both directions.

While it runs, the picture gets coarser when frames take too long, and below 24 frames per second the still picture takes over. The page is complete without 3D: search engines, phones and screen readers miss nothing.

## Product pictures and models

| | Format | Advice |
|---|---|---|
| Pictures | JPEG, PNG, WebP or AVIF, up to 12 MB | Square, at least 1000 pixels, transparent background |
| Models | `.glb` (glTF 2.0), up to 12 MB | Everything in one file, front facing you, under 300 kB after packing. Any size fits. Draco and KTX2 are not supported |

Upload both in the dashboard under Products. Hero banners show the 3D model of the product they are linked to, and the banner's own picture where 3D does not run.

Pack models before uploading them. This is what the demo models went through:

```bash
npx @gltf-transform/cli@4.5.1 optimize model.glb packed.glb \
  --compress meshopt --texture-compress webp --texture-size 1024 --simplify false
```

The demo products were modelled and photographed with the scripts in [`tools/studio`](../tools/studio/README.md). All brands and products are invented.

## Words

Plain, short sentences in sentence case. Say what happened and what to do next. Buttons name the action, such as "Place order". The tagline is "SHOP THE EXTRAORDINARY." and the second line is "ELEVATE YOUR EVERYDAY."
