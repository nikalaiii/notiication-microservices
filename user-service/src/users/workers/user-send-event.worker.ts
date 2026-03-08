import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { ClientProxy, RmqRecordBuilder } from '@nestjs/microservices';
import { firstValueFrom, timeout } from 'rxjs';
import { Repository } from 'typeorm';
import { User } from '../entities/user.entity';
import { UserCreatedEvent } from '../events/create-user.event';

@Injectable()
export class UserSendEventWorker {
  private readonly logger = new Logger(UserSendEventWorker.name);
  private readonly batchSize = Number(process.env.OUTBOX_BATCH_SIZE) || 50;
  private readonly messageTtlMs =
    Number(process.env.RABBITMQ_MESSAGE_TTL_MS) || 86_400_000;
  private isRunning = false;

  constructor(
    @InjectRepository(User) private readonly usersRepository: Repository<User>,
    @Inject('RABBITMQ_SERVICE') private readonly rabbitMQClient: ClientProxy,
  ) {}

  private calculateDelay(createdAt: Date): number {
    const elapsedTime = Date.now() - createdAt.getTime();
    const delay = this.messageTtlMs - elapsedTime;
    return delay > 0 ? delay : 0;
  }

  @Cron('*/5 * * * * *')
  async processOutbox() {
    if (this.isRunning) {
      return;
    }

    this.isRunning = true;

    try {
      const nonProcessedUsers = await this.usersRepository.find({
        where: { processed: false },
        order: { createdAt: 'ASC' },
        take: this.batchSize,
      });

      for (const user of nonProcessedUsers) {
        try {
          const event = new UserCreatedEvent(user.name, user.id);
          const record = new RmqRecordBuilder(event)
            .setOptions({
              persistent: true,
              expiration: String(this.calculateDelay(user.createdAt)),
            })
            .build();

          await firstValueFrom(
            this.rabbitMQClient.emit('user_created', record).pipe(timeout(5000)),
          );

          await this.usersRepository.update(
            { id: user.id, processed: false },
            { processed: true },
          );
        } catch (error) {
          this.logger.error(`Publish failed for user ${user.id}`, error as Error);
        }
      }
    } finally {
      this.isRunning = false;
    }
  }
}
