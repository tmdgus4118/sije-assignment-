export enum PurchaseOrderStatus {
  DRAFT = 'DRAFT',
  PENDING = 'PENDING',
  CONFIRMED = 'CONFIRMED',
  IN_PRODUCTION = 'IN_PRODUCTION',
  COMPLETED = 'COMPLETED',
}

export const PURCHASE_ORDER_STATUS_ORDER: Record<PurchaseOrderStatus, number> = {
  [PurchaseOrderStatus.DRAFT]: 0,
  [PurchaseOrderStatus.PENDING]: 1,
  [PurchaseOrderStatus.CONFIRMED]: 2,
  [PurchaseOrderStatus.IN_PRODUCTION]: 3,
  [PurchaseOrderStatus.COMPLETED]: 4,
};

export const isConfirmedOrLater = (status: PurchaseOrderStatus): boolean =>
  PURCHASE_ORDER_STATUS_ORDER[status] >= PURCHASE_ORDER_STATUS_ORDER[PurchaseOrderStatus.CONFIRMED];
