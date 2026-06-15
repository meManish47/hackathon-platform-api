# System Design Questionnaire

### Q1: How do you handle computing and serving the leaderboard at scale, given that scores update continuously and the leaderboard is highly read-heavy?

**Answer:** 
The leaderboard is cached in Redis under the key `leaderboard:{event_id}` with a 60-second Time-To-Live (TTL) to prevent stale data while aggressively protecting the database. 

Instead of waiting for the TTL to expire or relying on a scheduled CRON job to recompute, the system is reactive: the cache is invalidated immediately via a `DEL` command upon any successful score write (submit or update). Updates are then pushed via a Redis Pub/Sub channel (`leaderboard:{event_id}`) to the WebSocket manager, which broadcasts the update to all connected clients natively, and also directly to Server-Sent Event (SSE) subscribers. 

To ensure the SQL query underlying the compute remains highly performant, composite indexes are utilized: `projects(event_id, submitted_at)` for fast ordered retrieval of eligible projects, and `scores(project_id)` to quickly join the relevant scores. Tie-breakers are resolved natively in the application tier using the `submitted_at` timestamp.

---

### Q2: Registration opens at exactly 12:00 PM. 10,000 users try to register simultaneously. How do you prevent your database from crashing and ensure you don't exceed the `max_registrations` limit?

**Answer:**
A multi-layered defense is required to protect the database and guarantee capacity constraints.

1. **Traffic Shaping & API Gateway:** A load balancer distributes traffic across multiple Express instances. A strict rate limiter at the gateway layer caps traffic at 100 req/min per IP, and limits registration attempts to 10 per user per minute via Redis `INCR`/`EXPIRE`.
2. **Redis Fast Pre-Check:** Before a request ever touches the database, the API checks a Redis counter `event_reg_count:{event_id}`. If this counter meets or exceeds `max_registrations`, the application immediately short-circuits and returns a `409 Event Full` response, shielding PostgreSQL from heavy read-locks.
3. **Database Concurrency Control:** For requests that pass the Redis check, PostgreSQL acts as the ultimate source of truth. We utilize pessimistic locking inside a Prisma `$transaction`. By executing a `SELECT COUNT(*) ... FOR UPDATE` on the registrations table, we lock the rows, ensuring exactly serializable counts. If the count is safe, the registration is committed.
4. **Duplicate Guard:** A unique composite constraint on `(event_id, user_id)` at the database level absolutely guarantees no user can register twice, even if two requests somehow bypass the application layer simultaneously.
5. **Connection Pooling & Queuing:** The PostgreSQL connection pool is strictly sized (e.g., 20 connections per instance). If traffic spikes exceed the connection pool, an external queue (like BullMQ) should be introduced. In this scenario, users are immediately returned a "Registration received, confirming shortly" response, while background workers process the queue and confirm capacity sequentially.

---

### Q3: How do you handle 500 teams uploading 10MB PDF pitch decks simultaneously without blocking the Node.js event loop or running out of memory?

**Answer:**
We completely bypass the Node.js server for the heavy lifting by utilizing a Presigned S3 URL flow.

Instead of accepting `multipart/form-data` uploads directly in Express (which buffers files to disk or memory, quickly causing OOM crashes under high concurrency), the client requests a secure, time-limited presigned URL from the API. The client then uploads the 10MB PDF directly to an AWS S3 bucket. Once completed, the client hits a second API endpoint to confirm the upload, and only the resulting S3 URL is stored in PostgreSQL.

**Security & Validation:**
- The API restricts the presigned URL to the `application/pdf` MIME type and enforces a strict 10MB `content-length-range` condition in the S3 policy.
- The presigned URL expires in exactly 5 minutes.
- If the upload fails, the team UI catches the failure and prompts the user to retry by requesting a new URL.
- Virus scanning runs asynchronously via an S3 Event Notification triggering an AWS Lambda function, ensuring the scanning process does not block the user's upload response.

---

### Q4: An organizer publishes an urgent announcement. How do you ensure 5,000 active participants receive it instantly, but judges don't get spammed with participant-only info?

**Answer:**
We utilize Redis Pub/Sub combined with an in-memory WebSocket room manager to handle real-time fan-out with role-based filtering.

When the API publishes an announcement, it first writes the record to PostgreSQL, then publishes the payload to a Redis channel: `announcements:{event_id}`. Every Node.js instance subscribes to this channel. Upon receiving the message, the WebSocket manager iterating over its local connections applies an application-layer filter based on the `target` audience (e.g., `participants`, `judges`, or `all`). The payload is only pushed to WebSocket clients whose authenticated role matches the target.

**Handling Edge Cases:**
- **Offline Users:** The announcement is permanently stored in the DB with `is_published: true`. When offline users log in, their initial HTTP fetch retrieves all missed announcements.
- **Read States:** To track who has read what without causing a write-storm on the database during a mass broadcast, read receipts (`AnnouncementRead` table) are either debounced by the frontend or batched in a Redis queue before flushing to PostgreSQL.
- **Priority:** Urgent announcements are published to a dedicated priority channel, ensuring they jump ahead of informational messages in the processing queue.

---

### Q5: How do you write a test to guarantee that a 4-person team cannot accidentally accept a 5th member due to a race condition?

**Answer:**
The core implementation relies on pessimistic locking via a Prisma transaction. When a user attempts to join, we use raw SQL `SELECT COUNT(*) FROM "TeamMember" WHERE team_id = X FOR UPDATE` within the transaction. This exclusively locks the rows associated with the team. If the count is `>= max_team_size`, the transaction is rolled back and a `409 TEAM_FULL` error is thrown.

To guarantee this works under load, we write a concurrency test using Jest. 

**Test Setup:**
1. Seed a team with a `max_team_size` of 4.
2. Add 3 members, leaving exactly 1 spot open.
3. Instantiate two distinct, unauthenticated test users.
4. Authenticate both to retrieve unique JWT tokens.
5. Fire two `POST /teams/join` requests simultaneously using `Promise.all()`.

**Assertion:**
We assert that exactly one of the promises resolves with a `200 OK` (successfully joining the team), while the other strictly resolves with a `409 Conflict` (Team is full). Finally, we query the database to assert that the `TeamMember` count is exactly 4, proving the race condition was successfully mitigated at the database layer.
