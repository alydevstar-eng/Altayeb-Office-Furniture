# Altayeb Office Furniture — Enterprise Management System

نظام إدارة متكامل لمؤسسة الأطيب للأثاث المكتبي.

## Overview

| Layer | Stack |
| --- | --- |
| Frontend | Next.js 16 (App Router), React 19, Tailwind CSS 4, TypeScript |
| Backend | NestJS 12, TypeScript, PostgreSQL (Neon) |
| Infrastructure | Docker Compose (Redis, Jitsi, WhatsApp gateway) |
| Local tooling | Windows control panel scripts (`Start-Control-Center.bat`) |

## Project structure

```
backend/    NestJS REST API (auth, inventory, orders, invoicing, media)
frontend/   Next.js web application
docker/     Docker compose stacks & service configs (Jitsi, Redis)
Identity/   Brand assets / logos
System/     Local launcher & control-panel scripts
```

## Getting started

### 1. Requirements

- Node.js 22+
- npm
- PostgreSQL database (Neon or local)
- Docker Desktop (optional, for the compose stacks)

### 2. Backend

```bash
cd backend
npm install
# create .env from the values described below
npm run start:dev
```

### 3. Frontend

```bash
cd frontend
npm install
# create .env.local pointing to the backend API
npm run dev
```

### 4. Environment variables

Environment files are **not** committed. Create them locally:

`backend/.env`

```
DATABASE_URL=postgresql://...
JWT_SECRET=...
CLOUDINARY_URL=...
```

`frontend/.env.local`

```
NEXT_PUBLIC_API_URL=http://localhost:3001
```

### 5. Docker services (optional)

```bash
docker compose -f docker-compose.jitsi.yml up -d
docker compose -f docker-compose.whatsapp.yml up -d
```

## License

Proprietary — all rights reserved.
