import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Min,
  ValidateNested,
} from 'class-validator';

export class SpecificationDto {
  @ApiProperty({ example: 'WHITE', required: false })
  @IsOptional()
  @IsString()
  color?: string;

  @ApiProperty({ example: 'L', required: false })
  @IsOptional()
  @IsString()
  size?: string;

  @ApiProperty({ example: 'COTTON_100', required: false })
  @IsOptional()
  @IsString()
  material?: string;
}

export class CreatePurchaseOrderDto {
  @ApiProperty({ example: '면 티셔츠' })
  @IsString()
  @IsNotEmpty()
  productName: string;

  @ApiProperty({ example: 1000 })
  @IsInt()
  @Min(1)
  quantity: number;

  @ApiProperty({ example: 5000, description: '원 단위 단가' })
  @IsInt()
  @Min(0)
  unitPrice: number;

  @ApiProperty({ type: SpecificationDto })
  @IsObject()
  @ValidateNested()
  @Type(() => SpecificationDto)
  specification: SpecificationDto;

  @ApiProperty({ example: '2025-03-15', description: 'YYYY-MM-DD' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'dueDate 는 YYYY-MM-DD 형식이어야 합니다.' })
  dueDate: string;
}
