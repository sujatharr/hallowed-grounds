# Spec 5 prompt: demo-protection (paste into a NEW Kiro spec chat after designer-polish is committed)

Create a spec called demo-protection.

Goal: the app will be public on AWS for the Kiroween judges. Every chat
message is paid for by my Anthropic API key, and anyone with the URL can
edit or delete designs. Protect the key and the demo without building full
user accounts. Viewing stays open; changing things needs an access code.

1. Access code (not accounts)
   - New backend env var DEMO_ACCESS_CODE (in .env only, never logged or
     committed; add it to .env.example with a placeholder).
   - When DEMO_ACCESS_CODE is set, every route that costs money or changes
     data requires the header X-Access-Code with that value: POST /api/chat
     and every POST/PUT/DELETE under /api/designs. GET routes (list, get,
     check, sun map) stay open so anyone can look.
   - Wrong or missing code -> 401 with a plain message; compare in constant
     time; never echo the code back.
   - When DEMO_ACCESS_CODE is not set (local development), nothing changes.
   - Frontend: a small "Enter access code" field in the header. The code is
     kept in sessionStorage (wrapped in try/catch) and sent on those calls.
     On 401 the chat and edit controls show "Enter the access code to
     chat or edit" instead of failing silently. Read-only browsing works
     without a code.

2. Rate limits and a daily cap on chat
   - Per visitor (by IP from the request; trust X-Forwarded-For only when
     TRUST_PROXY=true, because CloudFront sits in front): at most
     CHAT_RATE_PER_HOUR (default 20) chat requests per rolling hour.
   - Across everyone: at most CHAT_DAILY_CAP (default 200) chat requests per
     day (resets at midnight Brisbane time).
   - Over a limit -> 429 with a plain message saying when to try again; the
     frontend shows it in the chat.
   - In-memory counters are fine (one EC2 instance); they reset on restart.
   - Also cap the agent loop per request (existing round limit) and the
     maximum message length (e.g. 2,000 characters -> 400).

3. Demo designs reset
   - New env var DEMO_SEED=true: on startup the backend (or MCP server)
     restores the demo designs from fixtures (My yard from
     src/fixtures/myYard.ts, plus the Home design) if they are missing or
     changed, keeping their ids. Drafts made by visitors are kept but
     deleted when older than DEMO_DRAFT_MAX_AGE_HOURS (default 24).
   - Visitors can't delete or overwrite the seeded originals: delete and
     edit routes on a seeded id return 403 "This is a demo design; make a
     draft to change it" (drafts via the designer still work).

4. Logging and safety
   - Log one INFO line per chat request: time, IP hash (not the raw IP),
     design id, rounds used, input/output tokens if available. Never log
     the access code, the API key or message text.
   - Startup check: refuse to start if NODE_ENV=production and
     DEMO_ACCESS_CODE is missing (fail closed).

5. Tests
   - Routes: 401 without/with wrong code, 200 with the right code, GETs open,
     dev mode unchanged; 429 after the hourly limit and after the daily cap;
     403 on seeded designs; draft cleanup by age; seed restores a changed
     My yard; no secret appears in logs (spy on the logger).
   - Frontend: code field stores and sends the header; 401 and 429 messages
     shown; read-only browsing works without a code.

Constraints: same run rules as the other specs (one task at a time, never
parallel; one npm test/typecheck/build at a time; terminal only for those;
built-in read/search/edit only, no shell file edits; no git; no npm install;
never read .env files; continue at checkpoints if all pass; stop after 3
honest attempts and write to KIRO_NOTES.md; never weaken, skip or delete a
test; goldens never regenerated). No new dependencies without asking.
