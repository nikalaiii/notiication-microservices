# notification-service

## Purpose
`notification-service` consumes delayed user events from RabbitMQ and sends webhook notifications.

## Responsibilities
- Create/ensure RabbitMQ queues on startup
- Consume `user_created` events from `users_queue`
- Send HTTP request to `WEB_HOOK_URL`
- Acknowledge success
- On failure: `nack(false,false)` to route message to retry queue

## Main Components
- `src/main.ts` - queue setup + RMQ microservice bootstrap
- `src/notifications/notifications.consumer.ts` - event handler and webhook sender
- `src/notifications/notifications.module.ts` - module wiring

## Retry Behavior
- Main queue: `users_queue`
- Retry queue: `users_retry_queue`
- Retry TTL: `NOTIFICATION_RETRY_TTL_MS` (default 60s)
- Failed messages are retried automatically via DLQ cycle

## Run
```bash
npm install
npm run start:dev
```

## Key ENV
- `RABBITMQ_URL`
- `RABBITMQ_USERS_QUEUE`
- `RABBITMQ_RETRY_QUEUE`
- `NOTIFICATION_RETRY_TTL_MS`
- `WEB_HOOK_URL`
