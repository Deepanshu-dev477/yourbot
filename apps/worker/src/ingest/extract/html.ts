import { load, type CheerioAPI } from "cheerio";
import { clean, type Block, type ExtractedDoc } from "../types";

const NOISE =
  "script,style,noscript,template,svg,iframe,nav,header,footer,aside,form,button,[role=navigation],[role=banner],[role=contentinfo],[aria-hidden=true],.cookie,.cookies,#cookie-banner";
const BLOCKS = "h1,h2,h3,h4,h5,h6,p,li,tr,pre,blockquote,dt,dd,figcaption,caption";
const CONTAINERS = "li,tr,pre,blockquote,dd";

/** Table rows become "Header: value · Header: value" so each row reads on its own. */
function rowText($: CheerioAPI, tr: Parameters<CheerioAPI>[0], headers: string[]): string | null {
  const cells = $(tr)
    .children("td,th")
    .toArray()
    .map((c) => clean($(c).text()));
  if (!cells.some(Boolean)) return null;
  if ($(tr).children("th").length === cells.length) return null; // header row
  return cells
    .map((v, i) => (v ? (headers[i] ? `${headers[i]}: ${v}` : v) : ""))
    .filter(Boolean)
    .join(" · ");
}

/** HTML (crawled pages and converted DOCX) → blocks. Navigation and chrome are dropped. */
export function extractHtml(html: string): ExtractedDoc {
  const $ = load(html);
  const title = clean($("title").first().text()) || clean($("h1").first().text()) || null;
  $(NOISE).remove();
  const root = $("main").first().length ? $("main").first() : $("article").first().length ? $("article").first() : $("body");

  const blocks: Block[] = [];
  root.find(BLOCKS).each((_, el) => {
    const $el = $(el);
    // Skip blocks nested inside another collected container (e.g. <p> inside <li>).
    if ($el.parents(CONTAINERS).length) return;
    const tag = el.tagName.toLowerCase();
    if (/^h[1-6]$/.test(tag)) {
      const text = clean($el.text());
      if (text) blocks.push({ kind: "heading", level: Number(tag[1]), text });
    } else if (tag === "tr") {
      const table = $el.closest("table");
      const headers = table
        .find("tr")
        .first()
        .children("th")
        .toArray()
        .map((c) => clean($(c).text()));
      const text = rowText($, el, headers);
      if (text) blocks.push({ kind: "row", text });
    } else {
      const text = clean(tag === "pre" ? $el.text().replace(/\s*\n\s*/g, "\n") : $el.text());
      if (text) blocks.push({ kind: "text", text: tag === "li" ? `• ${text}` : text });
    }
  });

  // Pages built from bare <div>s: fall back to the visible text, split on line breaks.
  const collected = blocks.reduce((n, b) => n + ("text" in b ? b.text.length : 0), 0);
  const all = clean(root.text());
  if (collected < all.length * 0.3) {
    const lines = root
      .text()
      .split(/\n+/)
      .map(clean)
      .filter((l) => l.length > 1);
    return { title, blocks: lines.map((text) => ({ kind: "text", text })) };
  }
  return { title, blocks };
}
