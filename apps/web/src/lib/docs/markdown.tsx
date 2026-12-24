import Link from "next/link";
import type { ReactNode } from "react";

/*
 * Markdown for the public docs pages (/docs). The input is our own files in docs/, but it is still
 * rendered to React elements only (no HTML strings), like chat answers (CLAUDE.md rule 7). Supports what
 * the guides use: headings, paragraphs, lists, fenced code, tables, block quotes, and inline code,
 * bold and links.
 */

export type DocBlock =
  | { type: "h"; level: 1 | 2 | 3 | 4; text: string; id: string }
  | { type: "p"; text: string }
  | { type: "ul"; items: string[] }
  | { type: "ol"; items: string[]; start: number }
  | { type: "code"; lang: string; text: string }
  | { type: "table"; head: string[]; rows: string[][] }
  | { type: "quote"; text: string };

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[`*]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
}

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split(/(?<!\\)\|/)
    .map((c) => c.trim().replace(/\\\|/g, "|"));

export function parseDoc(md: string): DocBlock[] {
  const lines = md.replace(/\r\n?/g, "\n").split("\n");
  const blocks: DocBlock[] = [];
  const seen = new Map<string, number>();
  let i = 0;
  const isBlank = (l: string) => !l.trim();
  const startsBlock = (l: string) => /^(#{1,4} |\s*```|> |\s*[-*] |\s*\d+\. |\|)/.test(l);

  while (i < lines.length) {
    const line = lines[i]!;
    if (isBlank(line)) {
      i++;
      continue;
    }
    const fence = /^(\s*)```(\w*)/.exec(line);
    if (fence) {
      // A fence indented under a list item: drop that indentation from the code too.
      const indent = fence[1]!.length;
      const body: string[] = [];
      i++;
      while (i < lines.length && !lines[i]!.trim().startsWith("```")) body.push(lines[i++]!.slice(indent));
      i++;
      blocks.push({ type: "code", lang: fence[2] ?? "", text: body.join("\n") });
      continue;
    }
    const h = /^(#{1,4}) (.+)$/.exec(line);
    if (h) {
      const text = h[2]!.trim();
      const base = slugify(text) || "section";
      const n = seen.get(base) ?? 0;
      seen.set(base, n + 1);
      blocks.push({ type: "h", level: h[1]!.length as 1 | 2 | 3 | 4, text, id: n ? `${base}-${n}` : base });
      i++;
      continue;
    }
    if (line.startsWith("|") && lines[i + 1] && /^\|?\s*:?-{3,}/.test(lines[i + 1]!)) {
      const head = cells(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i]!.startsWith("|")) rows.push(cells(lines[i++]!));
      blocks.push({ type: "table", head, rows });
      continue;
    }
    if (line.startsWith("> ")) {
      const body: string[] = [];
      while (i < lines.length && lines[i]!.startsWith(">")) body.push(lines[i++]!.replace(/^>\s?/, ""));
      blocks.push({ type: "quote", text: body.join(" ") });
      continue;
    }
    const list = /^\s*([-*]|\d+\.) /.exec(line);
    if (list) {
      const ordered = /\d/.test(list[1]!);
      const start = ordered ? parseInt(list[1]!, 10) : 1;
      const items: string[] = [];
      while (i < lines.length && !isBlank(lines[i]!)) {
        const item = /^\s*(?:[-*]|\d+\.) (.*)$/.exec(lines[i]!);
        if (item) items.push(item[1]!);
        else if (items.length && !startsBlock(lines[i]!)) items[items.length - 1] += ` ${lines[i]!.trim()}`;
        else break;
        i++;
      }
      blocks.push(ordered ? { type: "ol", items, start } : { type: "ul", items });
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && !isBlank(lines[i]!) && !startsBlock(lines[i]!)) para.push(lines[i++]!.trim());
    if (!para.length) para.push(lines[i++]!.trim());
    blocks.push({ type: "p", text: para.join(" ") });
  }
  return blocks;
}

/** Maps a link in a doc to where it goes on the site; null means render the text without a link. */
export type LinkResolver = (href: string) => { href: string; internal: boolean } | null;

export function externalOnly(href: string) {
  try {
    const u = new URL(href);
    return ["http:", "https:", "mailto:"].includes(u.protocol) ? { href: u.href, internal: false } : null;
  } catch {
    return null;
  }
}

