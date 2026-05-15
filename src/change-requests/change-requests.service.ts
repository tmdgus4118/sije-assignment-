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

import { ChangeRequest } from './entities/change-request.entity';
import { ChangeRequestItem } from './entities/change-request-item.entity';
import { PurchaseOrder } from '../purchase-orders/entities/purchase-order.entity';
import {
  PurchaseOrderVersion,
  FieldDelta,
} from '../history/entities/purchase-order-version.entity';

import { CreateChangeRequestDto } from './dto/create-change-request.dto';
import { ReviewChangeRequestDto } from './dto/review-change-request.dto';
import { ChangeRequestStatus } from '../common/enums/change-request-status.enum';
import { UserRole } from '../common/enums/user-role.enum';
import { RequestUser } from '../common/decorators/current-user.decorator';
import {
  PURCHASE_ORDER_STATUS_ORDER,
  PurchaseOrderStatus,
} from '../common/enums/purchase-order-status.enum';
import { isEqualValue, validateChangeValue } from './utils/change-validation.util';

@Injectable()
export class ChangeRequestsService {
  private readonly logger = new Logger(ChangeRequestsService.name);

  constructor(
    @InjectRepository(ChangeRequest)
    private readonly changeRequestRepo: Repository<ChangeRequest>,
    @InjectRepository(PurchaseOrder)
    private readonly purchaseOrderRepo: Repository<PurchaseOrder>,
    @InjectRepository(PurchaseOrderVersion)
    private readonly versionRepo: Repository<PurchaseOrderVersion>,
    private readonly dataSource: DataSource,
  ) {}

  create = async (
    purchaseOrderId: string,
    dto: CreateChangeRequestDto,
    user: RequestUser,
  ): Promise<ChangeRequest> => {
    try {
      if (user.role !== UserRole.BUYER) {
        throw new ForbiddenException('변경 요청은 주문자(BUYER)만 생성할 수 있습니다.');
      }
      if (!dto.items || dto.items.length === 0) {
        throw new BadRequestException('변경 항목은 1개 이상이어야 합니다.');
      }

      const po = await this.purchaseOrderRepo.findOne({ where: { id: purchaseOrderId } });
      if (!po) {
        throw new NotFoundException(`발주서를 찾을 수 없습니다. (id=${purchaseOrderId})`);
      }
      if (
        PURCHASE_ORDER_STATUS_ORDER[po.status] <
        PURCHASE_ORDER_STATUS_ORDER[PurchaseOrderStatus.CONFIRMED]
      ) {
        throw new BadRequestException(
          `CONFIRMED 이상 상태의 발주서에 대해서만 변경 요청을 생성할 수 있습니다. 현재 상태: ${po.status}`,
        );
      }

      const existingPending = await this.changeRequestRepo.findOne({
        where: { purchaseOrderId, status: ChangeRequestStatus.PENDING },
      });
      if (existingPending) {
        throw new ConflictException(
          `이미 처리 대기 중인 변경 요청이 존재합니다. (changeRequestId=${existingPending.id})`,
        );
      }

      const seenFields = new Set<string>();
      let actualChangeCount = 0;
      for (const item of dto.items) {
        if (seenFields.has(item.field)) {
          throw new BadRequestException(`동일 필드(${item.field})를 중복으로 변경 요청할 수 없습니다.`);
        }
        seenFields.add(item.field);
        validateChangeValue(item.field, item.newValue);
        const currentValue = (po as unknown as Record<string, unknown>)[item.field];
        if (!isEqualValue(currentValue, item.newValue)) {
          actualChangeCount += 1;
        }
      }
      if (actualChangeCount === 0) {
        throw new BadRequestException('현재 발주서와 동일한 값으로는 변경 요청을 생성할 수 없습니다.');
      }

      const cr = this.changeRequestRepo.create({
        purchaseOrderId,
        requestedBy: user.id,
        reason: dto.reason,
        status: ChangeRequestStatus.PENDING,
        items: dto.items.map((it) =>
          ({
            field: it.field,
            newValue: it.newValue,
          }) as ChangeRequestItem,
        ),
      });

      return await this.changeRequestRepo.save(cr);
    } catch (err) {
      if (
        err instanceof BadRequestException ||
        err instanceof ConflictException ||
        err instanceof ForbiddenException ||
        err instanceof NotFoundException
      ) {
        throw err;
      }
      this.logger.error(`변경 요청 생성 실패: ${(err as Error).message}`, (err as Error).stack);
      throw new InternalServerErrorException('변경 요청 생성 중 오류가 발생했습니다.');
    }
  };

  findByPurchaseOrder = async (purchaseOrderId: string): Promise<ChangeRequest[]> => {
    try {
      return await this.changeRequestRepo.find({
        where: { purchaseOrderId },
        order: { createdAt: 'DESC' },
      });
    } catch (err) {
      this.logger.error(`변경 요청 목록 조회 실패: ${(err as Error).message}`);
      throw new InternalServerErrorException('변경 요청 목록 조회 중 오류가 발생했습니다.');
    }
  };

  findOne = async (id: string): Promise<ChangeRequest> => {
    try {
      const cr = await this.changeRequestRepo.findOne({ where: { id } });
      if (!cr) {
        throw new NotFoundException(`변경 요청을 찾을 수 없습니다. (id=${id})`);
      }
      return cr;
    } catch (err) {
      if (err instanceof NotFoundException) throw err;
      this.logger.error(`변경 요청 조회 실패(${id}): ${(err as Error).message}`);
      throw new InternalServerErrorException('변경 요청 조회 중 오류가 발생했습니다.');
    }
  };

