import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class ReviewChangeRequestDto {
  @ApiProperty({ example: '수량 변경 가능. 단가 영향 없음.', required: false })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reviewComment?: string;
}
