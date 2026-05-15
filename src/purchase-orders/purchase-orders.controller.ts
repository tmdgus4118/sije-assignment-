import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';

import { PurchaseOrdersService } from './purchase-orders.service';
import { CreatePurchaseOrderDto } from './dto/create-purchase-order.dto';
import { UpdateStatusDto } from './dto/update-status.dto';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { UserRole } from '../common/enums/user-role.enum';
import { RequestUser } from '../common/decorators/current-user.decorator';

@ApiTags('purchase-orders')
@UseGuards(RolesGuard)
@Controller('purchase-orders')
export class PurchaseOrdersController {
  constructor(private readonly purchaseOrdersService: PurchaseOrdersService) {}

  @Post()
  @Roles(UserRole.BUYER)
  @ApiOperation({ summary: '발주서 생성 (주문자 전용)' })
  @ApiResponse({ status: 201, description: '생성된 발주서' })
  async create(
    @Body() dto: CreatePurchaseOrderDto,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<Response> {
    const handler = async (): Promise<Response> => {
      const user = (req as Request & { user: RequestUser }).user;
      const po = await this.purchaseOrdersService.create(dto, user);
      return res.status(HttpStatus.CREATED).json(po);
    };
    try {
      return await handler();
    } catch (err) {
      throw err;
    }
  }

  @Get()
  @Roles(UserRole.BUYER, UserRole.SOURCING, UserRole.MANUFACTURER)
  @ApiOperation({ summary: '발주서 전체 목록 조회' })
  async findAll(@Req() _req: Request, @Res() res: Response): Promise<Response> {
    const handler = async (): Promise<Response> => {
      const list = await this.purchaseOrdersService.findAll();
      return res.status(HttpStatus.OK).json(list);
    };
    try {
      return await handler();
    } catch (err) {
      throw err;
    }
  }

  @Get(':id')
  @Roles(UserRole.BUYER, UserRole.SOURCING, UserRole.MANUFACTURER)
  @ApiOperation({ summary: '발주서 현재 상태 조회' })
  async findOne(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() _req: Request,
    @Res() res: Response,
  ): Promise<Response> {
    const handler = async (): Promise<Response> => {
      const po = await this.purchaseOrdersService.findOne(id);
      return res.status(HttpStatus.OK).json(po);
    };
    try {
      return await handler();
    } catch (err) {
      throw err;
    }
  }

  @Patch(':id/status')
  @Roles(UserRole.BUYER, UserRole.SOURCING)
  @ApiOperation({ summary: '발주서 상태 전환 (DRAFT→PENDING 은 주문자, 그 외는 소싱)' })
  async updateStatus(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateStatusDto,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<Response> {
    const handler = async (): Promise<Response> => {
      const user = (req as Request & { user: RequestUser }).user;
      const po = await this.purchaseOrdersService.updateStatus(id, dto.status, user);
      return res.status(HttpStatus.OK).json(po);
    };
    try {
      return await handler();
    } catch (err) {
      throw err;
    }
  }
}
