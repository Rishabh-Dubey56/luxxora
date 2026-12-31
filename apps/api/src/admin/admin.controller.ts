import { Body, Controller, Delete, Get, HttpCode, Module, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  adminProductQuery, auditQuery, couponSchema, customerQuery, dashboardQuery, inventoryQuery, movementQuery, pageQuery, staffInviteSchema, staffRolesSchema, stockAdjustSchema, suspendSchema,
  type CouponInput,
} from '@luxora/validation';
import type { z } from 'zod';
import { AuditService } from '../common/audit.service.js';
import { Auth, Permit, StepUp, type AuthContext, type Request } from '../common/http.js';
import { CouponsService } from '../coupons/coupons.service.js';
import { ProductsService } from '../products/products.service.js';
import { DashboardService } from './dashboard.service.js';
import { PeopleService } from './people.service.js';
import { StockService } from './stock.service.js';

/** Permissions are checked on every route here, by the API, from the database. The interface only hides buttons. */
@ApiTags('Admin')
@Controller('admin')
export class AdminController {
  constructor(
    private readonly dashboards: DashboardService,
    private readonly people: PeopleService,
    private readonly stock: StockService,
    private readonly products: ProductsService,
    private readonly couponsService: CouponsService,
    private readonly audit: AuditService,
  ) {}

  @Permit(['dashboard:read'])
  @Get('dashboard')
  dashboard(@Query({ schema: dashboardQuery }) q: z.infer<typeof dashboardQuery>) {
    return this.dashboards.overview(q.days);
  }

  /** The same figures under the name the API contract lists, for longer ranges. */
  @Permit(['dashboard:read'])
  @Get('analytics')
  analytics(@Query({ schema: dashboardQuery }) q: z.infer<typeof dashboardQuery>) {
    return this.dashboards.overview(q.days);
  }

  // ───────────── products

  @Permit(['products:read'])
  @Get('products')
  productList(@Query({ schema: adminProductQuery }) q: z.infer<typeof adminProductQuery>) {
    return this.products.adminList(q);
  }

  @Permit(['products:read'])
  @Get('products/:id')
  product(@Param('id', ParseUUIDPipe) id: string) {
    return this.products.adminDetail(id);
  }

  // ───────────── inventory

  @Permit(['inventory:read'])
  @Get('inventory')
  inventory(@Query({ schema: inventoryQuery }) q: z.infer<typeof inventoryQuery>) {
    return this.stock.list(q);
  }

  @Permit(['inventory:read'])
  @Get('inventory/movements')
  movements(@Query({ schema: movementQuery }) q: z.infer<typeof movementQuery>) {
    return this.stock.movements(q);
  }

  @Permit(['inventory:write'])
  @Patch('inventory/:variantId')
  async adjust(@Param('variantId', ParseUUIDPipe) id: string, @Body({ schema: stockAdjustSchema }) body: z.infer<typeof stockAdjustSchema>, @Auth() auth: AuthContext, @Req() req: Request) {
    const { before, row } = await this.stock.adjust(id, body, auth.userId);
    await this.audit.record(req, { action: 'inventory.adjust', entityType: 'ProductVariant', entityId: id, data: { sku: row.sku, before, after: row.onHand, reason: body.reason, lowStockThreshold: body.lowStockThreshold } });
    return row;
  }

  // ───────────── customers

  @Permit(['customers:read'])
  @Get('customers')
  customers(@Query({ schema: customerQuery }) q: z.infer<typeof customerQuery>) {
    return this.people.customers(q);
  }

  @Permit(['customers:read'])
  @Get('customers/:id')
  customer(@Param('id', ParseUUIDPipe) id: string) {
    return this.people.customer(id);
  }

