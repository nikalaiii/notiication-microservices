import { Controller } from '@nestjs/common';
import { Ctx, EventPattern, Payload, RmqContext } from '@nestjs/microservices';
import { UserCreatedEvent } from 'src/events/create-user.event';
import { NotificationsService } from './notifications.service';

@Controller()
export class NotificationsConsumer {
  constructor(private readonly notificationsService: NotificationsService) {}

  @EventPattern('user_created')
  async handleUserCreated(
    @Payload() data: UserCreatedEvent,
    @Ctx() context: RmqContext,
  ) {
    return this.notificationsService.sendNotification(data, context);
  }
}
