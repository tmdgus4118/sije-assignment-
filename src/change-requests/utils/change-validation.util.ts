import { BadRequestException } from '@nestjs/common';
import { ChangeableField } from '../dto/create-change-request.dto';

const isDateString = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

export const validateChangeValue = (field: ChangeableField, value: unknown): void => {
  switch (field) {
    case 'productName': {
      if (typeof value !== 'string' || value.trim().length === 0) {
        throw new BadRequestException('productName 은 비어있지 않은 문자열이어야 합니다.');
      }
      return;
    }
    case 'quantity': {
      if (!Number.isInteger(value) || (value as number) < 1) {
        throw new BadRequestException('quantity 는 1 이상의 정수여야 합니다.');
      }
      return;
    }
    case 'unitPrice': {
      if (!Number.isInteger(value) || (value as number) < 0) {
        throw new BadRequestException('unitPrice 는 0 이상의 정수여야 합니다.');
      }
      return;
    }
    case 'specification': {
      if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        throw new BadRequestException('specification 은 객체여야 합니다.');
      }
      return;
    }
    case 'dueDate': {
      if (!isDateString(value)) {
        throw new BadRequestException('dueDate 는 YYYY-MM-DD 형식의 유효한 날짜여야 합니다.');
      }
      return;
    }
    default: {
      throw new BadRequestException(`알 수 없는 변경 필드입니다: ${String(field)}`);
    }
  }
};

export const isEqualValue = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (a === null || b === null || a === undefined || b === undefined) return false;
  if (typeof a !== typeof b) return false;
  if (typeof a === 'object') {
    return JSON.stringify(a) === JSON.stringify(b);
  }
  return false;
};
