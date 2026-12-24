# Admin panel example

Shows role-based answers: the server signs a user token (JWT HS256, ≤ 1 hour) with the workspace's **secret key**, and the widget sends it with every question. Admins see public, student and admin documents; students see public and student; no token means public only.

1. In Dashboard → Install, add `http://localhost:5600` to **Allowed domains** and copy your keys (rotate once if the page says so).
2. Run:
   ```bash
   YOURBOT_PUBLIC_KEY=pk_live_… YOURBOT_SECRET_KEY=sk_live_… YOURBOT_HOST=http://localhost:3000 node server.mjs
   ```
3. Open http://localhost:5600 and ask about an admin-only document.

Rules: sign tokens only on your server; never put the secret key in the page; never let the browser choose the role. See `docs/WIDGET_INTEGRATION.md` §4.
