import { Module, ValidationPipe } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { APP_FILTER } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';

import { PurchaseOrder } from '../src/purchase-orders/entities/purchase-order.entity';
import { ChangeRequest } from '../src/change-requests/entities/change-request.entity';
import { ChangeRequestItem } from '../src/change-requests/entities/change-request-item.entity';
import { PurchaseOrderVersion } from '../src/history/entities/purchase-order-version.entity';

import { PurchaseOrdersModule } from '../src/purchase-orders/purchase-orders.module';
import { ChangeRequestsModule } from '../src/change-requests/change-requests.module';
import { HistoryModule } from '../src/history/history.module';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';

@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: 'better-sqlite3',
      database: ':memory:',
      entities: [PurchaseOrder, ChangeRequest, ChangeRequestItem, PurchaseOrderVersion],
      synchronize: true,
      dropSchema: true,
    }),
    PurchaseOrdersModule,
    ChangeRequestsModule,
    HistoryModule,
  ],
  providers: [{ provide: APP_FILTER, useClass: HttpExceptionFilter }],
})
export class TestAppModule {}

export const createTestApp = async (): Promise<{ app: INestApplication; moduleRef: TestingModule }> => {
  const moduleRef: TestingModule = await Test.createTestingModule({
    imports: [TestAppModule],
  }).compile();

  const app = moduleRef.createNestApplication();
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());
  app.setGlobalPrefix('api');
  await app.init();
  return { app, moduleRef };
};

export const BUYER_HEADERS = { 'x-user-role': 'BUYER', 'x-user-id': 'buyer-001' };
export const SOURCING_HEADERS = { 'x-user-role': 'SOURCING', 'x-user-id': 'sourcing-001' };
export const MANUFACTURER_HEADERS = { 'x-user-role': 'MANUFACTURER', 'x-user-id': 'mfg-001' };
