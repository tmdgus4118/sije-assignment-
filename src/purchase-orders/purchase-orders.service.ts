import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';

import { PurchaseOrder } from './entities/purchase-order.entity';
import { PurchaseOrderVersion } from '../history/entities/purchase-order-version.entity';
import { CreatePurchaseOrderDto } from './dto/create-purchase-order.dto';
import {
  PURCHASE_ORDER_STATUS_ORDER,
  PurchaseOrderStatus,
} from '../common/enums/purchase-order-status.enum';
import { UserRole } from '../common/enums/user-role.enum';
import { RequestUser } from '../common/decorators/current-user.decorator';

@Injectable()
export class PurchaseOrdersService {
  private readonly logger = new Logger(PurchaseOrdersService.name);

  constructor(
    @InjectRepository(PurchaseOrder)
    private readonly purchaseOrderRepo: Repository<PurchaseOrder>,
    @InjectRepository(PurchaseOrderVersion)
    private readonly versionRepo: Repository<PurchaseOrderVersion>,
    private readonly dataSource: DataSource,
  ) {}

  create = async (dto: CreatePurchaseOrderDto, user: RequestUser): Promise<PurchaseOrder> => {
    try {
      if (user.role !== UserRole.BUYER) {
        throw new ForbiddenException('발주서는 주문자(BUYER)만 생성할 수 있습니다.');
      }

      const po = this.purchaseOrderRepo.create({
        productName: dto.productName,
        quantity: dto.quantity,
        unitPrice: dto.unitPrice,
        specification: dto.specification,
        dueDate: dto.dueDate,
        buyerId: user.id,
        status: PurchaseOrderStatus.DRAFT,
        currentVersion: 1,
      });

      return await this.dataSource.transaction(async (manager) => {
        const saved = await manager.getRepository(PurchaseOrder).save(po);
        const initial = manager.getRepository(PurchaseOrderVersion).create({
          purchaseOrderId: saved.id,
          version: 1,
          productName: saved.productName,
          quantity: saved.quantity,
          unitPrice: saved.unitPrice,
          specification: saved.specification,
          dueDate: saved.dueDate,
          status: saved.status,
          changedFields: null,
          changeRequestId: null,
          changedBy: user.id,
          changeReason: '발주서 최초 생성',
        });
        await manager.getRepository(PurchaseOrderVersion).save(initial);
        return saved;
      });
    } catch (err) {
      if (err instanceof ForbiddenException) throw err;
      this.logger.error(`발주서 생성 실패: ${(err as Error).message}`, (err as Error).stack);
      throw new InternalServerErrorException('발주서 생성 중 오류가 발생했습니다.');
    }
  };

  findAll = async (): Promise<PurchaseOrder[]> => {
    try {
      return await this.purchaseOrderRepo.find({ order: { createdAt: 'DESC' } });
    } catch (err) {
      this.logger.error(`발주서 목록 조회 실패: ${(err as Error).message}`);
      throw new InternalServerErrorException('발주서 목록 조회 중 오류가 발생했습니다.');
    }
  };

  findOne = async (id: string): Promise<PurchaseOrder> => {
    try {
      const po = await this.purchaseOrderRepo.findOne({ where: { id } });
      if (!po) {
        throw new NotFoundException(`발주서를 찾을 수 없습니다. (id=${id})`);
      }
      return po;
    } catch (err) {
      if (err instanceof NotFoundException) throw err;
      this.logger.error(`발주서 조회 실패(${id}): ${(err as Error).message}`);
      throw new InternalServerErrorException('발주서 조회 중 오류가 발생했습니다.');
    }
  };

  updateStatus = async (
    id: string,
    nextStatus: PurchaseOrderStatus,
    user: RequestUser,
  ): Promise<PurchaseOrder> => {
    try {
      const po = await this.findOne(id);

      const allowedTransitions: Record<PurchaseOrderStatus, { role: UserRole; next: PurchaseOrderStatus[] }> = {
        [PurchaseOrderStatus.DRAFT]: { role: UserRole.BUYER, next: [PurchaseOrderStatus.PENDING] },
        [PurchaseOrderStatus.PENDING]: { role: UserRole.SOURCING, next: [PurchaseOrderStatus.CONFIRMED] },
        [PurchaseOrderStatus.CONFIRMED]: {
          role: UserRole.SOURCING,
          next: [PurchaseOrderStatus.IN_PRODUCTION],
        },
        [PurchaseOrderStatus.IN_PRODUCTION]: {
          role: UserRole.SOURCING,
          next: [PurchaseOrderStatus.COMPLETED],
        },
        [PurchaseOrderStatus.COMPLETED]: { role: UserRole.SOURCING, next: [] },
      };

      const rule = allowedTransitions[po.status];
      if (!rule.next.includes(nextStatus)) {
        throw new BadRequestException(
          `현재 상태(${po.status})에서는 ${nextStatus} 로 전환할 수 없습니다.`,
        );
      }
      if (user.role !== rule.role) {
        throw new ForbiddenException(`${po.status} → ${nextStatus} 전환은 ${rule.role} 역할만 가능합니다.`);
      }
      if (po.status === PurchaseOrderStatus.DRAFT && po.buyerId !== user.id) {
        throw new ForbiddenException('본인이 생성한 발주서만 제출할 수 있습니다.');
      }

      return await this.dataSource.transaction(async (manager) => {
        po.status = nextStatus;
        const saved = await manager.getRepository(PurchaseOrder).save(po);

        const last = await manager.getRepository(PurchaseOrderVersion).findOne({
          where: { purchaseOrderId: po.id },
          order: { version: 'DESC' },
        });
        if (last && last.status !== nextStatus) {
          await manager.getRepository(PurchaseOrderVersion).update(last.id, { status: nextStatus });
        }
        return saved;
      });
    } catch (err) {
      if (
        err instanceof NotFoundException ||
        err instanceof ForbiddenException ||
        err instanceof BadRequestException ||
        err instanceof ConflictException
      ) {
        throw err;
      }
      this.logger.error(`발주서 상태 변경 실패(${id}): ${(err as Error).message}`);
      throw new InternalServerErrorException('발주서 상태 변경 중 오류가 발생했습니다.');
    }
  };

  assertConfirmedOrLater = (po: PurchaseOrder): void => {
    if (
      PURCHASE_ORDER_STATUS_ORDER[po.status] <
      PURCHASE_ORDER_STATUS_ORDER[PurchaseOrderStatus.CONFIRMED]
    ) {
      throw new BadRequestException(
        `CONFIRMED 이상 상태의 발주서만 변경 요청할 수 있습니다. 현재 상태: ${po.status}`,
      );
    }
  };
}
