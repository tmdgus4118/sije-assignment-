import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsString,
  ValidateNested,
} from 'class-validator';

export type ChangeableField =
  | 'productName'
  | 'quantity'
  | 'unitPrice'
  | 'specification'
  | 'dueDate';

export class ChangeItemDto {
  @ApiProperty({
    example: 'quantity',
    enum: ['productName', 'quantity', 'unitPrice', 'specification', 'dueDate'],
  })
  @IsIn(['productName', 'quantity', 'unitPrice', 'specification', 'dueDate'])
  field: ChangeableField;

  @ApiProperty({ example: 1500, description: '변경할 값. 필드 유형에 따라 number / string / object' })
  @IsNotEmpty()
  newValue: unknown;
}

export class CreateChangeRequestDto {
  @ApiProperty({ example: '거래처 요청으로 수량 증가 및 납기 연장 필요' })
  @IsString()
  @IsNotEmpty()
  reason: string;

  @ApiProperty({ type: [ChangeItemDto], minItems: 1 })
  @IsArray()
  @ArrayMinSize(1, { message: '변경 항목은 1개 이상이어야 합니다.' })
  @ValidateNested({ each: true })
  @Type(() => ChangeItemDto)
  items: ChangeItemDto[];
}
