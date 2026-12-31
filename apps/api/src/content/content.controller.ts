import { Body, Controller, Delete, Get, HttpCode, Module, Param, ParseUUIDPipe, Patch, Post, Query, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  bannerSchema, homeSectionSchema, newsletterSchema, shippingMethodSchema, subscriberQuery, type BannerInput, type HomeSectionInput,
} from '@luxora/validation';
import { z } from 'zod';
import { AuditService } from '../common/audit.service.js';
import { Permit, Public, RateLimit, type Request, type Response } from '../common/http.js';
import { ContentService } from './content.service.js';
import { NewsletterService } from './newsletter.service.js';

const linkToken = z.object({ token: z.string().min(20).max(600) });

@ApiTags('Storefront content')
@Controller()
export class ContentController {
  constructor(private readonly content: ContentService, private readonly newsletter: NewsletterService) {}

  @Public()
  @Get('content/home')
  home() {
    return this.content.home();
  }

  /** What delivery costs, for the help pages. */
  @Public()
  @Get('content/shipping')
  delivery() {
    return this.content.shippingMethods(true);
  }

  @Public()
  @Get('content/config')
  config() {
    return this.content.config();
  }

  @Public()
  @RateLimit({ name: 'newsletter', limit: 8, windowSeconds: 3600 })
  @HttpCode(200)
  @Post('newsletter/subscribe')
  async subscribe(@Body({ schema: newsletterSchema }) body: z.infer<typeof newsletterSchema>) {
    await this.newsletter.subscribe(body.email);
    return { ok: true };
  }

  @Public()
  @HttpCode(200)
  @Post('newsletter/confirm')
  confirm(@Body({ schema: linkToken }) body: z.infer<typeof linkToken>) {
    return this.newsletter.confirm(body.token);
  }

  @Public()
  @HttpCode(200)
  @Post('newsletter/unsubscribe')
  async leave(@Body({ schema: linkToken }) body: z.infer<typeof linkToken>) {
    await this.newsletter.leave(body.token);
    return { ok: true };
  }
}

@ApiTags('Admin: content')
@Permit(['content:write'])
@Controller('admin')
export class AdminContentController {
  constructor(private readonly content: ContentService, private readonly newsletter: NewsletterService, private readonly audit: AuditService) {}

  @Get('banners')
  banners() {
    return this.content.adminBanners();
  }

  @Post('banners')
  async addBanner(@Body({ schema: bannerSchema }) body: BannerInput, @Req() req: Request) {
    const row = await this.content.saveBanner(null, body);
    await this.audit.record(req, { action: 'banner.create', entityType: 'Banner', entityId: row.id, data: { title: body.title } });
    return row;
  }

  @Patch('banners/:id')
  async editBanner(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: bannerSchema }) body: BannerInput, @Req() req: Request) {
    const row = await this.content.saveBanner(id, body);
    await this.audit.record(req, { action: 'banner.update', entityType: 'Banner', entityId: id, data: { title: body.title, isActive: body.isActive } });
    return row;
  }

  @HttpCode(200)
  @Delete('banners/:id')
  async dropBanner(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    await this.content.removeBanner(id);
    await this.audit.record(req, { action: 'banner.delete', entityType: 'Banner', entityId: id });
    return { ok: true };
  }

  @Get('home-sections')
  sections() {
    return this.content.adminSections();
  }

  @Patch('home-sections/:id')
  async editSection(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: homeSectionSchema }) body: HomeSectionInput, @Req() req: Request) {
    await this.content.saveSection(id, body);
    await this.audit.record(req, { action: 'home_section.update', entityType: 'HomeSection', entityId: id, data: { title: body.title, isActive: body.isActive } });
    return this.content.adminSections();
  }

  @Get('shipping-methods')
  shipping() {
    return this.content.shippingMethods();
  }

  @Post('shipping-methods')
  async addShipping(@Body({ schema: shippingMethodSchema }) body: z.infer<typeof shippingMethodSchema>, @Req() req: Request) {
    const row = await this.content.saveShippingMethod(null, body);
    await this.audit.record(req, { action: 'shipping.create', entityType: 'ShippingMethod', entityId: row.id, data: { code: row.code, price: row.price } });
    return row;
  }

  @Patch('shipping-methods/:id')
  async editShipping(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: shippingMethodSchema }) body: z.infer<typeof shippingMethodSchema>, @Req() req: Request) {
    const row = await this.content.saveShippingMethod(id, body);
    await this.audit.record(req, { action: 'shipping.update', entityType: 'ShippingMethod', entityId: id, data: { code: row.code, price: row.price, isActive: row.isActive } });
    return row;
  }

  @Get('subscribers')
  subscribers(@Query({ schema: subscriberQuery }) q: z.infer<typeof subscriberQuery>) {
    return this.newsletter.list(q);
  }

  @Get('subscribers/export')
  async exportSubscribers(@Req() req: Request, @Res() res: Response) {
    const csv = await this.newsletter.exportCsv();
    await this.audit.record(req, { action: 'subscribers.export', entityType: 'NewsletterSubscriber' });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="subscribers.csv"');
    res.send(csv);
  }
}

@Module({ controllers: [ContentController, AdminContentController], providers: [ContentService, NewsletterService] })
export class ContentModule {}
