import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatWidget } from "./index";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const config = { primaryColor: "#0F766E", launcher: {}, header: { title: "Campus Help" } };
const fetchOk = () => vi.fn(async (_url: string) => new Response(JSON.stringify(config), { status: 200 }));
const host = () => document.querySelector("[data-yourbot]");

describe("ChatWidget", () => {
  it("mounts the launcher from the key's config and removes it on unmount", async () => {
    const f = fetchOk();
    vi.stubGlobal("fetch", f);
    const onReady = vi.fn();
    const { unmount } = render(<ChatWidget publicKey="pk_live_abc12345" host="https://bot.test" onReady={onReady} />);
    await vi.waitFor(() => expect(onReady).toHaveBeenCalled());
    expect(String(f.mock.calls[0]![0])).toBe("https://bot.test/api/v1/widget-config?key=pk_live_abc12345");
    expect(host()!.shadowRoot!.querySelector(".btn")!.getAttribute("aria-label")).toBe("Open chat with Campus Help");
    unmount();
    expect(host()).toBeNull();
  });

  it("passes a new user token without re-mounting", async () => {
    vi.stubGlobal("fetch", fetchOk());
    let api: { setUserToken: (t: string | null) => void } | undefined;
    const { rerender } = render(<ChatWidget publicKey="pk_live_abc12345" host="https://bot.test" onReady={(a) => (api = a)} />);
    await vi.waitFor(() => expect(api).toBeDefined());
    const spy = vi.spyOn(api!, "setUserToken");
    rerender(<ChatWidget publicKey="pk_live_abc12345" host="https://bot.test" userToken="jwt-2" />);
    expect(spy).toHaveBeenCalledWith("jwt-2");
    expect(document.querySelectorAll("[data-yourbot]")).toHaveLength(1);
  });
});
