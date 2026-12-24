import { readFileSync } from "node:fs";
import { join } from "node:path";
import { externalOnly, parseDoc, type DocBlock, type LinkResolver } from "./markdown";
import { DOC_PAGES, docHref, type DocPage } from "./registry";

export { DOC_PAGES, docHref, type DocPage };

/*
 * Public docs (/docs): only guides written for clients. Internal docs (architecture, security review,
 * roadmap, database) stay in the repository. Files are read at build time; pages are static.
 */

const repoRoot = () => join(process.cwd(), "..", "..");

/** Links between the markdown files, as they appear in them, mapped to the site. */
const linkResolver: LinkResolver = (href) => {
  if (href.startsWith("#")) return { href, internal: true };
  const [path = "", hash = ""] = href.split("#");
  const file = path.replace(/^(\.\.?\/)+/, "").replace(/^docs\//, "");
  const page = DOC_PAGES.find((p) => p.file.endsWith(file) || p.file.replace(/\/README\.md$/, "").endsWith(file));
  if (page && file) return { href: docHref(page) + (hash ? `#${hash}` : ""), internal: true };
  return externalOnly(href);
};

export function loadDoc(page: DocPage): { blocks: DocBlock[]; resolve: LinkResolver } {
  let blocks = parseDoc(readFileSync(join(repoRoot(), page.file), "utf8"));
  if (page.omitSections) {
    let skipping = false;
    blocks = blocks.filter((b) => {
      if (b.type === "h" && b.level <= 2) skipping = b.level === 2 && page.omitSections!.test(b.text.replace(/^\d+\.\s*/, ""));
      return !skipping;
    });
  }
  return { blocks, resolve: linkResolver };
}

export const findDoc = (slug: string[] = []) => DOC_PAGES.find((p) => p.slug.join("/") === slug.join("/"));
