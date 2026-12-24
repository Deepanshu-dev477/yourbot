import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("./env", () => ({ env: () => ({ NEXT_PUBLIC_CDN_URL: "https://cdn.test" }) }));
const { isOwnAssetUrl, processBrandingImage, sniffImage } = await import("./branding");

const T = "3f1c4b52-7e2a-4c55-9a3b-1d2e3f4a5b6c";
const png = () => sharp({ create: { width: 400, height: 300, channels: 4, background: "#ff0000" } }).png().toBuffer();
const code = (p: Promise<unknown>) => p.then(() => "ok", (e: { code?: string }) => e.code);

describe("processBrandingImage", () => {
  it("resizes icons to 128×128 PNG and logos to at most 256 px tall", async () => {
    const icon = await sharp(await processBrandingImage(await png(), "icon")).metadata();
    expect([icon.format, icon.width, icon.height]).toEqual(["png", 128, 128]);
    const logo = await sharp(await processBrandingImage(await png(), "logo")).metadata();
    expect(logo.height).toBeLessThanOrEqual(256);
  });

  it("rasterises SVG so scripts and handlers can't survive", async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" onload="alert(1)"><script>alert(1)</script><circle cx="32" cy="32" r="30" fill="#00f"/></svg>');
    expect(sniffImage(svg)).toBe("svg");
    const out = await processBrandingImage(svg, "icon");
    expect(sniffImage(out)).toBe("png");
    expect(out.toString("latin1")).not.toContain("alert");
  });

  it("refuses SVGs with entities or external references", async () => {
    const xxe = Buffer.from('<?xml version="1.0"?><!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]><svg xmlns="http://www.w3.org/2000/svg"><text>&e;</text></svg>');
    const ext = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><image href="https://evil.test/x.png"/></svg>');
    expect(await code(processBrandingImage(xxe, "icon"))).toBe("invalid_request");
    expect(await code(processBrandingImage(ext, "icon"))).toBe("invalid_request");
  });

  it("refuses other types and files over 200 KB", async () => {
    expect(await code(processBrandingImage(Buffer.from("MZ\x90\x00 not an image"), "icon"))).toBe("invalid_request");
    expect(await code(processBrandingImage(Buffer.alloc(201 * 1024), "icon"))).toBe("file_too_large");
  });
});

describe("isOwnAssetUrl", () => {
  const own = `https://cdn.test/assets/tenants/${T}/branding/logo-${"a".repeat(32)}.png`;
  it("accepts only this tenant's processed images on our CDN", () => {
    expect(isOwnAssetUrl(T, own)).toBe(true);
    expect(isOwnAssetUrl("00000000-0000-0000-0000-000000000000", own)).toBe(false);
    expect(isOwnAssetUrl(T, "https://evil.test/logo.png")).toBe(false);
    expect(isOwnAssetUrl(T, `https://cdn.test/assets/tenants/${T}/documents/x/a.pdf`)).toBe(false);
  });
});
