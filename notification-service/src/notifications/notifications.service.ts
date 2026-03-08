import { Injectable } from '@nestjs/common';
import { RmqContext } from '@nestjs/microservices';
import { UserCreatedEvent } from 'src/events/create-user.event';

@Injectable()
export class NotificationsService {
  async sendNotification(data: UserCreatedEvent, context: RmqContext) {
    const channel = context.getChannelRef();
    const message = context.getMessage();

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
      // Reject without requeue -> moves to retry queue with TTL and returns to main queue.
      channel.nack(message, false, false);
    }
  }
}
