import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "happy-dom",
    environmentOptions: { happyDOM: { settings: { disableIframePageLoading: true, disableErrorCapturing: false } } },
  },
  define: { __YB_API__: '""', __YB_APP__: '""' },
});
