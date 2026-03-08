import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UsersService } from './users.service';
import { UsersController } from './users.controller';
import { User } from './entities/user.entity';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { UserSendEventWorker } from './workers/user-send-event.worker';

@Module({
  imports: [
    TypeOrmModule.forFeature([User]),
    ClientsModule.register([
      {
        name: 'RABBITMQ_SERVICE',
        transport: Transport.RMQ,
        options: {
          urls: [process.env.RABBITMQ_URL || 'amqp://rabbitmq:5672'],
          queue: process.env.RABBITMQ_DELAYED_QUEUE || 'users_delayed_queue',
          queueOptions: {
            durable: true,
            deadLetterExchange: '',
            deadLetterRoutingKey:
              process.env.RABBITMQ_USERS_QUEUE || 'users_queue',
            messageTtl: Number(process.env.RABBITMQ_MESSAGE_TTL_MS) || 86400000,
          },
          persistent: true,
        },
      },
    ]),
  ],
  controllers: [UsersController],
  providers: [UsersService, UserSendEventWorker],
})
export class UsersModule {}
