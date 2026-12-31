import { Global, Module } from '@nestjs/common';
import { BrandsController, CategoriesController } from '../categories/categories.controller.js';
import { CategoriesService } from '../categories/categories.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { ProductsController } from './products.controller.js';
import { ProductsService } from './products.service.js';
import { PostgresSearch, SearchProvider } from './search.js';

@Global()
@Module({
  controllers: [ProductsController, CategoriesController, BrandsController],
  providers: [ProductsService, CategoriesService, InventoryService, { provide: SearchProvider, useClass: PostgresSearch }],
  exports: [ProductsService, CategoriesService, InventoryService],
})
export class CatalogModule {}
