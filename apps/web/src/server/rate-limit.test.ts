import { describe, expect, it, vi } from "vitest";
import { AppError } from "./errors";
import { clientIp, enforceLimits, MemoryRateStore, type RateStore } from "./rate-limit";

describe("enforceLimits", () => {
  it("allows up to the limit, then 429 with Retry-After", async () => {
    const store = new MemoryRateStore();
    const limits = [{ key: "ip:1", max: 3, windowMs: 60_000 }];
    for (let i = 0; i < 3; i++) await enforceLimits(store, limits);
    const err = await enforceLimits(store, limits).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).code).toBe("rate_limited");
    expect(Number((err as AppError).headers["Retry-After"])).toBeGreaterThan(0);
  });

  it("counts each key separately", async () => {
    const store = new MemoryRateStore();
    await enforceLimits(store, [{ key: "a", max: 1, windowMs: 60_000 }]);
    await expect(enforceLimits(store, [{ key: "b", max: 1, windowMs: 60_000 }])).resolves.toBeUndefined();
  });

  it("fails open when the store is down", async () => {
    const broken: RateStore = { hit: () => Promise.reject(new Error("ECONNREFUSED")) };
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(enforceLimits(broken, [{ key: "a", max: 0, windowMs: 1000 }])).resolves.toBeUndefined();
    spy.mockRestore();
  });

  it("takes the first forwarded IP", () => {
    const req = new Request("http://x", { headers: { "x-forwarded-for": "1.2.3.4, 10.0.0.1" } });
    expect(clientIp(req)).toBe("1.2.3.4");
  });
});
