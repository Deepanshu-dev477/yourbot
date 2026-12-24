import { describe, expect, it } from "vitest";
import { crawlSite, normalizeUrl, type FetchedPage } from "./crawl";

const page = (title: string, body: string, links: string[] = []) =>
  `<html><head><title>${title}</title></head><body><main><h1>${title}</h1><p>${body}</p>${links
    .map((l) => `<a href="${l}">x</a>`)
    .join("")}</main></body></html>`;

function site(pages: Record<string, string>, robots = "") {
  const fetched: string[] = [];
  const fetchPage = async (url: string): Promise<FetchedPage> => {
    fetched.push(url);
    if (url.endsWith("/robots.txt")) return { url, status: robots ? 200 : 404, contentType: "text/plain", body: robots };
    const body = pages[url];
    return body ? { url, status: 200, contentType: "text/html", body } : { url, status: 404, contentType: "text/html", body: "" };
  };
  return { fetchPage, fetched };
}

describe("crawlSite", () => {
  const pages = {
    "https://c.edu/": page("Home", "Welcome to C.", ["/fees", "/courses#top", "https://other.com/x", "/brochure.pdf", "/private"]),
    "https://c.edu/fees": page("Fees", "Fees are ₹40,000.", ["/fees/hostel"]),
    "https://c.edu/courses": page("Courses", "We offer B.Sc CS.", []),
    "https://c.edu/fees/hostel": page("Hostel", "Hostel fee is ₹60,000.", ["/deep"]),
    "https://c.edu/deep": page("Deep", "Too deep.", []),
    "https://c.edu/private": page("Private", "Secret.", []),
  };

  it("stays on the site, respects depth and robots, skips files", async () => {
    const { fetchPage, fetched } = site(pages, "User-agent: *\nDisallow: /private");
    const doc = await crawlSite("https://c.edu/", { fetchPage, delayMs: 0, maxDepth: 2 });
    const urls = doc.blocks.filter((b) => b.kind === "page").map((b) => (b.kind === "page" ? b.url : ""));
    expect(urls).toEqual(["https://c.edu/", "https://c.edu/fees", "https://c.edu/courses", "https://c.edu/fees/hostel"]);
    expect(fetched.some((u) => u.includes("other.com") || u.endsWith(".pdf") || u.endsWith("/private"))).toBe(false);
    expect(doc.title).toBe("Home");
  });

  it("caps the number of pages", async () => {
    const { fetchPage } = site(pages);
    const doc = await crawlSite("https://c.edu/", { fetchPage, delayMs: 0, maxPages: 2 });
    expect(doc.blocks.filter((b) => b.kind === "page")).toHaveLength(2);
  });

  it("explains why nothing could be crawled", async () => {
    const { fetchPage } = site({});
    await expect(crawlSite("https://c.edu/", { fetchPage, delayMs: 0 })).rejects.toThrow(/HTTP 404/);
    await expect(crawlSite("http://127.0.0.1/", { fetchPage, delayMs: 0 })).rejects.toThrow(/public internet/);
  });

  it("normalises URLs", () => {
    expect(normalizeUrl(new URL("https://c.edu/a/?utm_source=x&id=1#frag"))).toBe("https://c.edu/a?id=1");
  });
});
