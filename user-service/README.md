# user-service

## Purpose
`user-service` handles HTTP API for users and stores data in PostgreSQL.
It also runs a background worker that publishes delayed notification events to RabbitMQ.

## Responsibilities
- Accept `POST /users`
- Validate request payload (`name`)
- Save user with `processed=false`
- Poll unprocessed users
- Publish `user_created` to `users_delayed_queue` with message TTL
- Mark user as `processed=true` after successful publish

## Main Components
- `src/users/users.controller.ts` - HTTP endpoints
- `src/users/users.service.ts` - user persistence
- `src/users/workers/user-send-event.worker.ts` - outbox-like worker
- `src/users/users.module.ts` - RabbitMQ client + module wiring

## Queue Behavior
- Producer queue: `users_delayed_queue`
- DLQ routing key: `users_queue`
- TTL source: message expiration (`RABBITMQ_MESSAGE_TTL_MS`)

## Run
```bash
npm install
npm run start:dev
```

## Key ENV
- `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`
- `RABBITMQ_URL`
- `RABBITMQ_DELAYED_QUEUE`
- `RABBITMQ_USERS_QUEUE`
- `RABBITMQ_MESSAGE_TTL_MS`
- `OUTBOX_BATCH_SIZE`
