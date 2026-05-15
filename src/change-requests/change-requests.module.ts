import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { ChangeRequest } from './entities/change-request.entity';
import { ChangeRequestItem } from './entities/change-request-item.entity';
import { PurchaseOrder } from '../purchase-orders/entities/purchase-order.entity';
import { PurchaseOrderVersion } from '../history/entities/purchase-order-version.entity';

import { ChangeRequestsService } from './change-requests.service';
import { ChangeRequestsController } from './change-requests.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([ChangeRequest, ChangeRequestItem, PurchaseOrder, PurchaseOrderVersion]),
  ],
  providers: [ChangeRequestsService],
  controllers: [ChangeRequestsController],
  exports: [ChangeRequestsService],
})
export class ChangeRequestsModule {}