  @Permit(['customers:write'])
  @StepUp()
  @HttpCode(200)
  @Post('customers/:id/suspend')
  async suspend(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: suspendSchema }) body: z.infer<typeof suspendSchema>, @Auth() auth: AuthContext, @Req() req: Request) {
    const row = await this.people.suspend(id, body.reason, auth);
    await this.audit.record(req, { action: 'customer.suspend', entityType: 'User', entityId: id, data: { reason: body.reason } });
    return row;
  }

  @Permit(['customers:write'])
  @HttpCode(200)
  @Post('customers/:id/restore')
  async restore(@Param('id', ParseUUIDPipe) id: string, @Auth() auth: AuthContext, @Req() req: Request) {
    const row = await this.people.restore(id, auth);
    await this.audit.record(req, { action: 'customer.restore', entityType: 'User', entityId: id });
    return row;
  }

  @Permit(['customers:write'])
  @HttpCode(200)
  @Delete('customers/:id/sessions')
  async endSessions(@Param('id', ParseUUIDPipe) id: string, @Auth() auth: AuthContext, @Req() req: Request) {
    const result = await this.people.endSessions(id, auth);
    await this.audit.record(req, { action: 'customer.sessions_ended', entityType: 'User', entityId: id, data: result });
    return result;
  }

  // ───────────── staff and audit

  @Permit(['staff:write'])
  @Get('staff')
  staff() {
    return this.people.staff();
  }

  @Permit(['staff:write'])
  @StepUp()
  @HttpCode(200)
  @Post('staff')
  async promote(@Body({ schema: staffInviteSchema }) body: z.infer<typeof staffInviteSchema>, @Auth() auth: AuthContext, @Req() req: Request) {
    const { userId, before, after } = await this.people.promote(body.email, body.roles, auth);
    await this.audit.record(req, { action: 'staff.roles', entityType: 'User', entityId: userId, data: { before, after } });
    return this.people.staff();
  }

  @Permit(['staff:write'])
  @StepUp()
  @Put('staff/:id/roles')
  async roles(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: staffRolesSchema }) body: z.infer<typeof staffRolesSchema>, @Auth() auth: AuthContext, @Req() req: Request) {
    const { before, after } = await this.people.setRoles(id, body.roles, auth);
    await this.audit.record(req, { action: 'staff.roles', entityType: 'User', entityId: id, data: { before, after } });
    return this.people.staff();
  }

  @Permit(['audit:read'])
  @Get('audit')
  auditLog(@Query({ schema: auditQuery }) q: z.infer<typeof auditQuery>) {
    return this.people.audit(q);
  }

  // ───────────── coupons

  @Permit(['coupons:write'])
  @Get('coupons')
  coupons(@Query({ schema: pageQuery }) q: z.infer<typeof pageQuery>) {
    return this.couponsService.list(q);
  }

  @Permit(['coupons:write'])
  @Post('coupons')
  async addCoupon(@Body({ schema: couponSchema }) body: CouponInput, @Req() req: Request) {
    const row = await this.couponsService.create(body);
    await this.audit.record(req, { action: 'coupon.create', entityType: 'Coupon', entityId: row.id, data: { code: row.code, type: row.type, value: row.value } });
    return row;
  }

  @Permit(['coupons:write'])
  @Patch('coupons/:id')
  async editCoupon(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: couponSchema }) body: CouponInput, @Req() req: Request) {
    const row = await this.couponsService.update(id, body);
    await this.audit.record(req, { action: 'coupon.update', entityType: 'Coupon', entityId: id, data: { code: row.code, type: row.type, value: row.value, isActive: row.isActive } });
    return row;
  }

  @Permit(['coupons:write'])
  @HttpCode(200)
  @Delete('coupons/:id')
  async dropCoupon(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    const result = await this.couponsService.remove(id);
    await this.audit.record(req, { action: `coupon.${result.outcome}`, entityType: 'Coupon', entityId: id });
    return result;
  }
}

@Module({ controllers: [AdminController], providers: [DashboardService, PeopleService, StockService] })
export class AdminModule {}
