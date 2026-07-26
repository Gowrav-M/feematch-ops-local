# Local Setup Guide

This guide walks you through setting up FeeMatch Ops on a local machine using Docker Compose for PostgreSQL.

## Prerequisites

- [Bun](https://bun.sh) v1.3+ (or Node.js v18+ with npm)
- [Docker](https://docker.com) and Docker Compose
- Git

## Step-by-Step Setup

### 1. Clone the repository

```bash
git clone https://github.com/your-org/feematch-ops.git
cd feematch-ops
```

### 2. Copy environment config

```bash
cp .env.example .env
```

Edit `.env` and set `NEXTAUTH_SECRET` to a random string:
```bash
# Generate a secret
openssl rand -base64 32
# Paste the output into .env as NEXTAUTH_SECRET
```

The default `DATABASE_URL` points to the Docker Compose PostgreSQL service on port 5432.

### 3. Start PostgreSQL via Docker Compose

```bash
docker compose up -d postgres
```

Verify PostgreSQL is running:
```bash
docker compose ps
# Should show feematch_postgres as "healthy"
```

### 4. Install dependencies

```bash
bun install
```

> If using npm instead of Bun: `npm install`

### 5. Generate Prisma client

```bash
bunx prisma generate
```

### 6. Apply database migrations

```bash
bunx prisma migrate deploy
```

This applies all migration files from `prisma/migrations/`.

### 7. Seed demo data

```bash
bun run db:seed
```

The seed is **idempotent** — you can run it multiple times without errors. It clears existing data and re-creates fictional demo data.

### 8. Start the development server

```bash
bun run dev
```

Open http://localhost:3000 in your browser.

### 9. Log in

Use the demo credentials:
- **Email**: `owner@demo.feematch.in`
- **Password**: `password123`

## Running Tests

```bash
# All tests (requires test PostgreSQL on port 5433)
docker compose up -d postgres_test
bun run test

# Ledger formula tests
bun run test:ledger

# Type check
bun run typecheck

# Lint
bun run lint

# Production build
bun run build
```

## Test Database Setup

The test suite uses a separate PostgreSQL database on port 5433:

```bash
docker compose up -d postgres_test
```

Apply migrations to the test database:
```bash
DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:5433/feematch_test?schema=public" bunx prisma migrate deploy
```

## Troubleshooting

### PostgreSQL connection refused

Ensure Docker is running and the PostgreSQL container is healthy:
```bash
docker compose ps
docker compose logs postgres
```

### Prisma client not generated

Run `bunx prisma generate` after installing dependencies.

### Migration errors

If migrations fail, reset the database:
```bash
bunx prisma migrate reset --force
bun run db:seed
```

### Port already in use

Change the port in `docker-compose.yml` or stop the conflicting service.
