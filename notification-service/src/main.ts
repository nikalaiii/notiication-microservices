import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { Transport } from '@nestjs/microservices';
import * as amqp from 'amqplib';

const MAIN_QUEUE = process.env.RABBITMQ_USERS_QUEUE || 'users_queue';
const RETRY_QUEUE = process.env.RABBITMQ_RETRY_QUEUE || 'users_retry_queue';

async function setupQueues(rabbitUrl: string): Promise<void> {
  const connection = await amqp.connect(rabbitUrl);
  const channel = await connection.createChannel();

  await channel.assertQueue(MAIN_QUEUE, {
    durable: true,
    deadLetterExchange: '',
    deadLetterRoutingKey: RETRY_QUEUE,
  });

  await channel.assertQueue(RETRY_QUEUE, {
    durable: true,
    messageTtl: Number(process.env.NOTIFICATION_RETRY_TTL_MS) || 60_000,
    deadLetterExchange: '',
    deadLetterRoutingKey: MAIN_QUEUE,
  });

  await channel.close();
  await connection.close();
}

async function bootstrap() {
  const rabbitUrl = process.env.RABBITMQ_URL || 'amqp://rabbitmq:5672';

  await setupQueues(rabbitUrl);

  const app = await NestFactory.createMicroservice(AppModule, {
    transport: Transport.RMQ,
    options: {
      urls: [rabbitUrl],
      queue: MAIN_QUEUE,
      noAck: false,
      queueOptions: {
        durable: true,
        deadLetterExchange: '',
        deadLetterRoutingKey: RETRY_QUEUE,
      },
    },
  });

  await app.listen();
}
bootstrap();
