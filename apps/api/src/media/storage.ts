import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { Inject, Injectable } from '@nestjs/common';
import { ENV, type Env } from '../config/env.js';

/** Where uploads are kept. Names are random, so a file never changes and can be cached for a year. */
export abstract class Storage {
  /** The start of every address this store hands out, without a slash at the end. */
  abstract readonly base: string;
  abstract put(key: string, body: Buffer, contentType: string): Promise<string>;
}

@Injectable()
export class LocalStorage extends Storage {
  readonly base = '/media';
  constructor(@Inject(ENV) private readonly env: Env) {
    super();
  }
  async put(key: string, body: Buffer): Promise<string> {
    const file = path.join(path.resolve(this.env.MEDIA_LOCAL_DIR), key);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, body);
    return `${this.base}/${key}`;
  }
}

/** Works with AWS S3, Cloudflare R2 and any other S3-compatible store. */
@Injectable()
export class S3Storage extends Storage {
  readonly base: string;
  private readonly client: S3Client;
  constructor(@Inject(ENV) private readonly env: Env) {
    super();
    this.base = env.S3_PUBLIC_URL!.replace(/\/+$/, '');
    this.client = new S3Client({
      region: env.S3_REGION,
      endpoint: env.S3_ENDPOINT,
      forcePathStyle: env.S3_FORCE_PATH_STYLE,
      credentials: { accessKeyId: env.S3_ACCESS_KEY_ID ?? '', secretAccessKey: env.S3_SECRET_ACCESS_KEY ?? '' },
    });
  }
  async put(key: string, body: Buffer, contentType: string): Promise<string> {
    await this.client.send(new PutObjectCommand({ Bucket: this.env.S3_BUCKET, Key: key, Body: body, ContentType: contentType, CacheControl: 'public, max-age=31536000, immutable' }));
    return `${this.base}/${key}`;
  }
}
