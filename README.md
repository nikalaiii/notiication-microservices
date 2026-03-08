# test-microservices

![NestJS](https://img.shields.io/badge/NestJS-11-red)
![RabbitMQ](https://img.shields.io/badge/RabbitMQ-3-orange)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-blue)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED)

## Overview
`test-microservices` is a 2-service system for delayed user notifications.

- `user-service` accepts HTTP requests and stores users in PostgreSQL.
- A background worker in `user-service` publishes events to `users_delayed_queue`.
- RabbitMQ moves messages from `users_delayed_queue` to `users_queue` after TTL.
- `notification-service` consumes events from `users_queue` and sends webhook notifications.

## Architecture

```mermaid
flowchart LR
  A["Client"] -->|"POST /users"| B["user-service"]
  B -->|"INSERT user (processed=false)"| C[("PostgreSQL")]
  B -->|"poll unprocessed users"| D["user worker"]
  D -->|"publish user_created + message TTL"| E[("users_delayed_queue")]
  E -->|"DLX after TTL"| F[("users_queue")]
  F --> G["notification-service"]
  G -->|"POST webhook"| H["External webhook"]
  G -->|"on error: nack"| I[("users_retry_queue")]
  I -->|"TTL + DLX"| F
```

## Project Structure

```text
test-microservices/
|-- docker-compose.yml
|-- user-service/
|   |-- src/
|   `-- Dockerfile
`-- notification-service/
    |-- src/
    `-- Dockerfile
```

## Installation

### Requirements
- Docker + Docker Compose

### Quick Start
```bash
git clone <your-repo-url>
cd test-microservices
docker compose up --build
```

Services after startup:
- `user-service`: `http://localhost:3000`
- RabbitMQ UI: `http://localhost:15672`
  - login: `admin`
  - password: `admin123`

## Usage

### 1. Create user
```bash
curl -X POST http://localhost:3000/users \
  -H "Content-Type: application/json" \
  -d '{"name":"Mykola"}'
```

### 2. Expected flow
1. User is saved in DB with `processed=false`.
2. Worker publishes `user_created` event into `users_delayed_queue`.
3. After TTL (`RABBITMQ_MESSAGE_TTL_MS`, default 24h), message is routed to `users_queue`.
4. `notification-service` handles event and calls `WEB_HOOK_URL`.
5. On webhook error, message goes to retry queue and returns later.

## Environment Variables

### user-service
- `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`
- `RABBITMQ_URL`
- `RABBITMQ_DELAYED_QUEUE` (default: `users_delayed_queue`)
- `RABBITMQ_USERS_QUEUE` (default: `users_queue`)
- `RABBITMQ_MESSAGE_TTL_MS` (default: `86400000`)
- `OUTBOX_BATCH_SIZE` (default: `100`)

### notification-service
- `RABBITMQ_URL`
- `RABBITMQ_USERS_QUEUE` (default: `users_queue`)
- `RABBITMQ_RETRY_QUEUE` (default: `users_retry_queue`)
- `NOTIFICATION_RETRY_TTL_MS` (default: `60000`)
- `WEB_HOOK_URL`

## Reliability Notes
- The system follows an **at-least-once** delivery approach.
- Messages are not marked `processed=true` until publish succeeds.
- Webhook failures are retried through RabbitMQ retry queue.
- Duplicate delivery is possible in crash/recovery edge cases.

## Local Development (without Docker)
Run services in separate terminals:

```bash
cd user-service
npm install
npm run start:dev
```

```bash
cd notification-service
npm install
npm run start:dev
```

> You still need running PostgreSQL and RabbitMQ instances.

## License
UNLICENSED
