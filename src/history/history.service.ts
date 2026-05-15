import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThanOrEqual, Repository } from 'typeorm';

import { PurchaseOrder } from '../purchase-orders/entities/purchase-order.entity';
import {
  FieldDelta,
  PurchaseOrderVersion,
} from './entities/purchase-order-version.entity';

export interface VersionDiffResult {
  purchaseOrderId: string;
  fromVersion: number;
  toVersion: number;
  fromEffectiveAt: Date;
  toEffectiveAt: Date;
  differences: FieldDelta[];
}

@Injectable()
export class HistoryService {
  private readonly logger = new Logger(HistoryService.name);

  constructor(
    @InjectRepository(PurchaseOrder)
    private readonly purchaseOrderRepo: Repository<PurchaseOrder>,
    @InjectRepository(PurchaseOrderVersion)
    private readonly versionRepo: Repository<PurchaseOrderVersion>,
  ) {}

  private assertPurchaseOrderExists = async (purchaseOrderId: string): Promise<void> => {
    const exists = await this.purchaseOrderRepo.exist({ where: { id: purchaseOrderId } });
    if (!exists) {
      throw new NotFoundException(`발주서를 찾을 수 없습니다. (id=${purchaseOrderId})`);
    }
  };

  listHistory = async (purchaseOrderId: string): Promise<PurchaseOrderVersion[]> => {
    try {
      await this.assertPurchaseOrderExists(purchaseOrderId);
      return await this.versionRepo.find({
        where: { purchaseOrderId },
        order: { version: 'ASC' },
      });
    } catch (err) {
      if (err instanceof NotFoundException) throw err;
      this.logger.error(`변경 이력 조회 실패(${purchaseOrderId}): ${(err as Error).message}`);
      throw new InternalServerErrorException('변경 이력 조회 중 오류가 발생했습니다.');
    }
  };

  getByVersion = async (
    purchaseOrderId: string,
    version: number,
  ): Promise<PurchaseOrderVersion> => {
    try {
      if (!Number.isInteger(version) || version < 1) {
        throw new BadRequestException('version 은 1 이상의 정수여야 합니다.');
      }
      await this.assertPurchaseOrderExists(purchaseOrderId);
      const v = await this.versionRepo.findOne({ where: { purchaseOrderId, version } });
      if (!v) {
        throw new NotFoundException(
          `발주서(${purchaseOrderId})의 ${version} 번째 버전을 찾을 수 없습니다.`,
        );
      }
      return v;
    } catch (err) {
      if (err instanceof BadRequestException || err instanceof NotFoundException) {
        throw err;
      }
      this.logger.error(`버전 조회 실패: ${(err as Error).message}`);
      throw new InternalServerErrorException('버전 조회 중 오류가 발생했습니다.');
    }
  };

  getAtTimestamp = async (
    purchaseOrderId: string,
    at: string | Date,
  ): Promise<PurchaseOrderVersion> => {
    try {
      const ts = at instanceof Date ? at : new Date(at);
      if (Number.isNaN(ts.getTime())) {
        throw new BadRequestException('at 파라미터가 유효한 날짜/시간이 아닙니다.');
      }
      await this.assertPurchaseOrderExists(purchaseOrderId);

      const v = await this.versionRepo.findOne({
        where: { purchaseOrderId, effectiveAt: LessThanOrEqual(ts) },
        order: { effectiveAt: 'DESC', version: 'DESC' },
      });
      if (!v) {
        throw new NotFoundException(
          `해당 시점(${ts.toISOString()}) 이전의 발주서 상태를 찾을 수 없습니다.`,
        );
      }
      return v;
    } catch (err) {
      if (err instanceof BadRequestException || err instanceof NotFoundException) {
        throw err;
      }
      this.logger.error(`시점 조회 실패: ${(err as Error).message}`);
      throw new InternalServerErrorException('시점 조회 중 오류가 발생했습니다.');
    }
  };

  diff = async (
    purchaseOrderId: string,
    fromVersion: number,
    toVersion: number,
  ): Promise<VersionDiffResult> => {
    try {
      if (
        !Number.isInteger(fromVersion) ||
        !Number.isInteger(toVersion) ||
        fromVersion < 1 ||
        toVersion < 1
      ) {
        throw new BadRequestException('fromVersion / toVersion 은 1 이상의 정수여야 합니다.');
      }
      if (fromVersion === toVersion) {
        throw new BadRequestException('서로 다른 두 버전을 지정해야 합니다.');
      }

      const [from, to] = await Promise.all([
        this.getByVersion(purchaseOrderId, fromVersion),
        this.getByVersion(purchaseOrderId, toVersion),
      ]);

      const fields: (keyof PurchaseOrderVersion)[] = [
        'productName',
        'quantity',
        'unitPrice',
        'specification',
        'dueDate',
        'status',
      ];
      const differences: FieldDelta[] = [];
      for (const field of fields) {
        const before = from[field];
        const after = to[field];
        const equal =
          typeof before === 'object' || typeof after === 'object'
            ? JSON.stringify(before) === JSON.stringify(after)
            : before === after;
        if (!equal) {
          differences.push({ field: String(field), before, after });
        }
      }

      return {
        purchaseOrderId,
        fromVersion: from.version,
        toVersion: to.version,
        fromEffectiveAt: from.effectiveAt,
        toEffectiveAt: to.effectiveAt,
        differences,
      };
    } catch (err) {
      if (err instanceof BadRequestException || err instanceof NotFoundException) {
        throw err;
      }
      this.logger.error(`버전 비교 실패: ${(err as Error).message}`);
      throw new InternalServerErrorException('버전 비교 중 오류가 발생했습니다.');
    }
  };
}
