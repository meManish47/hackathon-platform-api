# BeetleX — Hackathon Management Platform

BeetleX is a robust, production-ready backend for managing hackathons. It handles everything from user registration and team formation to real-time project judging, score aggregation, and live leaderboards.

## Quick Start

Bring up the entire stack (PostgreSQL, Redis, and the Node.js API) with a single command:

```bash
docker-compose up --build
```

The API will be available at `http://localhost:3000`. 
Swagger Documentation is automatically exposed at `http://localhost:3000/api-docs`.

---

## Architecture & Folder Structure

The application follows a modular, feature-based architecture built on Express and Prisma. Rather than grouping by technical concern (e.g., all controllers together), files are grouped by domain module, making it easier to scale and maintain.

```text
src/
├── app.ts                  # Express application setup, global middleware, and route mounting
├── server.ts               # HTTP server entry point, connects DB/Redis, initializes WebSockets
├── config/                 # External dependencies configuration (Prisma, Redis, WebSockets, env vars)
├── middleware/             # Reusable Express middlewares (auth, validation, rate limiting, error handling)
├── modules/                # Domain-driven feature modules
│   ├── auth/               # JWT Registration, Login, Refresh
│   ├── events/             # Hackathon event CRUD
│   ├── registrations/      # Participant registration with concurrency control
│   ├── teams/              # Team formation and invites
│   ├── projects/           # Project submission and mock S3 deck uploads
│   ├── judging/            # Judge score submission and aggregation
│   ├── announcements/      # Real-time WebSocket announcements with role-based filtering
│   └── leaderboard/        # Redis-cached leaderboard with live SSE updates
├── utils/                  # Shared utilities (pagination, uniform API responses, mock S3)
└── __tests__/              # Jest integration tests
```

---

## Complete API Endpoints

### Auth
- `POST /api/v1/auth/register` — Register a new user
- `POST /api/v1/auth/login` — Login to receive access token and refresh cookie
- `POST /api/v1/auth/refresh` — Get a new access token using the httpOnly refresh cookie
- `POST /api/v1/auth/logout` — Invalidate the current session
- `GET /api/v1/auth/me` — Get current authenticated user profile
- `PATCH /api/v1/auth/me` — Update user profile

### Events
- `GET /api/v1/events` — List public events (paginated)
- `POST /api/v1/events` — Create a new event (organizer/admin only)
- `GET /api/v1/events/:slug` — Get specific event details
- `PATCH /api/v1/events/:id` — Update event settings
- `DELETE /api/v1/events/:id` — Soft-delete an event
- `GET /api/v1/events/:id/stats` — Live statistics (registrations, teams, submissions)

### Registrations
- `POST /api/v1/events/:id/register` — Register current user for an event
- `GET /api/v1/events/:id/registration` — View own registration status
- `DELETE /api/v1/events/:id/registration` — Cancel registration
- `GET /api/v1/events/:id/registrations` — Export/view all registrations (organizer only)

### Teams
- `GET /api/v1/events/:id/teams` — List teams in an event
- `POST /api/v1/events/:id/teams` — Create a new team
- `POST /api/v1/teams/join` — Join a team via invite code
- `GET /api/v1/teams/:id` — Get team details and members
- `PATCH /api/v1/teams/:id` — Update team settings (leader only)
- `DELETE /api/v1/teams/:id` — Delete team (leader only)
- `DELETE /api/v1/teams/:id/members/:userId` — Remove member / leave team

### Projects & Judging
- `POST /api/v1/teams/:id/project` — Create project draft
- `GET /api/v1/teams/:id/project` — Get own team's project
- `PATCH /api/v1/teams/:id/project` — Update project draft
- `POST /api/v1/teams/:id/project/submit` — Submit project (enforces event deadline)
- `POST /api/v1/teams/:id/project/deck` — Upload PDF pitch deck
- `GET /api/v1/events/:id/projects` — List all submitted projects (organizer/judge)
- `GET /api/v1/judge/projects` — List projects assigned to the current judge
- `GET /api/v1/judge/projects/:id` — Get assigned project details
- `POST /api/v1/judge/projects/:id/score` — Submit 1-10 scores across 4 categories
- `PATCH /api/v1/judge/projects/:id/score` — Update existing score
- `GET /api/v1/events/:id/scores` — View all aggregated scores (organizer only)

