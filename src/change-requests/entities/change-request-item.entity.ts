import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { ChangeRequest } from './change-request.entity';

export type ChangeableField =
  | 'productName'
  | 'quantity'
  | 'unitPrice'
  | 'specification'
  | 'dueDate';

@Entity({ name: 'change_request_items' })
export class ChangeRequestItem {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar' })
  changeRequestId: string;

  @ManyToOne(() => ChangeRequest, (cr) => cr.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'changeRequestId' })
  changeRequest: ChangeRequest;

  @Column({ type: 'varchar' })
  field: ChangeableField;

  @Column({ type: 'simple-json' })
  newValue: unknown;

  @CreateDateColumn()
  createdAt: Date;
}
