import { mount, readOptions, type YourBotApi } from "./widget";

declare global {
  interface Window {
    YourBot?: YourBotApi & { q?: [keyof YourBotApi, unknown[]][] };
  }
}

/**
 * Entry for widget.js: <script src=".../v1/widget.js" data-key="pk_live_…" async></script>
 * Calls made before the script loads can be queued: window.YourBot = { q: [["ask", ["Hi"]]] }.
 */
(function boot() {
  const script =
    (document.currentScript as HTMLScriptElement | null) ??
    document.querySelector<HTMLScriptElement>('script[data-key][src*="widget.js"]');
  if (!script || (window.YourBot && !window.YourBot.q)) return; // missing tag or already loaded
  const opts = readOptions(script);
  if (!opts) return;
  const pending = window.YourBot?.q ?? [];
  const start = () =>
    mount(opts)
      .then((api) => {
        window.YourBot = api;
        for (const [name, args] of pending) (api[name] as (...a: unknown[]) => void)?.(...args);
      })
      .catch(() => {
        /* already reported in the console */
      });
  if (document.body) void start();
  else document.addEventListener("DOMContentLoaded", () => void start(), { once: true });
})();
