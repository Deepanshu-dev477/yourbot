import robotsParser from "robots-parser";
import { fetch as undiciFetch } from "undici";
import { extractHtml } from "./extract/html";
import { assertSafeUrl, safeAgent } from "./ssrf";
import { IngestError, type Block, type ExtractedDoc } from "./types";

export const USER_AGENT = "YourBotCrawler/1.0 (+https://yourbot.com/bot)";
const MAX_PAGE_BYTES = 2 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const SKIP_EXT = /\.(pdf|jpe?g|png|gif|webp|svg|ico|css|js|json|xml|zip|gz|mp[34]|mov|avi|docx?|xlsx?|pptx?|csv|woff2?|ttf)$/i;

export interface FetchedPage {
  url: string; // final URL after redirects
  status: number;
  contentType: string;
  body: string;
}
export type PageFetcher = (url: string) => Promise<FetchedPage>;

export interface CrawlOptions {
  maxPages?: number;
  maxDepth?: number;
  delayMs?: number;
  fetchPage?: PageFetcher;
}

/** Same site: identical host, ignoring a leading "www.". */
export function sameSite(a: URL, b: URL): boolean {
  const strip = (h: string) => h.toLowerCase().replace(/^www\./, "");
  return strip(a.hostname) === strip(b.hostname);
}

export function normalizeUrl(u: URL): string {
  const n = new URL(u);
  n.hash = "";
  for (const p of [...n.searchParams.keys()]) if (/^utm_|^fbclid$|^gclid$/i.test(p)) n.searchParams.delete(p);
  if (n.pathname !== "/" && n.pathname.endsWith("/")) n.pathname = n.pathname.slice(0, -1);
  return n.toString();
}

/** Fetch one page safely: SSRF-checked on every hop, same-site redirects only, size-capped. */
export const safeFetchPage: PageFetcher = async (start) => {
  let url = assertSafeUrl(start);
  const origin = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await undiciFetch(url, {
      dispatcher: safeAgent,
      redirect: "manual",
      headers: { "User-Agent": USER_AGENT, Accept: "text/html,text/plain;q=0.9,*/*;q=0.1" },
      signal: AbortSignal.timeout(20_000),
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      await res.body?.cancel();
      const next = assertSafeUrl(new URL(res.headers.get("location")!, url).toString());
      if (!sameSite(next, origin)) throw new IngestError(`The page redirects to another site (${next.hostname}).`);
      url = next;
      continue;
    }
    const contentType = res.headers.get("content-type") ?? "";
    let body = "";
    if (res.ok && /text\/(html|plain)|application\/xhtml/.test(contentType) && res.body) {
      const chunks: Uint8Array[] = [];
      let size = 0;
      for await (const c of res.body) {
        size += c.byteLength;
        if (size > MAX_PAGE_BYTES) break;
        chunks.push(c);
      }
      body = Buffer.concat(chunks).toString("utf8");
    } else await res.body?.cancel();
    return { url: url.toString(), status: res.status, contentType, body };
  }
  throw new IngestError("Too many redirects.");
};

function extractLinks(html: string, base: string): string[] {
  const links: string[] = [];
  for (const m of html.matchAll(/<a\s[^>]*href\s*=\s*["']([^"'#][^"']*)["']/gi)) {
    try {
      links.push(new URL(m[1]!.replace(/&amp;/g, "&"), base).toString());
    } catch {
      /* ignore malformed links */
    }
  }
  return links;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Breadth-first crawl of one site (RAG_PIPELINE.md §1): same site only, depth ≤ 2, ≤ 200 pages,
 * robots.txt respected, ~1 request/second.
 */
export async function crawlSite(rootUrl: string, opts: CrawlOptions = {}): Promise<ExtractedDoc> {
  const { maxPages = 200, maxDepth = 2, delayMs = 1000, fetchPage = safeFetchPage } = opts;
  const root = assertSafeUrl(rootUrl);

  let robots: ReturnType<typeof robotsParser> | null = null;
  try {
    const robotsUrl = new URL("/robots.txt", root).toString();
    const r = await fetchPage(robotsUrl);
    robots = robotsParser(robotsUrl, r.status === 200 ? r.body : "");
  } catch {
    robots = null; // unreachable robots.txt → treat as allow-all
  }
  const allowed = (u: string) => robots?.isAllowed(u, USER_AGENT) ?? true;
  if (!allowed(root.toString())) throw new IngestError("This site's robots.txt does not allow crawling that page.");

  const queue: { url: string; depth: number }[] = [{ url: normalizeUrl(root), depth: 0 }];
  const seen = new Set(queue.map((q) => q.url));
  const blocks: Block[] = [];
  let title: string | null = null;
  let pages = 0;
  let firstError: string | null = null;

  while (queue.length && pages < maxPages) {
    const { url, depth } = queue.shift()!;
    if (pages > 0 && delayMs) await sleep(delayMs);
    let page: FetchedPage;
    try {
      page = await fetchPage(url);
    } catch (e) {
      firstError ??= e instanceof IngestError ? e.message : "The page could not be reached.";
      continue;
    }
    if (page.status >= 400 || !page.body) {
      firstError ??= page.status >= 400 ? `The page returned HTTP ${page.status}.` : "The page has no readable HTML.";
      continue;
    }
    pages++;
    const doc = extractHtml(page.body);
    title ??= doc.title;
    if (doc.blocks.length) blocks.push({ kind: "page", url: page.url, title: doc.title ?? page.url }, ...doc.blocks);

    if (depth >= maxDepth) continue;
    for (const link of extractLinks(page.body, page.url)) {
      let u: URL;
      try {
        u = new URL(link);
      } catch {
        continue;
      }
      if (!/^https?:$/.test(u.protocol) || !sameSite(u, root) || SKIP_EXT.test(u.pathname)) continue;
      const n = normalizeUrl(u);
      if (seen.has(n) || !allowed(n)) continue;
      seen.add(n);
      queue.push({ url: n, depth: depth + 1 });
    }
  }
  if (!blocks.length) throw new IngestError(firstError ?? "No readable pages were found at this URL.");
  return { title, blocks };
}
