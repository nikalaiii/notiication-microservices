import { Controller } from '@nestjs/common';
import { Ctx, EventPattern, Payload, RmqContext } from '@nestjs/microservices';
import { UserCreatedEvent } from 'src/events/create-user.event';

const MAIN_QUEUE = 'users_queue';
const MAX_RETRIES = Number(process.env.NOTIFICATION_MAX_RETRIES) || 5;

@Controller()
export class NotificationsConsumer {
  private getRejectedCount(context: RmqContext): number {
    const message = context.getMessage();
    const headers = message.properties.headers || {};
    const deaths = Array.isArray(headers['x-death']) ? headers['x-death'] : [];

    const mainQueueDeath = deaths.find(
      (death: { queue?: string; reason?: string; count?: number }) =>
        death.queue === MAIN_QUEUE && death.reason === 'rejected',
    );

    return Number(mainQueueDeath?.count) || 0;
  }

  @EventPattern('user_created')
  async handleUserCreated(
    @Payload() data: UserCreatedEvent,
    @Ctx() context: RmqContext,
  ) {
    const channel = context.getChannelRef();
    const message = context.getMessage();
    const retryCount = this.getRejectedCount(context);

    try {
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

      console.log('Notification sent successfully:', data);
      channel.ack(message);
    } catch (error) {
      console.error('Error sending notification:', error);

      if (retryCount >= MAX_RETRIES) {
        console.error('Retry limit exceeded, dropping message:', data);
        channel.ack(message);
        return;
      }

      // Reject without requeue -> goes to DLQ (users_retry_queue), then returns after TTL.
      channel.nack(message, false, false);
    }
  }
}
