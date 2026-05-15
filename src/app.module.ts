import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { APP_FILTER } from '@nestjs/core';
import { join } from 'path';

import { PurchaseOrder } from './purchase-orders/entities/purchase-order.entity';
import { ChangeRequest } from './change-requests/entities/change-request.entity';
import { ChangeRequestItem } from './change-requests/entities/change-request-item.entity';
import { PurchaseOrderVersion } from './history/entities/purchase-order-version.entity';

import { PurchaseOrdersModule } from './purchase-orders/purchase-orders.module';
import { ChangeRequestsModule } from './change-requests/change-requests.module';
import { HistoryModule } from './history/history.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRoot({
      type: 'better-sqlite3',
      database: process.env.DB_PATH || join(process.cwd(), 'data', 'sije.db'),
      entities: [PurchaseOrder, ChangeRequest, ChangeRequestItem, PurchaseOrderVersion],
      synchronize: true,
      logging: process.env.DB_LOG === '1',
    }),
    PurchaseOrdersModule,
    ChangeRequestsModule,
    HistoryModule,
  ],
  providers: [{ provide: APP_FILTER, useClass: HttpExceptionFilter }],
})
export class AppModule {}
