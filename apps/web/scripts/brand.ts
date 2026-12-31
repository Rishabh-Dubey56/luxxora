/**
 * Makes every size of the LUXORA logo from one source file: pnpm brand:build
 *
 * The source is logo.svg, logo.png, logo.webp or logo.jpg in apps/web/brand-source. Until that original is there,
 * it is the sign in the uploaded phone screenshot. The logo is never redrawn, recoloured or stretched. This script
 * only removes empty margins, scales and pads.
 */
import { copyFile, mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const root = path.resolve(import.meta.dirname, '..');
const sources = path.join(root, 'brand-source');
const UPLOAD = 'logo-upload.jpeg';
/** The photograph inside the screenshot, without the phone's status bar, and the whole sign in it with room on every side. */
const PHOTO = { left: 0, top: 421, width: 540, height: 360 };
const SIGN = { left: 96, top: 479, width: 444, height: 214 };
const BG = '#080711';
const CLEAR = { r: 0, g: 0, b: 0, alpha: 0 };

/** The original artwork as it is, without its transparent margins. Vector files are drawn large enough for every use. */
async function artwork(file: string): Promise<Buffer> {
  const { format, width } = await sharp(file).metadata();
  const image = await sharp(file, format === 'svg' ? { density: Math.min(9600, (72 * 1600) / width) } : {}).autoOrient().ensureAlpha().png().toBuffer();
  const alpha = await sharp(image).extractChannel('alpha').png().toBuffer();
  const { info } = await sharp(alpha).trim({ background: '#000', threshold: 1 }).toBuffer({ resolveWithObject: true });
  return sharp(image).extract({ left: -(info.trimOffsetLeft ?? 0), top: -(info.trimOffsetTop ?? 0), width: info.width, height: info.height }).png().toBuffer();
}

/** The sign with its outer edge faded to transparent, so the photo sits on the dark interface without a hard box. */
async function photographedSign(): Promise<Buffer> {
  const { width, height } = SIGN;
  const feather = Math.round(height * 0.085);
  const mask = await sharp({ create: { width, height, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 0 } } })
    .composite([{ input: Buffer.from(`<svg width="${width}" height="${height}"><rect x="${feather}" y="${feather}" width="${width - feather * 2}" height="${height - feather * 2}" rx="${feather * 2}" fill="#fff"/></svg>`) }])
    .png()
    .toBuffer();
  const soft = await sharp(mask).blur(feather * 0.45).png().toBuffer();
  const sign = await sharp(path.join(sources, UPLOAD)).extract(SIGN).png().toBuffer();
  return sharp(sign).composite([{ input: soft, blend: 'dest-in' }]).png().toBuffer();
}

const original = (await readdir(sources)).find((name) => /^logo\.(svg|png|webp|jpe?g)$/i.test(name));
const logo = original ? await artwork(path.join(sources, original)) : await photographedSign();

/** The whole logo in the middle of a picture of the given size, on the brand background. */
async function on(width: number, height: number, share: { width: number; height: number }) {
  const input = await sharp(logo).resize({ width: Math.round(width * share.width), height: Math.round(height * share.height), fit: 'contain', background: CLEAR }).png().toBuffer();
  const picture = await sharp({ create: { width, height, channels: 3, background: BG } }).composite([{ input, gravity: 'centre' }]).png().toBuffer();
  return sharp(picture).removeAlpha();
}
const icon = async (size: number, inset: number) => (await on(size, size, { width: 1 - inset * 2, height: 1 - inset * 2 })).png({ compressionLevel: 9 });

const out = path.join(root, 'public/brand');
const app = path.join(root, 'src/app');
await mkdir(out, { recursive: true });

// The interface. Twice the drawn size, for sharp screens.
await sharp(logo).resize({ width: 640, height: 214, fit: 'inside', withoutEnlargement: true }).webp({ quality: 92, alphaQuality: 95 }).toFile(path.join(root, 'src/components/brand/logo.webp'));
// Mail clients do not all read WebP or transparency, so email gets a PNG on the brand background. It always has the same shape.
await (await on(400, 193, { width: 1, height: 1 })).png({ compressionLevel: 9 }).toFile(path.join(out, 'logo-email.png'));
// Invoices are made by the API, which keeps its own copy.
await copyFile(path.join(out, 'logo-email.png'), path.join(root, '../api/assets/logo.png'));
await (await icon(64, 0)).toFile(path.join(app, 'icon.png'));
await (await icon(180, 0.03)).toFile(path.join(app, 'apple-icon.png'));
await (await icon(192, 0.03)).toFile(path.join(out, 'icon-192.png'));
await (await icon(512, 0.03)).toFile(path.join(out, 'icon-512.png'));
// Android crops maskable icons to a circle, so the logo stays inside the safe zone.
await (await icon(512, 0.14)).toFile(path.join(out, 'icon-maskable-512.png'));
// Link previews. The photograph fills them, artwork stands in the middle.
const preview = original ? await on(1200, 630, { width: 0.6, height: 0.5 }) : sharp(await sharp(path.join(sources, UPLOAD)).extract(PHOTO).png().toBuffer()).resize({ width: 1200, height: 630 });
await preview.jpeg({ quality: 88 }).toFile(path.join(out, 'og.jpg'));

console.log(`Made every size from ${original ?? UPLOAD}: src/components/brand, public/brand, src/app and apps/api/assets`);
