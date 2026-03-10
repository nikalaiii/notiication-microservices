import { Injectable, Logger } from '@nestjs/common';
import { RmqContext } from '@nestjs/microservices';
import { UserCreatedEvent } from 'src/events/create-user.event';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private readonly maxRetries = parseInt(process.env.MAX_RERTRIES || '5');

  async sendNotification(data: UserCreatedEvent, context: RmqContext) {
    const channel = context.getChannelRef();
    const message = context.getMessage();

    const headers = message.properties.headers || {};
    const deaths = headers['x-death'] || [];

    const retryCount = deaths.length > 0 ? deaths[0].count : 0;

    try {
      if (retryCount >= this.maxRetries) {
        this.logger.error(
          `Max retries exceeded (${retryCount}). Sending to DLQ.`,
        );

        // reject without requeue -> message goes to dead letter queue
        channel.nack(message, false, false);
        return;
      }

      const response = await fetch(process.env.WEB_HOOK_URL as string, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(data),
      });

      if (!response.ok) {
        throw new Error(`Webhook failed with status ${response.status}`);
      }

      this.logger.log(`Notification sent successfully for user ${data.id}`);

      channel.ack(message);
    } catch (error) {
      this.logger.error(`Webhook error. Retry ${retryCount + 1}`, error);

      // move to retry queue
      channel.nack(message, false, false);
    }
  }
}