// Minimal admin-panel integration: your server signs a short-lived user token with your
// secret key and hands it to the widget. No dependencies (Node 20+).
//
//   YOURBOT_PUBLIC_KEY=pk_live_… YOURBOT_SECRET_KEY=sk_live_… YOURBOT_HOST=http://localhost:3000 node server.mjs
//   open http://localhost:5600  (add http://localhost:5600 to Allowed domains first)
import { createHmac } from "node:crypto";
import { createServer } from "node:http";

const { YOURBOT_PUBLIC_KEY: pk, YOURBOT_SECRET_KEY: sk, YOURBOT_HOST: host = "https://app.yourbot.com" } = process.env;
if (!pk || !sk) throw new Error("Set YOURBOT_PUBLIC_KEY and YOURBOT_SECRET_KEY");

const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url");

/** JWT HS256, ≤ 1 hour. In a real app use your auth library's JWT helper (e.g. jsonwebtoken). */
function signUserToken({ id, role, name }) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: "HS256", typ: "JWT" });
  const body = b64({ sub: String(id), role, name, iat: now, exp: now + 3600 });
  const sig = createHmac("sha256", sk).update(`${head}.${body}`).digest("base64url");
  return `${head}.${body}.${sig}`;
}

// Pretend the signed-in user is an admin. Never let the browser choose the role.
const currentUser = { id: "admin-7", role: "admin", name: "Office Admin" };

const escapeAttr = (s) => s.replace(/[&"<>]/g, (c) => ({ "&": "&amp;", '"': "&quot;", "<": "&lt;", ">": "&gt;" })[c]);

createServer((req, res) => {
  const token = signUserToken(currentUser);
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
  res.end(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Admin panel</title></head>
<body style="font-family:system-ui;margin:0;padding:24px">
  <h1>College admin panel</h1>
  <p>Signed in as ${currentUser.name} (${currentUser.role}). The assistant can answer from admin-only documents.</p>
  <script src="${escapeAttr(host)}/v1/widget.js" data-key="${escapeAttr(pk)}" data-user-token="${escapeAttr(token)}" data-surface="admin" async></script>
  <script>
    // Tokens last ≤ 1 hour: refresh before expiry, e.g. from your own /api/yourbot-token endpoint.
    // setInterval(async () => window.YourBot?.setUserToken(await (await fetch("/api/yourbot-token")).text()), 50 * 60 * 1000);
  </script>
</body></html>`);
}).listen(5600, () => console.log("Admin panel example on http://localhost:5600"));
