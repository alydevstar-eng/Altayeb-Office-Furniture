# Altayeb Office Furniture — Enterprise Management System

نظام إدارة متكامل لمؤسسة الأطيب للأثاث المكتبي.

## Overview

| Layer | Stack |
| --- | --- |
| Frontend | Next.js 16 (App Router), React 19, Tailwind CSS 4, TypeScript |
| Backend | NestJS 12, TypeScript, PostgreSQL (Neon) |
| Infrastructure | Docker Compose (Redis, Jitsi, WhatsApp gateway) |
| Local tooling | Windows (`Start-Control-Center.bat`) & macOS (`Start-Control-Center.command`) launchers |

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
docker compose -f docker-compose.jitsi.yml --env-file docker/jitsi/.env up -d
docker compose -f docker-compose.whatsapp.yml up -d
```

### 6. One-click launchers

- **Windows:** double-click `Start-Control-Center.bat`.
- **macOS:** make the launcher executable once, then double-click it in Finder:

```bash
chmod +x "Start-Control-Center.command"
```

The macOS launcher starts Docker Desktop (when installed), the WhatsApp and
Jitsi stacks, the Control Center, the backend and the frontend, then opens the
dashboard in Chrome. Optional environment variables are documented at the top
of `Start-Control-Center.command` (for example `ALTAYEB_STOP_DOCKER=1` to stop
containers when the launcher exits, or `ALTAYEB_JITSI_RECORDING=1` to enable
Jibri recording).

## License

Proprietary — all rights reserved.
