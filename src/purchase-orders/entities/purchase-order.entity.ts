import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { PurchaseOrderStatus } from '../../common/enums/purchase-order-status.enum';
import { ChangeRequest } from '../../change-requests/entities/change-request.entity';
import { PurchaseOrderVersion } from '../../history/entities/purchase-order-version.entity';

export interface ProductSpecification {
  color?: string;
  size?: string;
  material?: string;
}

@Entity({ name: 'purchase_orders' })
export class PurchaseOrder {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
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
  buyerId: string;

  @Index()
  @Column({ type: 'varchar', default: PurchaseOrderStatus.DRAFT })
  status: PurchaseOrderStatus;

  @Column({ type: 'integer', default: 1 })
  currentVersion: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @OneToMany(() => ChangeRequest, (cr) => cr.purchaseOrder)
  changeRequests: ChangeRequest[];

  @OneToMany(() => PurchaseOrderVersion, (v) => v.purchaseOrder)
  versions: PurchaseOrderVersion[];
}