  approve = async (
    id: string,
    dto: ReviewChangeRequestDto,
    user: RequestUser,
  ): Promise<{ changeRequest: ChangeRequest; purchaseOrder: PurchaseOrder; version: PurchaseOrderVersion }> => {
    try {
      if (user.role !== UserRole.SOURCING) {
        throw new ForbiddenException('변경 요청 승인은 소싱(SOURCING)만 수행할 수 있습니다.');
      }

      return await this.dataSource.transaction(async (manager) => {
        const crRepo = manager.getRepository(ChangeRequest);
        const poRepo = manager.getRepository(PurchaseOrder);
        const versionRepo = manager.getRepository(PurchaseOrderVersion);

        const cr = await crRepo.findOne({ where: { id } });
        if (!cr) {
          throw new NotFoundException(`변경 요청을 찾을 수 없습니다. (id=${id})`);
        }
        if (cr.status !== ChangeRequestStatus.PENDING) {
          throw new ConflictException(
            `PENDING 상태의 변경 요청만 승인할 수 있습니다. 현재 상태: ${cr.status}`,
          );
        }

        const po = await poRepo.findOne({ where: { id: cr.purchaseOrderId } });
        if (!po) {
          throw new NotFoundException(`발주서를 찾을 수 없습니다. (id=${cr.purchaseOrderId})`);
        }
        if (
          PURCHASE_ORDER_STATUS_ORDER[po.status] <
          PURCHASE_ORDER_STATUS_ORDER[PurchaseOrderStatus.CONFIRMED]
        ) {
          throw new BadRequestException(
            `CONFIRMED 이상 상태의 발주서만 변경할 수 있습니다. 현재 상태: ${po.status}`,
          );
        }

        const deltas: FieldDelta[] = [];
        for (const item of cr.items) {
          const before = (po as unknown as Record<string, unknown>)[item.field];
          if (!isEqualValue(before, item.newValue)) {
            deltas.push({ field: item.field, before, after: item.newValue });
            (po as unknown as Record<string, unknown>)[item.field] = item.newValue;
          }
        }

        if (deltas.length === 0) {
          throw new BadRequestException(
            '승인 시점에 실제로 변경되는 필드가 없습니다. 변경 요청을 다시 확인하세요.',
          );
        }

        const nextVersion = po.currentVersion + 1;
        po.currentVersion = nextVersion;
        const savedPo = await poRepo.save(po);

        const version = versionRepo.create({
          purchaseOrderId: savedPo.id,
          version: nextVersion,
          productName: savedPo.productName,
          quantity: savedPo.quantity,
          unitPrice: savedPo.unitPrice,
          specification: savedPo.specification,
          dueDate: savedPo.dueDate,
          status: savedPo.status,
          changedFields: deltas,
          changeRequestId: cr.id,
          changedBy: user.id,
          changeReason: cr.reason,
        });
        const savedVersion = await versionRepo.save(version);

        cr.status = ChangeRequestStatus.APPROVED;
        cr.reviewedBy = user.id;
        cr.reviewComment = dto.reviewComment ?? null;
        cr.reviewedAt = new Date();
        const savedCr = await crRepo.save(cr);

        return { changeRequest: savedCr, purchaseOrder: savedPo, version: savedVersion };
      });
    } catch (err) {
      if (
        err instanceof BadRequestException ||
        err instanceof ConflictException ||
        err instanceof ForbiddenException ||
        err instanceof NotFoundException
      ) {
        throw err;
      }
      this.logger.error(`변경 요청 승인 실패(${id}): ${(err as Error).message}`, (err as Error).stack);
      throw new InternalServerErrorException('변경 요청 승인 중 오류가 발생했습니다.');
    }
  };

  reject = async (
    id: string,
    dto: ReviewChangeRequestDto,
    user: RequestUser,
  ): Promise<ChangeRequest> => {
    try {
      if (user.role !== UserRole.SOURCING) {
        throw new ForbiddenException('변경 요청 반려는 소싱(SOURCING)만 수행할 수 있습니다.');
      }
      const cr = await this.changeRequestRepo.findOne({ where: { id } });
      if (!cr) {
        throw new NotFoundException(`변경 요청을 찾을 수 없습니다. (id=${id})`);
      }
      if (cr.status !== ChangeRequestStatus.PENDING) {
        throw new ConflictException(
          `PENDING 상태의 변경 요청만 반려할 수 있습니다. 현재 상태: ${cr.status}`,
        );
      }
      cr.status = ChangeRequestStatus.REJECTED;
      cr.reviewedBy = user.id;
      cr.reviewComment = dto.reviewComment ?? null;
      cr.reviewedAt = new Date();
      return await this.changeRequestRepo.save(cr);
    } catch (err) {
      if (
        err instanceof BadRequestException ||
        err instanceof ConflictException ||
        err instanceof ForbiddenException ||
        err instanceof NotFoundException
      ) {
        throw err;
      }
      this.logger.error(`변경 요청 반려 실패(${id}): ${(err as Error).message}`, (err as Error).stack);
      throw new InternalServerErrorException('변경 요청 반려 중 오류가 발생했습니다.');
    }
  };
}
