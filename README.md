# fieldpartner-back

Backend API for FieldPartner — built with NestJS, Prisma ORM and PostgreSQL. Authentication via AWS Cognito.

## Stack

- **NestJS** (Node.js framework)
- **Prisma ORM** + **PostgreSQL**
- **AWS Cognito** (authentication)
- **Docker** (local database)

## Getting started

Full guide (local setup, first user, branches and PRs, migrations, CI): **[CONTRIBUTING.md](CONTRIBUTING.md)**.
AI agents start at [AGENTS.md](AGENTS.md).

### Prerequisites

- Node.js 22 (the CI version)
- Docker (the `docker-compose.yml` of this repo: Postgres + PostGIS)

### Setup

```bash
# Install dependencies
npm install

# Copy env file and fill in your values
cp .env.example .env

# Start the database (Postgres + PostGIS, database fieldpartner_db)
docker compose up -d

# Apply migrations
npx prisma migrate deploy

# Generate Prisma client
npm run prisma:generate

# Seed base data
docker exec -i fieldpartner_postgres psql -U postgres -d fieldpartner_db -v ON_ERROR_STOP=1 < prisma/seed.sql

# Optional: test data ("fruta") for one account (set the account id at the top first)
docker exec -i fieldpartner_postgres psql -U postgres -d fieldpartner_db -v ON_ERROR_STOP=1 < prisma/test-data.sql

# Start dev server (port 4001)
npm run start:dev
```

## Environment variables

See `.env.example` for the full list. Required:

```
DATABASE_URL
AWS_REGION
AWS_COGNITO_USER_POOL_ID
AWS_COGNITO_CLIENT_ID
AWS_ACCESSKEYID
AWS_SECRETACCESSKEY
```

## API

Base URL: `http://localhost:4001`

| Module | Prefix |
|--------|--------|
| Auth | `/auth` |
| Accounts | `/accounts` |
| Zones | `/zones` |
| Deposits | `/deposits` |
| Fields (PostGIS) | `/fields` |
| Lot layouts | `/lot-layouts` |
| Lots (PostGIS) | `/lots` |
| Campaigns | `/campaigns` |
| Inputs | `/inputs` |

A Bruno collection is available at `./bruno/`.
