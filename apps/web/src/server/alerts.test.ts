import { afterEach, describe, expect, it, vi } from "vitest";
import { estimateUsd, sendAlert } from "./alerts";

vi.mock("server-only", () => ({}));

describe("alerts", () => {
  afterEach(() => {
    delete process.env.ALERT_WEBHOOK_URL;
    vi.restoreAllMocks();
  });

  it("estimates spend from tokens at Haiku 5.5 prices", () => {
    expect(estimateUsd({ tokensIn: 1_000_000, tokensOut: 1_000_000 })).toBeCloseTo(0.6);
    expect(estimateUsd({ tokensIn: 0, tokensOut: 0 })).toBe(0);
  });

  it("posts {text} to the webhook when one is set", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    process.env.ALERT_WEBHOOK_URL = "https://hooks.example.test/abc";
    const fetcher = vi.fn(async () => new Response(null, { status: 200 }));
    await sendAlert("hello", fetcher as unknown as typeof fetch);
    expect(fetcher).toHaveBeenCalledOnce();
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://hooks.example.test/abc");
    expect(JSON.parse(String(init.body))).toEqual({ text: "hello" });
  });

  it("only logs without a webhook, and never throws when the webhook fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const fetcher = vi.fn(async () => {
      throw new Error("down");
    });
    await sendAlert("no hook", fetcher as unknown as typeof fetch);
    expect(fetcher).not.toHaveBeenCalled();
    process.env.ALERT_WEBHOOK_URL = "https://hooks.example.test/abc";
    await expect(sendAlert("hook down", fetcher as unknown as typeof fetch)).resolves.toBeUndefined();
    expect(error).toHaveBeenCalled();
  });
});
