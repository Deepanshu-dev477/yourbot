import { isOriginAllowed } from "@/lib/origins";

/** Messages between the chat iframe/WebView and its host. */
export type HostMessage =
  | { type: "yourbot:ready" }
  | { type: "yourbot:close" }
  | { type: "yourbot:message"; message: unknown };

/** Same rules as the API allowlist (exact origins or https://*.domain subdomains). */
export const isAllowedHost = isOriginAllowed;

type Native = {
  ReactNativeWebView?: { postMessage(m: string): void };
  YourBot?: { postMessage(m: string): void };
};

/**
 * Sends to whichever host is present: React Native WebView, a Flutter JavaScript channel named
 * "YourBot", or the parent page (only to its own, allowed origin — never "*").
 */
export function hostBridge(allowedOrigins: readonly string[]) {
  const parentOrigin = (() => {
    if (typeof window === "undefined" || window.parent === window) return null;
    const ancestors = window.location.ancestorOrigins;
    const origin = ancestors?.length ? ancestors[0]! : document.referrer ? new URL(document.referrer).origin : null;
    return origin && (origin === window.location.origin || isAllowedHost(origin, allowedOrigins)) ? origin : null;
  })();

  function send(msg: HostMessage) {
    const native = window as unknown as Native;
    if (msg.type === "yourbot:close") {
      if (native.ReactNativeWebView) return native.ReactNativeWebView.postMessage("yourbot:close");
      if (native.YourBot) return native.YourBot.postMessage("yourbot:close");
    }
    if (parentOrigin) window.parent.postMessage(msg, parentOrigin);
  }

  return { send, close: () => send({ type: "yourbot:close" }), parentOrigin };
}
