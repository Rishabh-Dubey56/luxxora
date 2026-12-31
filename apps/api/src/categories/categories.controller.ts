import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { brandPatchSchema, brandSchema, categoryPatchSchema, categorySchema, type BrandInput, type CategoryInput } from '@luxora/validation';
import { AuditService } from '../common/audit.service.js';
import { Permit, Public, type Request } from '../common/http.js';
import { CategoriesService } from './categories.service.js';

@ApiTags('Categories')
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categories: CategoriesService, private readonly audit: AuditService) {}

  @Public()
  @Get()
  list() {
    return this.categories.tree();
  }

  @Permit(['categories:write', 'products:read'])
  @Get('all')
  all() {
    return this.categories.tree(true);
  }

  @Public()
  @Get(':slug')
  detail(@Param('slug') slug: string) {
    return this.categories.detail(slug);
  }

  @Permit(['categories:write'])
  @Post()
  async create(@Body({ schema: categorySchema }) body: CategoryInput, @Req() req: Request) {
    const row = await this.categories.create(body);
    await this.audit.record(req, { action: 'category.create', entityType: 'Category', entityId: row.id, data: { name: row.name } });
    return row;
  }

  @Permit(['categories:write'])
  @Patch(':id')
  async update(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: categoryPatchSchema }) body: Partial<CategoryInput>, @Req() req: Request) {
    const row = await this.categories.update(id, body);
    await this.audit.record(req, { action: 'category.update', entityType: 'Category', entityId: id, data: body });
    return row;
  }

  @Permit(['categories:write'])
  @HttpCode(200)
  @Delete(':id')
  async remove(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    await this.categories.remove(id);
    await this.audit.record(req, { action: 'category.delete', entityType: 'Category', entityId: id });
    return { ok: true };
  }
}

@ApiTags('Brands')
@Controller('brands')
export class BrandsController {
  constructor(private readonly categories: CategoriesService, private readonly audit: AuditService) {}

  @Public()
  @Get()
  list() {
    return this.categories.brands();
  }

  @Permit(['products:read'])
  @Get('all')
  all() {
    return this.categories.brands(true);
  }

  @Permit(['products:write'])
  @Post()
  async create(@Body({ schema: brandSchema }) body: BrandInput, @Req() req: Request) {
    const row = await this.categories.createBrand(body);
    await this.audit.record(req, { action: 'brand.create', entityType: 'Brand', entityId: row.id, data: { name: row.name } });
    return row;
  }

  @Permit(['products:write'])
  @Patch(':id')
  async update(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: brandPatchSchema }) body: Partial<BrandInput>, @Req() req: Request) {
    const row = await this.categories.updateBrand(id, body);
    await this.audit.record(req, { action: 'brand.update', entityType: 'Brand', entityId: id, data: body });
    return row;
  }

  @Permit(['products:write'])
  @HttpCode(200)
  @Delete(':id')
  async remove(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    await this.categories.removeBrand(id);
    await this.audit.record(req, { action: 'brand.delete', entityType: 'Brand', entityId: id });
    return { ok: true };
  }
}
