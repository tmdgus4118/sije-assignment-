import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { ChangeRequestStatus } from '../../common/enums/change-request-status.enum';
import { PurchaseOrder } from '../../purchase-orders/entities/purchase-order.entity';
import { ChangeRequestItem } from './change-request-item.entity';

@Entity({ name: 'change_requests' })
export class ChangeRequest {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'varchar' })
  purchaseOrderId: string;

  @ManyToOne(() => PurchaseOrder, (po) => po.changeRequests, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'purchaseOrderId' })
  purchaseOrder: PurchaseOrder;

  @Column({ type: 'varchar' })
  requestedBy: string;

  @Column({ type: 'text' })
  reason: string;

  @Index()
  @Column({ type: 'varchar', default: ChangeRequestStatus.PENDING })
  status: ChangeRequestStatus;

  @Column({ type: 'varchar', nullable: true })
  reviewedBy: string | null;

  @Column({ type: 'text', nullable: true })
  reviewComment: string | null;

  @Column({ type: 'datetime', nullable: true })
  reviewedAt: Date | null;

  @OneToMany(() => ChangeRequestItem, (item) => item.changeRequest, {
    cascade: true,
    eager: true,
  })
  items: ChangeRequestItem[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
