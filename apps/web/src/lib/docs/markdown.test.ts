import { describe, expect, it } from "vitest";
import { externalOnly, parseDoc, slugify } from "./markdown";

describe("docs markdown", () => {
  it("parses headings with unique ids, code, tables, quotes and lists", () => {
    const md = [
      "# Guide",
      "## 1. Setup",
      "Intro text",
      "continues here.",
      "```html",
      '<script src="x"></script>',
      "```",
      "| A | B |",
      "| --- | --- |",
      "| `a\\|b` | 2 |",
      "> Note this.",
      "- one",
      "- two",
      "## 1. Setup",
    ].join("\n");
    const b = parseDoc(md);
    expect(b.map((x) => x.type)).toEqual(["h", "h", "p", "code", "table", "quote", "ul", "h"]);
    expect(b[1]).toMatchObject({ level: 2, id: "1-setup" });
    expect(b[7]).toMatchObject({ id: "1-setup-1" });
    expect(b[2]).toMatchObject({ text: "Intro text continues here." });
    expect(b[3]).toMatchObject({ lang: "html", text: '<script src="x"></script>' });
    expect(b[4]).toMatchObject({ head: ["A", "B"], rows: [["`a|b`", "2"]] });
  });

  it("keeps an indented code block out of a numbered list and resumes numbering after it", () => {
    const b = parseDoc(["1. First", "2. Run:", "   ```bash", "   node server.mjs", "   ```", "3. Open it"].join("\n"));
    expect(b).toEqual([
      { type: "ol", items: ["First", "Run:"], start: 1 },
      { type: "code", lang: "bash", text: "node server.mjs" },
      { type: "ol", items: ["Open it"], start: 3 },
    ]);
  });

  it("slugifies headings and only links to safe external schemes", () => {
    expect(slugify("4. Admin panel (role-based answers)")).toBe("4-admin-panel-role-based-answers");
    expect(externalOnly("javascript:alert(1)")).toBeNull();
    expect(externalOnly("../examples/x.md")).toBeNull();
    expect(externalOnly("https://dash.voyageai.com")).toMatchObject({ internal: false });
  });
});
