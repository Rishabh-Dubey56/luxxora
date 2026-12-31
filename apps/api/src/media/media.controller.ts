import { Controller, Module, Post, Req, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { AuditService } from '../common/audit.service.js';
import { Permit, RateLimit, type Request } from '../common/http.js';
import { ENV, type Env } from '../config/env.js';
import { MAX_UPLOAD_BYTES, MediaService } from './media.service.js';
import { LocalStorage, S3Storage, Storage } from './storage.js';

// No `storage` option means multer keeps the file in memory; nothing unchecked touches the disk.
const Upload = () => UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 2 } }));
const UploadBody = () => ApiBody({ schema: { type: 'object', required: ['file'], properties: { file: { type: 'string', format: 'binary' } } } });

@ApiTags('Media')
@ApiConsumes('multipart/form-data')
@Controller()
export class MediaController {
  constructor(private readonly media: MediaService, private readonly audit: AuditService) {}

  @Permit(['products:write', 'categories:write', 'content:write'])
  @Upload()
  @UploadBody()
  @Post('admin/media/images')
  async image(@UploadedFile() file: Express.Multer.File | undefined, @Req() req: Request) {
    const saved = await this.media.image(file?.buffer, 'catalog');
    await this.audit.record(req, { action: 'media.upload', entityType: 'Media', data: { url: saved.url } });
    return saved;
  }

  @Permit(['products:write'])
  @Upload()
  @UploadBody()
  @Post('admin/media/models')
  async model(@UploadedFile() file: Express.Multer.File | undefined, @Req() req: Request) {
    const saved = await this.media.model(file?.buffer);
    await this.audit.record(req, { action: 'media.upload', entityType: 'Media', data: { url: saved.url } });
    return saved;
  }

  /** Photos for a product review. */
  @RateLimit({ name: 'review-photo', limit: 20, windowSeconds: 3600 })
  @Upload()
  @UploadBody()
  @Post('reviews/photos')
  photo(@UploadedFile() file: Express.Multer.File | undefined) {
    return this.media.image(file?.buffer, 'reviews');
  }
}

@Module({
  controllers: [MediaController],
  providers: [MediaService, { provide: Storage, inject: [ENV], useFactory: (env: Env) => (env.MEDIA_DRIVER === 's3' ? new S3Storage(env) : new LocalStorage(env)) }],
  exports: [Storage],
})
export class MediaModule {}