const INLINE = /`([^`]+)`|\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;

export function renderDocInline(text: string, resolve: LinkResolver, key = ""): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let n = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const k = `${key}${n++}`;
    if (m[1] !== undefined) {
      out.push(
        <code key={k} className="rounded bg-surface px-1 py-0.5 text-[0.9em]">
          {m[1]}
        </code>,
      );
    } else if (m[2] !== undefined) {
      out.push(<strong key={k}>{renderDocInline(m[2], resolve, `${k}-`)}</strong>);
    } else {
      const target = resolve(m[4]!);
      const label = renderDocInline(m[3]!, resolve, `${k}-`);
      out.push(
        !target ? (
          <span key={k}>{label}</span>
        ) : target.internal ? (
          <Link key={k} href={target.href} className="text-brand underline underline-offset-2">
            {label}
          </Link>
        ) : (
          <a key={k} href={target.href} rel="noopener noreferrer" className="text-brand underline underline-offset-2">
            {label}
          </a>
        ),
      );
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const HEADING = {
  1: "mb-4 text-3xl font-bold tracking-tight",
  2: "mt-10 mb-3 scroll-mt-20 border-t pt-8 text-xl font-semibold",
  3: "mt-6 mb-2 scroll-mt-20 text-lg font-semibold",
  4: "mt-4 mb-2 scroll-mt-20 font-semibold",
} as const;

/** "Table 2: Rate limits": unique names, so screen-reader users can tell the table regions apart. */
function tableLabels(blocks: DocBlock[]): Map<number, string> {
  const labels = new Map<number, string>();
  let heading = "";
  let n = 0;
  blocks.forEach((b, i) => {
    if (b.type === "h") heading = b.text.replace(/[`*]/g, "");
    if (b.type === "table") labels.set(i, `Table ${++n}${heading ? `: ${heading}` : ""}`);
  });
  return labels;
}

export function DocContent({ blocks, resolve }: { blocks: DocBlock[]; resolve: LinkResolver }) {
  const labels = tableLabels(blocks);
  return (
    <>
      {blocks.map((b, i) => {
        const inline = (t: string) => renderDocInline(t, resolve, `${i}-`);
        switch (b.type) {
          case "h": {
            const Tag = `h${b.level}` as const;
            return (
              <Tag key={i} id={b.id} className={HEADING[b.level]}>
                {b.level > 1 ? (
                  <a href={`#${b.id}`} className="hover:underline">
                    {inline(b.text)}
                  </a>
                ) : (
                  inline(b.text)
                )}
              </Tag>
            );
          }
          case "p":
            return (
              <p key={i} className="my-3 leading-relaxed">
                {inline(b.text)}
              </p>
            );
          case "quote":
            return (
              <blockquote key={i} className="my-4 rounded-yb-sm border-l-4 border-brand bg-surface px-4 py-3 text-sm">
                {inline(b.text)}
              </blockquote>
            );
          case "ul":
          case "ol": {
            const Tag = b.type;
            return (
              <Tag key={i} start={b.type === "ol" && b.start !== 1 ? b.start : undefined} className={`my-3 space-y-1.5 pl-6 ${b.type === "ul" ? "list-disc" : "list-decimal"}`}>
                {b.items.map((it, j) => (
                  <li key={j} className="leading-relaxed">
                    {renderDocInline(it, resolve, `${i}-${j}-`)}
                  </li>
                ))}
              </Tag>
            );
          }
          case "code":
            return (
              <pre
                key={i}
                tabIndex={0}
                aria-label={b.lang ? `${b.lang} code` : "Code"}
                className="my-4 overflow-x-auto rounded-yb-sm bg-surface p-4 text-[13px] leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
              >
                <code>{b.text}</code>
              </pre>
            );
          case "table":
            return (
              <div key={i} tabIndex={0} role="region" aria-label={labels.get(i)} className="my-4 overflow-x-auto rounded-yb-sm border outline-none focus-visible:ring-2 focus-visible:ring-ring/50">
                <table className="w-full text-left text-sm">
                  <thead className="bg-surface">
                    <tr>
                      {b.head.map((c, j) => (
                        <th key={j} scope="col" className="px-3 py-2 font-semibold">
                          {inline(c)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {b.rows.map((r, j) => (
                      <tr key={j} className="border-t align-top">
                        {r.map((c, k) => (
                          <td key={k} className="px-3 py-2">
                            {renderDocInline(c, resolve, `${i}-${j}-${k}-`)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
        }
      })}
    </>
  );
}
