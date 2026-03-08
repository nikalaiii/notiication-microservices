import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { firstValueFrom, timeout } from 'rxjs';
import { User } from '../entities/user.entity';
import { Repository } from 'typeorm';
import { ClientProxy } from '@nestjs/microservices';
import { UserCreatedEvent } from '../events/create-user.event';

@Injectable()
export class UserSendEventWorker {
  private readonly logger = new Logger(UserSendEventWorker.name);
  private readonly batchSize = Number(process.env.OUTBOX_BATCH_SIZE) || 100;
  private isRunning = false;

  constructor(
    @InjectRepository(User) private readonly usersRepository: Repository<User>,
    @Inject('RABBITMQ_SERVICE') private readonly rabbitMQClient: ClientProxy,
  ) {}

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
          const newEvent = new UserCreatedEvent(user.name, user.id);

          await firstValueFrom(
            this.rabbitMQClient.emit('user_created', newEvent).pipe(timeout(5000)),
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
