# Widget Integration Guide

Add YourBot to any website, web app, mobile app or admin panel. Get your **public key** from Dashboard → Install, and add your domains under **Allowed domains**.

## 1. Any website (HTML, WordPress, Webflow, LMS)

Paste before `</body>`:

```html
<script src="https://cdn.yourbot.com/v1/widget.js" data-key="pk_live_xxxxxxxx" async></script>
```

**WordPress:** Appearance → Theme File Editor → `footer.php` before `</body>`, or use a "header and footer scripts" plugin.

### Optional attributes

| Attribute | Example | Effect |
| --- | --- | --- |
| `data-user-token` | JWT | Unlocks student/admin content |
| `data-open` | `true` | Open the chat on page load |
| `data-surface` | `admin` | Tags conversations for analytics |
| `data-hide-launcher` | `true` | No floating button; open with JS API |

Calls made before the script has loaded can be queued: `window.YourBot = { q: [["ask", ["What are the fees?"]]] }`.
If the key is wrong or your domain isn't allowed, no button appears and the console says why (`invalid_key` / `origin_not_allowed`).

### JavaScript API

```js
window.YourBot.open();
window.YourBot.close();
window.YourBot.ask("What are the hostel fees?");
window.YourBot.setUserToken(newJwt);
window.YourBot.on("message", (m) => console.log(m));   // also "open", "close", "ready"
```

The chat runs in an isolated iframe (`/embed`) that only your allowed domains may frame. The user token is sent to it with `postMessage`, never in the URL.

## 2. React / Next.js apps

```bash
npm install @yourbot/react
```

```tsx
import { ChatWidget } from "@yourbot/react";

export default function Layout({ children }) {
  return (
    <>
      {children}
      <ChatWidget publicKey="pk_live_xxxxxxxx" userToken={session?.yourbotToken} />
    </>
  );
}
```

Props: `publicKey` (required), `userToken`, `defaultOpen`, `surface`, `hideLauncher`, `onMessage`, `onReady` (receives the JS API above), `host` (defaults to `https://app.yourbot.com`; set it to your local URL in development). It renders the same launcher and iframe as `widget.js`, so your CSS can't clash with it.

## 3. Mobile apps (WebView)

Load the hosted chat page inside a full-screen screen or bottom sheet:

```
https://app.yourbot.com/embed?key=pk_live_xxxxxxxx&token=<JWT>&surface=mobile
```

### React Native

```tsx
import { WebView } from "react-native-webview";

<WebView
  source={{ uri: `https://app.yourbot.com/embed?key=${KEY}&token=${token}&surface=mobile` }}
  keyboardDisplayRequiresUserAction={false}
  onMessage={(e) => { if (e.nativeEvent.data === "yourbot:close") navigation.goBack(); }}
/>
```

### Flutter

```dart
WebViewWidget(
  controller: WebViewController()
    ..setJavaScriptMode(JavaScriptMode.unrestricted)
    ..addJavaScriptChannel('YourBot', onMessageReceived: (m) {
      if (m.message == 'yourbot:close') Navigator.pop(context);
    })
    ..loadRequest(Uri.parse('https://app.yourbot.com/embed?key=$key&token=$token&surface=mobile')),
)
```

### Android / iOS native

Use `WebView` (Android) or `WKWebView` (iOS) with JavaScript enabled and the same URL. Handle the `yourbot:close` message to dismiss the screen.

> Mobile apps send no browser `Origin`, so the embed page accepts mobile requests only with a **valid signed user token**. Generate the token on your server.

## 4. Admin panel (role-based answers)

Your backend signs a token with your **secret key** and passes it to the page:

```ts
// Node.js (your server)
import jwt from "jsonwebtoken";

const token = jwt.sign(
  { sub: user.id, role: "admin", name: user.name },
  process.env.YOURBOT_SECRET_KEY,   // sk_live_xxx — never expose to the browser
  { algorithm: "HS256", expiresIn: "1h" }
);
```

```html
<script src="https://cdn.yourbot.com/v1/widget.js"
        data-key="pk_live_xxxxxxxx"
        data-user-token="{{ token }}"
        data-surface="admin" async></script>
```

| Role | Sees content tagged |
| --- | --- |
| no token / `public` | public |
| `student` | public, student |
| `admin` | public, student, admin |

- Make a new token for each page load (lifetime ≤ 1 hour). When it expires, call `YourBot.setUserToken(newToken)`; an expired token silently falls back to public answers.
- Never put the secret key in browser code. Only the token goes to the page.
- If your key was created before user tokens were available, rotate it once on the Install page; the dashboard shows a note when this is needed.
- A runnable example with no dependencies is in [`examples/admin-panel`](../examples/admin-panel/README.md).

Users can rate each answer with thumbs up or down. Ratings and unanswered questions show up under Dashboard → Chats and Analytics.

## 5. Content Security Policy

If your site uses CSP, allow:

```
script-src https://cdn.yourbot.com;
frame-src  https://app.yourbot.com;
connect-src https://api.yourbot.com;
img-src    https://cdn.yourbot.com;
```

## 6. Troubleshooting

| Symptom | Fix |
| --- | --- |
| No chat button | Check the key; open DevTools console for `origin_not_allowed`; add your domain |
| Button shows, chat empty | Check CSP `frame-src`; check ad blockers |
| Admin answers missing | Token expired or signed with wrong secret; check `role` claim |
| Old branding | Wait ~1 minute (CDN cache) or hard refresh |
| Covers app bottom nav | Set **Bottom offset** in Dashboard → Branding |
