import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../database/database.module';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';
import { PublicCatalogController } from './public-catalog.controller';

@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [ProductsController, PublicCatalogController],
  providers: [ProductsService],
})
export class ProductsModule {}
