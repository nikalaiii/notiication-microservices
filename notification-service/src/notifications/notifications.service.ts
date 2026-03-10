import { Injectable, Logger } from '@nestjs/common';
import { RmqContext } from '@nestjs/microservices';
import { UserCreatedEvent } from 'src/events/create-user.event';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private readonly maxRetries = Number.parseInt(
    process.env.MAX_RETRIES || '5',
    10,
  );
  private readonly retryQueue =
    process.env.RABBITMQ_RETRY_QUEUE || 'users_retry_queue';
  private readonly parkingQueue =
    process.env.RABBITMQ_PARKING_QUEUE || 'users_parking_queue';
  private readonly webhookTimeoutMs = Number.parseInt(
    process.env.WEB_HOOK_TIMEOUT_MS || '5000',
    10,
  );

  async sendNotification(data: UserCreatedEvent, context: RmqContext) {
    const channel = context.getChannelRef();
    const message = context.getMessage();

    const headers = message.properties.headers || {};
    const deaths = Array.isArray(headers['x-death']) ? headers['x-death'] : [];
    const retryCount = deaths
      .filter((death) => death?.queue === this.retryQueue)
      .reduce((sum, death) => sum + (death?.count || 0), 0);

    try {
      if (!process.env.WEB_HOOK_URL) {
        this.logger.error('WEB_HOOK_URL is not set. Parking message.');
        await this.parkMessage(channel, message, 'missing_webhook_url');
        return;
      }

      if (retryCount >= this.maxRetries) {
        this.logger.error(
          `Max retries exceeded (${retryCount}). Sending to DLQ.`,
        );
        await this.parkMessage(channel, message, 'max_retries_exceeded');
        return;
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(
        () => controller.abort(),
        this.webhookTimeoutMs,
      );

      try {
        const response = await fetch(process.env.WEB_HOOK_URL as string, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(data),
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error(`Webhook failed with status ${response.status}`);
        }
      } finally {
        clearTimeout(timeoutId);
      }

      this.logger.log(`Notification sent successfully for user ${data.id}`);

      channel.ack(message);
    } catch (error) {
      this.logger.error(`Webhook error. Retry ${retryCount + 1}`, error);

      // move to retry queue
      channel.nack(message, false, false);
    }
  }

  private async parkMessage(
    channel: ReturnType<RmqContext['getChannelRef']>,
    message: ReturnType<RmqContext['getMessage']>,
    reason: string,
  ) {
    await channel.assertQueue(this.parkingQueue, { durable: true });
    channel.sendToQueue(this.parkingQueue, message.content, {
      persistent: true,
      headers: {
        ...(message.properties.headers || {}),
        'x-final-reason': reason,
      },
    });
    channel.ack(message);
  }
}
