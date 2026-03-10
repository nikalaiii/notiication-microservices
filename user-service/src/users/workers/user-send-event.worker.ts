import { Inject, Injectable, Logger } from "@nestjs/common";
import { ClientProxy, RmqRecordBuilder } from "@nestjs/microservices";
import { InjectRepository } from "@nestjs/typeorm";
import { Cron } from "@nestjs/schedule";
import { firstValueFrom, timeout } from "rxjs";
import { LessThan, Repository } from "typeorm";
import { User, UserEventStatus } from "../entities/user.entity";
import { UserCreatedEvent } from "../events/create-user.event";

@Injectable()
export class UserSendEventWorker {
  private readonly logger = new Logger(UserSendEventWorker.name);
  private readonly batchSize = Number(process.env.OUTBOX_BATCH_SIZE) || 50;
  private readonly messageTtlMs =
    Number(process.env.RABBITMQ_MESSAGE_TTL_MS) || 86_400_000;
  private readonly sendingLockTimeoutMs =
    Number(process.env.SENDING_LOCK_TIMEOUT_MS) || 300_000;

  private isRunning = false;

  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,

    @Inject('RABBITMQ_SERVICE')
    private readonly rabbitMQClient: ClientProxy,
  ) {}

  private calculateDelay(createdAt: Date): number {
    const elapsed = Date.now() - createdAt.getTime();
    return Math.max(0, this.messageTtlMs - elapsed);
  }

  @Cron('*/5 * * * * *')
  async processOutbox() {
    if (this.isRunning) return;

    this.isRunning = true;

    try {
      const staleBefore = new Date(Date.now() - this.sendingLockTimeoutMs);
      await this.usersRepository.update(
        { status: UserEventStatus.SENDING, createdAt: LessThan(staleBefore) },
        { status: UserEventStatus.PENDING },
      );

      const users = await this.usersRepository.find({
        where: { status: UserEventStatus.PENDING },
        order: { createdAt: 'ASC' },
        take: this.batchSize,
      });

      for (const user of users) {
        const lock = await this.usersRepository.update(
          { id: user.id, status: UserEventStatus.PENDING },
          { status: UserEventStatus.SENDING },
        );

        if (!lock.affected) continue;

        try {
          const event = new UserCreatedEvent(user.name, user.id);

          const record = new RmqRecordBuilder(event)
            .setOptions({
              persistent: true,
              expiration: String(this.calculateDelay(user.createdAt)),
            })
            .build();

          await firstValueFrom(
            this.rabbitMQClient
              .emit('user_created', record)
              .pipe(timeout(5000)),
          );

          await this.usersRepository.update(
            { id: user.id },
            { status: UserEventStatus.PROCESSED },
          );
        } catch (error) {
          this.logger.error(
            `Publish failed for user ${user.id}`,
            error as Error,
          );

          await this.usersRepository.update(
            { id: user.id },
            { status: UserEventStatus.PENDING },
          );
        }
      }
    } finally {
      this.isRunning = false;
    }
  }
}
