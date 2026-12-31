import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { productPatchSchema, productQuerySchema, productSchema, suggestQuerySchema, type ProductInput, type ProductPatch, type ProductQuery } from '@luxora/validation';
import { AuditService } from '../common/audit.service.js';
import { Auth, Permit, Public, type AuthContext, type Request } from '../common/http.js';
import { ProductsService } from './products.service.js';

@ApiTags('Products')
@Controller('products')
export class ProductsController {
  constructor(
    private readonly products: ProductsService,
    private readonly audit: AuditService,
  ) {}

  @Public()
  @Get()
  list(@Query({ schema: productQuerySchema }) query: ProductQuery) {
    return this.products.list(query);
  }

  @Public()
  @Get('suggest')
  suggest(@Query({ schema: suggestQuerySchema }) query: { q: string }) {
    return this.products.suggest(query.q);
  }

  @Public()
  @Get('sitemap')
  sitemap() {
    return this.products.sitemap();
  }

  @Public()
  @Get(':slug')
  detail(@Param('slug') slug: string) {
    return this.products.detail(slug);
  }

  @Public()
  @Get(':slug/related')
  related(@Param('slug') slug: string) {
    return this.products.related(slug);
  }

  @Permit(['products:write'])
  @Post()
  async create(@Body({ schema: productSchema }) body: ProductInput, @Auth() auth: AuthContext, @Req() req: Request) {
    const product = await this.products.create(body, auth.userId);
    await this.audit.record(req, { action: 'product.create', entityType: 'Product', entityId: product.id, data: { name: product.name, status: product.status } });
    return product;
  }

  @Permit(['products:write'])
  @Patch(':id')
  async update(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: productPatchSchema }) body: ProductPatch, @Auth() auth: AuthContext, @Req() req: Request) {
    const product = await this.products.update(id, body, auth.userId);
    await this.audit.record(req, { action: 'product.update', entityType: 'Product', entityId: id, data: { name: product.name, fields: Object.keys(body) } });
    return product;
  }

  @Permit(['products:write'])
  @HttpCode(200)
  @Delete(':id')
  async remove(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    const result = await this.products.remove(id);
    await this.audit.record(req, { action: `product.${result.outcome}`, entityType: 'Product', entityId: id });
    return result;
  }
}
