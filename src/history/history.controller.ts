import {
  BadRequestException,
  Controller,
  Get,
  HttpStatus,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';

import { HistoryService } from './history.service';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { UserRole } from '../common/enums/user-role.enum';

@ApiTags('history')
@UseGuards(RolesGuard)
@Controller('purchase-orders/:purchaseOrderId/history')
export class HistoryController {
  constructor(private readonly historyService: HistoryService) {}

  @Get()
  @Roles(UserRole.BUYER, UserRole.SOURCING, UserRole.MANUFACTURER)
  @ApiOperation({ summary: '발주서 변경 이력 (시간순)' })
  async listHistory(
    @Param('purchaseOrderId', new ParseUUIDPipe()) purchaseOrderId: string,
    @Req() _req: Request,
    @Res() res: Response,
  ): Promise<Response> {
    const handler = async (): Promise<Response> => {
      const versions = await this.historyService.listHistory(purchaseOrderId);
      return res.status(HttpStatus.OK).json(versions);
    };
    try {
      return await handler();
    } catch (err) {
      throw err;
    }
  }

  @Get('versions/:version')
  @Roles(UserRole.BUYER, UserRole.SOURCING, UserRole.MANUFACTURER)
  @ApiOperation({ summary: 'N 번째 버전 발주서 상태 조회' })
  async getByVersion(
    @Param('purchaseOrderId', new ParseUUIDPipe()) purchaseOrderId: string,
    @Param('version', new ParseIntPipe()) version: number,
    @Req() _req: Request,
    @Res() res: Response,
  ): Promise<Response> {
    const handler = async (): Promise<Response> => {
      const v = await this.historyService.getByVersion(purchaseOrderId, version);
      return res.status(HttpStatus.OK).json(v);
    };
    try {
      return await handler();
    } catch (err) {
      throw err;
    }
  }

  @Get('at')
  @Roles(UserRole.BUYER, UserRole.SOURCING, UserRole.MANUFACTURER)
  @ApiOperation({ summary: '특정 시점의 발주서 상태 조회' })
  @ApiQuery({ name: 'timestamp', required: true, description: 'ISO8601 (예: 2025-02-15T10:00:00Z)' })
  async getAtTimestamp(
    @Param('purchaseOrderId', new ParseUUIDPipe()) purchaseOrderId: string,
    @Query('timestamp') timestamp: string,
    @Req() _req: Request,
    @Res() res: Response,
  ): Promise<Response> {
    const handler = async (): Promise<Response> => {
      if (!timestamp) {
        throw new BadRequestException('timestamp 쿼리 파라미터는 필수입니다.');
      }
      const v = await this.historyService.getAtTimestamp(purchaseOrderId, timestamp);
      return res.status(HttpStatus.OK).json(v);
    };
    try {
      return await handler();
    } catch (err) {
      throw err;
    }
  }

  @Get('diff')
  @Roles(UserRole.BUYER, UserRole.SOURCING, UserRole.MANUFACTURER)
  @ApiOperation({ summary: '두 버전 간 비교' })
  @ApiQuery({ name: 'from', required: true, example: 1 })
  @ApiQuery({ name: 'to', required: true, example: 3 })
  async diff(
    @Param('purchaseOrderId', new ParseUUIDPipe()) purchaseOrderId: string,
    @Query('from', new ParseIntPipe()) fromVersion: number,
    @Query('to', new ParseIntPipe()) toVersion: number,
    @Req() _req: Request,
    @Res() res: Response,
  ): Promise<Response> {
    const handler = async (): Promise<Response> => {
      const result = await this.historyService.diff(purchaseOrderId, fromVersion, toVersion);
      return res.status(HttpStatus.OK).json(result);
    };
    try {
      return await handler();
    } catch (err) {
      throw err;
    }
  }
}
