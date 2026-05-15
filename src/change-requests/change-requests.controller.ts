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

import { ChangeRequestsService } from './change-requests.service';
import { CreateChangeRequestDto } from './dto/create-change-request.dto';
import { ReviewChangeRequestDto } from './dto/review-change-request.dto';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { UserRole } from '../common/enums/user-role.enum';
import { RequestUser } from '../common/decorators/current-user.decorator';

@ApiTags('change-requests')
@UseGuards(RolesGuard)
@Controller()
export class ChangeRequestsController {
  constructor(private readonly changeRequestsService: ChangeRequestsService) {}

  @Post('purchase-orders/:purchaseOrderId/change-requests')
  @Roles(UserRole.BUYER)
  @ApiOperation({ summary: '변경 요청 생성 (주문자 전용)' })
  @ApiResponse({ status: 201 })
  async create(
    @Param('purchaseOrderId', new ParseUUIDPipe()) purchaseOrderId: string,
    @Body() dto: CreateChangeRequestDto,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<Response> {
    const handler = async (): Promise<Response> => {
      const user = (req as Request & { user: RequestUser }).user;
      const cr = await this.changeRequestsService.create(purchaseOrderId, dto, user);
      return res.status(HttpStatus.CREATED).json(cr);
    };
    try {
      return await handler();
    } catch (err) {
      throw err;
    }
  }

  @Get('purchase-orders/:purchaseOrderId/change-requests')
  @Roles(UserRole.BUYER, UserRole.SOURCING, UserRole.MANUFACTURER)
  @ApiOperation({ summary: '특정 발주서의 변경 요청 목록' })
  async findByPo(
    @Param('purchaseOrderId', new ParseUUIDPipe()) purchaseOrderId: string,
    @Req() _req: Request,
    @Res() res: Response,
  ): Promise<Response> {
    const handler = async (): Promise<Response> => {
      const list = await this.changeRequestsService.findByPurchaseOrder(purchaseOrderId);
      return res.status(HttpStatus.OK).json(list);
    };
    try {
      return await handler();
    } catch (err) {
      throw err;
    }
  }

  @Get('change-requests/:id')
  @Roles(UserRole.BUYER, UserRole.SOURCING, UserRole.MANUFACTURER)
  @ApiOperation({ summary: '변경 요청 단건 조회' })
  async findOne(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() _req: Request,
    @Res() res: Response,
  ): Promise<Response> {
    const handler = async (): Promise<Response> => {
      const cr = await this.changeRequestsService.findOne(id);
      return res.status(HttpStatus.OK).json(cr);
    };
    try {
      return await handler();
    } catch (err) {
      throw err;
    }
  }

  @Patch('change-requests/:id/approve')
  @Roles(UserRole.SOURCING)
  @ApiOperation({ summary: '변경 요청 승인 (소싱 전용, 트랜잭션)' })
  async approve(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ReviewChangeRequestDto,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<Response> {
    const handler = async (): Promise<Response> => {
      const user = (req as Request & { user: RequestUser }).user;
      const result = await this.changeRequestsService.approve(id, dto, user);
      return res.status(HttpStatus.OK).json(result);
    };
    try {
      return await handler();
    } catch (err) {
      throw err;
    }
  }

  @Patch('change-requests/:id/reject')
  @Roles(UserRole.SOURCING)
  @ApiOperation({ summary: '변경 요청 반려 (소싱 전용)' })
  async reject(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ReviewChangeRequestDto,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<Response> {
    const handler = async (): Promise<Response> => {
      const user = (req as Request & { user: RequestUser }).user;
      const cr = await this.changeRequestsService.reject(id, dto, user);
      return res.status(HttpStatus.OK).json(cr);
    };
    try {
      return await handler();
    } catch (err) {
      throw err;
    }
  }
}
