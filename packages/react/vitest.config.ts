import { defineConfig } from "vitest/config";

export default defineConfig({
  esbuild: { jsx: "automatic" },
  test: { environment: "happy-dom", environmentOptions: { happyDOM: { settings: { disableIframePageLoading: true } } } },
  define: { __YB_API__: '""', __YB_APP__: '""' },
});
