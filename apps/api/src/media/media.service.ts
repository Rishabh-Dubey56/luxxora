import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import sharp, { type OutputInfo } from 'sharp';
import { z } from 'zod';
import { badRequest } from '../common/errors.js';
import { Storage } from './storage.js';

export const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;
const MAX_REVIEW_BYTES = 6 * 1024 * 1024;
const READABLE = new Set(['jpeg', 'png', 'webp', 'avif', 'heif']);

const part = z.array(z.object({ uri: z.string().optional() })).default([]);
const gltf = z.object({ asset: z.object({ version: z.string() }), extensionsRequired: z.array(z.string()).default([]), buffers: part, images: part });
/** Compression whose decoders the storefront does not carry. Meshopt and uncompressed models open. */
const UNREADABLE = new Set(['KHR_draco_mesh_compression', 'KHR_texture_basisu']);

/** A binary glTF starts with "glTF", version 2 and its own length. The first part inside is JSON and describes the rest. */
function readGlb(b: Buffer): z.infer<typeof gltf> | null {
  if (b.length < 20 || b.toString('latin1', 0, 4) !== 'glTF' || b.readUInt32LE(4) !== 2 || b.readUInt32LE(8) !== b.length || b.toString('latin1', 16, 20) !== 'JSON') return null;
  try {
    return gltf.parse(JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12))));
  } catch {
    return null;
  }
}

/**
 * The browser's file name and type are ignored. Images are decoded and written again as WebP, which
 * drops metadata such as GPS and anything hidden in the file; whatever does not decode is refused.
 */
@Injectable()
export class MediaService {
  constructor(private readonly storage: Storage) {}

  async image(file: Buffer | undefined, folder: 'catalog' | 'reviews'): Promise<{ url: string; width: number; height: number }> {
    if (!file?.length) throw badRequest('NO_FILE', 'Choose a file to upload');
    if (folder === 'reviews' && file.length > MAX_REVIEW_BYTES) throw badRequest('FILE_TOO_LARGE', 'Photos can be up to 6 MB');
    let out: { data: Buffer; info: OutputInfo };
    try {
      const source = sharp(file, { limitInputPixels: 50_000_000, failOn: 'error' });
      const meta = await source.metadata();
      if (!READABLE.has(meta.format)) throw new Error('format');
      out = await source.rotate().resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true }).webp({ quality: 86, alphaQuality: 92 }).toBuffer({ resolveWithObject: true });
    } catch {
      throw badRequest('BAD_IMAGE', 'Upload a JPEG, PNG, WebP or AVIF image');
    }
    const url = await this.storage.put(`${folder}/${randomUUID()}.webp`, out.data, 'image/webp');
    return { url, width: out.info.width, height: out.info.height };
  }

  async model(file: Buffer | undefined): Promise<{ url: string }> {
    if (!file?.length) throw badRequest('NO_FILE', 'Choose a file to upload');
    const model = readGlb(file);
    if (!model) throw badRequest('BAD_MODEL', 'Upload a .glb file (glTF 2.0 binary)');
    if (model.extensionsRequired.some((x) => UNREADABLE.has(x))) throw badRequest('BAD_MODEL', 'This model is compressed with Draco or KTX2, which the shop cannot open. Export it without them or use Meshopt');
    if ([...model.buffers, ...model.images].some((p) => p.uri && !p.uri.startsWith('data:'))) throw badRequest('BAD_MODEL', 'This model needs other files. Export everything into one .glb file');
    return { url: await this.storage.put(`models/${randomUUID()}.glb`, file, 'model/gltf-binary') };
  }
}