### Real-time Features (Announcements & Leaderboard)
- `GET /api/v1/events/:id/announcements` — List published announcements
- `POST /api/v1/events/:id/announcements` — Create draft announcement
- `POST /api/v1/events/:id/announcements/:annId/publish` — Publish and broadcast via WebSockets
- `POST /api/v1/events/:id/announcements/:annId/read` — Mark as read
- `GET /api/v1/events/:id/announcements/unread-count` — Get unread count
- `GET /api/v1/events/:id/leaderboard` — Get ranked leaderboard (Redis cached)
- `GET /api/v1/events/:id/leaderboard/live` — Server-Sent Events (SSE) live stream of leaderboard

---

## Tech Stack & Justification

- **Node.js & Express**: The industry standard for building fast, I/O-heavy APIs. Express was chosen over NestJS to maintain a lightweight footprint without heavy decorators, allowing faster iteration.
- **TypeScript**: Provides compile-time type safety, preventing an entire class of runtime errors and drastically improving developer experience via IDE autocompletion.
- **PostgreSQL**: A highly reliable, ACID-compliant relational database. Perfect for a system with strict relational constraints (users belong to teams, teams belong to events, etc.).
- **Prisma**: A modern, type-safe ORM. Prisma's schema definition provides an excellent single source of truth, and its generated client avoids the manual type definitions required by Knex or raw pg.
- **Redis (ioredis)**: Used for three critical layers:
  1. High-speed caching (Leaderboard).
  2. Rate limiting (`INCR` + `EXPIRE` approach).
  3. Pub/Sub messaging to fan-out events to WebSockets and SSE.
- **Zod**: Runtime schema validation. Ensures incoming request bodies strictly match expected shapes before hitting business logic.
- **WebSockets (ws) & SSE**: `ws` for bi-directional low-latency announcements, and Server-Sent Events for the unidirectional leaderboard live updates.
- **Jest & Supertest**: For robust, isolated integration testing hitting a real test database.

---

## Known Limitations & Tradeoffs

This project was built under time constraints. It is a solid foundation, but there are explicit tradeoffs to be aware of:

1. **In-Memory WebSocket Room State**: Currently, WebSocket connections and rooms are stored in a JavaScript `Map`. While Redis Pub/Sub successfully coordinates messages *across* multiple instances, tracking *who* is online is still localized to the node instance. True presence features would require moving room state to Redis.
2. **Mock S3 Uploads**: The `/deck` upload endpoint accepts a file via Multer, validates it, but only mocks an S3 upload, returning a fake CDN URL. In production, this would need the AWS SDK (`@aws-sdk/client-s3`).
3. **No Database Connection Pooling Layer**: The app relies on Prisma's built-in connection pool. Under massive spikes, a dedicated pooling proxy like PgBouncer should be placed in front of PostgreSQL to prevent connection exhaustion.
4. **Leaderboard Compute Overhead**: The leaderboard currently fetches all scores and computes averages in JavaScript before caching. For a massive hackathon (10,000+ projects), this should be pushed down into the database via a SQL materialized view.

---

## What I Would Do Differently With More Time

1. **Cursor-based Pagination**: Currently, standard offset pagination (`page`, `limit`) is used. For very large datasets, offset pagination slows down significantly. I would replace this with cursor-based pagination for endpoints like `/events` and `/registrations`.
2. **Background Jobs (BullMQ)**: I would introduce a worker queue for asynchronous tasks. For example, processing PDF deck uploads, sending registration confirmation emails, and virus scanning should happen in the background rather than tying up the HTTP request thread.
3. **Finer-Grained Authorization**: Currently, RBAC is handled via a simple `role` enum on the User model. I would migrate to an ACL (Access Control List) system or a policy engine (like CASL) where permissions can be scoped dynamically (e.g., "User X is an organizer for Event Y, but only a participant in Event Z").
4. **CI/CD Pipeline**: Add GitHub Actions to run the Jest suite, enforce ESLint rules, and verify the Docker build on every pull request.
