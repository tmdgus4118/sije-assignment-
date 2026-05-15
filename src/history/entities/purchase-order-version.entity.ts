import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { PurchaseOrder, ProductSpecification } from '../../purchase-orders/entities/purchase-order.entity';
import { PurchaseOrderStatus } from '../../common/enums/purchase-order-status.enum';

export interface FieldDelta {
  field: string;
  before: unknown;
  after: unknown;
}

@Entity({ name: 'purchase_order_versions' })
@Unique('UQ_po_version', ['purchaseOrderId', 'version'])
export class PurchaseOrderVersion {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'varchar' })
  purchaseOrderId: string;

  @ManyToOne(() => PurchaseOrder, (po) => po.versions, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'purchaseOrderId' })
  purchaseOrder: PurchaseOrder;

  @Index()
  @Column({ type: 'integer' })
  version: number;

  @Column({ type: 'varchar' })
  productName: string;

  @Column({ type: 'integer' })
  quantity: number;

  @Column({ type: 'integer' })
  unitPrice: number;

  @Column({ type: 'simple-json' })
  specification: ProductSpecification;

  @Column({ type: 'varchar' })
  dueDate: string;

  @Column({ type: 'varchar' })
  status: PurchaseOrderStatus;

  @Column({ type: 'simple-json', nullable: true })
  changedFields: FieldDelta[] | null;

  @Column({ type: 'varchar', nullable: true })
  changeRequestId: string | null;

  @Column({ type: 'varchar' })
  changedBy: string;

  @Column({ type: 'text', nullable: true })
  changeReason: string | null;

  @Index()
  @CreateDateColumn()
  effectiveAt: Date;
}
