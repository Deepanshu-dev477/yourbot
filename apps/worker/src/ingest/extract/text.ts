import { clean, type Block, type ExtractedDoc } from "../types";

/** Plain text and Markdown: `#` headings, blank-line separated paragraphs. */
export function extractText(input: string): ExtractedDoc {
  const blocks: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    const text = clean(para.join(" "));
    if (text) blocks.push({ kind: "text", text });
    para = [];
  };
  for (const line of input.replace(/\r\n?/g, "\n").split("\n")) {
    const h = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    if (h) {
      flush();
      blocks.push({ kind: "heading", level: h[1]!.length, text: clean(h[2]!) });
    } else if (!line.trim()) flush();
    else if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) {
      // Keep list items on their own line so they don't merge into one run-on sentence.
      flush();
      para.push(line.trim());
      flush();
    } else para.push(line);
  }
  flush();
  const first = blocks.find((b) => b.kind === "heading");
  return { title: first?.kind === "heading" ? first.text : null, blocks };
}
