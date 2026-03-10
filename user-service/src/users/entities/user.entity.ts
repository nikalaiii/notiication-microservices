import {
  Column,
  Entity,
  PrimaryGeneratedColumn,
  CreateDateColumn,
} from 'typeorm';

export enum UserEventStatus {
  PENDING = 'pending',
  SENDING = 'sending',
  PROCESSED = 'processed',
}

@Entity()
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({
    length: 20,
  })
  name: string;

  @Column({
    type: 'enum',
    enum: UserEventStatus,
    default: UserEventStatus.PENDING,
  })
  status: UserEventStatus;

  @CreateDateColumn()
  createdAt: Date;
}