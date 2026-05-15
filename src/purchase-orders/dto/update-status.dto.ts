import { ApiProperty } from '@nestjs/swagger';
import { IsEnum } from 'class-validator';
import { PurchaseOrderStatus } from '../../common/enums/purchase-order-status.enum';

export class UpdateStatusDto {
  @ApiProperty({ enum: PurchaseOrderStatus, example: PurchaseOrderStatus.CONFIRMED })
  @IsEnum(PurchaseOrderStatus)
  status: PurchaseOrderStatus;
}
