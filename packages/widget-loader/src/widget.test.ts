import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULTS, toLauncherConfig } from "./config";
import { mount, type Options } from "./widget";

const opts: Options = {
  key: "pk_live_abc12345",
  apiBase: "https://api.test",
  appBase: "https://app.test",
  surface: "web",
  userToken: "jwt-123",
  openOnLoad: false,
  hideLauncher: false,
};

const config = {
  primaryColor: "#FACC15",
  launcher: { presetIcon: "help", position: "left", bottomOffset: 90, label: "Ask us", iconType: "preset" },
  header: { title: "Campus Help" },
};

function mockFetch(status = 200, body: unknown = config) {
  return vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));
}

const shadow = () => document.querySelector("[data-yourbot]")!.shadowRoot!;
const button = () => shadow().querySelector<HTMLButtonElement>(".btn")!;
const frame = () => shadow().querySelector<HTMLIFrameElement>("iframe");

/** happy-dom doesn't load iframes: give the frame a stand-in window we can spy on. */
function fakeFrameWindow() {
  const win = { postMessage: vi.fn() } as unknown as Window;
  Object.defineProperty(frame()!, "contentWindow", { value: win });
  return win;
}

beforeEach(() => {
  document.body.innerHTML = "";
});
afterEach(() => vi.unstubAllGlobals());

describe("toLauncherConfig", () => {
  it("reads the launcher settings and picks readable text", () => {
    expect(toLauncherConfig(config)).toMatchObject({ color: "#FACC15", fg: "#111111", icon: "help", position: "left", offset: 90, label: "Ask us", title: "Campus Help" });
  });

  it("falls back to defaults for anything unexpected", () => {
    expect(toLauncherConfig({ primaryColor: "red;}", launcher: { presetIcon: "<svg>", bottomOffset: 9999, position: "top" } })).toMatchObject({
      color: DEFAULTS.color,
      icon: "chat",
      offset: DEFAULTS.offset,
      position: "right",
    });
    expect(toLauncherConfig(null)).toEqual(DEFAULTS);
  });

  it("ignores a custom icon URL that isn't http(s)", () => {
    expect(toLauncherConfig({ launcher: { iconType: "custom", customIconUrl: "javascript:alert(1)" } }).iconUrl).toBeNull();
  });
});

describe("mount", () => {
  it("draws the branded launcher before any iframe exists", async () => {
    vi.stubGlobal("fetch", mockFetch());
    await mount(opts);
    expect(button().getAttribute("aria-label")).toBe("Open chat with Campus Help");
    expect(button().style.color).toMatch(/#111111|rgb\(17, 17, 17\)/i);
    expect(shadow().querySelector(".wrap")!.className).toContain("left");
    expect(shadow().querySelector(".label")!.textContent).toBe("Ask us");
    expect(frame()).toBeNull();
  });

  it("removes itself and reports when the key or domain is refused", async () => {
    vi.stubGlobal("fetch", mockFetch(403, { error: { code: "origin_not_allowed", message: "no" } }));
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(mount(opts)).rejects.toThrow();
    expect(document.querySelector("[data-yourbot]")).toBeNull();
    expect(err.mock.calls[0]![0]).toContain("origin_not_allowed");
    err.mockRestore();
  });

  it("still shows a default launcher when the config request fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("offline"))));
    await mount(opts);
    expect(button()).not.toBeNull();
  });

  it("opens a lazy iframe to /embed without the user token in the URL", async () => {
    vi.stubGlobal("fetch", mockFetch());
    const api = await mount(opts);
    api.open();
    const src = new URL(frame()!.src);
    expect(src.origin + src.pathname).toBe("https://app.test/embed");
    expect(src.searchParams.get("key")).toBe("pk_live_abc12345");
    expect(frame()!.src).not.toContain("jwt-123");
    expect(button().getAttribute("aria-expanded")).toBe("true");
  });

  it("queues ask() until the iframe is ready, then sends token and question to the app origin only", async () => {
    vi.stubGlobal("fetch", mockFetch());
    const api = await mount(opts);
    api.ask("What are the fees?");
    const target = fakeFrameWindow();
    const sent = vi.mocked(target.postMessage);
    window.dispatchEvent(new MessageEvent("message", { data: { type: "yourbot:ready" }, origin: "https://evil.test", source: target }));
    expect(sent).not.toHaveBeenCalled();
    window.dispatchEvent(new MessageEvent("message", { data: { type: "yourbot:ready" }, origin: "https://app.test", source: target }));
    expect(sent.mock.calls.map((c) => [(c[0] as { type: string }).type, c[1]])).toEqual([
      ["yourbot:token", "https://app.test"],
      ["yourbot:focus", "https://app.test"],
      ["yourbot:ask", "https://app.test"],
    ]);
  });

  it("forwards finished answers to on('message') and closes on request", async () => {
    vi.stubGlobal("fetch", mockFetch());
    const api = await mount(opts);
    const got: unknown[] = [];
    api.on("message", (m) => got.push(m));
    api.open();
    const source = fakeFrameWindow();
    window.dispatchEvent(new MessageEvent("message", { data: { type: "yourbot:message", message: { id: "m1" } }, origin: "https://app.test", source }));
    window.dispatchEvent(new MessageEvent("message", { data: { type: "yourbot:close" }, origin: "https://app.test", source }));
    expect(got).toEqual([{ id: "m1" }]);
    expect(button().getAttribute("aria-expanded")).toBe("false");
  });

  it("destroy() removes everything", async () => {
    vi.stubGlobal("fetch", mockFetch());
    const api = await mount(opts);
    api.open();
    api.destroy();
    expect(document.querySelector("[data-yourbot]")).toBeNull();
  });
});
