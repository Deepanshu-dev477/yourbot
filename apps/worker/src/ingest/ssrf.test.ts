import { describe, expect, it } from "vitest";
import { assertSafeUrl, isPublicAddress } from "./ssrf";

describe("isPublicAddress", () => {
  it.each(["8.8.8.8", "1.1.1.1", "2606:4700:4700::1111"])("allows %s", (ip) => expect(isPublicAddress(ip)).toBe(true));
  it.each([
    "127.0.0.1",
    "10.0.0.5",
    "172.16.0.1",
    "192.168.1.1",
    "169.254.169.254", // cloud metadata
    "100.64.0.1", // CGNAT
    "0.0.0.0",
    "::1",
    "fc00::1",
    "fe80::1",
    "::ffff:127.0.0.1",
    "::ffff:169.254.169.254",
    "not-an-ip",
  ])("blocks %s", (ip) => expect(isPublicAddress(ip)).toBe(false));
});

describe("assertSafeUrl", () => {
  it("accepts public http(s) URLs", () => {
    expect(assertSafeUrl("https://college.edu/admissions").hostname).toBe("college.edu");
  });
  it.each([
    "ftp://college.edu",
    "file:///etc/passwd",
    "http://localhost/admin",
    "http://intranet/",
    "http://printer.local/",
    "http://127.0.0.1/",
    "http://[::1]/",
    "http://169.254.169.254/latest/meta-data",
    "https://college.edu:8443/",
    "https://user:pass@college.edu/",
    "nonsense",
  ])("rejects %s", (u) => expect(() => assertSafeUrl(u)).toThrow());
});
