import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Markdown, parseBlocks } from "./markdown";

const html = (md: string) => renderToStaticMarkup(<Markdown text={md} />);

describe("parseBlocks", () => {
  it("splits paragraphs, headings, lists and tables", () => {
    const md = "Intro line\n\n### Fees\n- B.Sc: 45000\n- B.Com: 40000\n\n1. Apply\n2. Pay\n\n| Course | Fee |\n|---|---|\n| BSc | 45000 |\n";
    expect(parseBlocks(md).map((b) => b.type)).toEqual(["p", "h", "ul", "ol", "table"]);
    const table = parseBlocks(md).at(-1);
    expect(table).toEqual({ type: "table", head: ["Course", "Fee"], rows: [["BSc", "45000"]] });
  });

  it("keeps a half-streamed table header as text until the separator arrives", () => {
    expect(parseBlocks("| Course | Fee |").map((b) => b.type)).toEqual(["p"]);
  });
});

describe("Markdown", () => {
  it("renders bold, code, citations and safe links", () => {
    const out = html("The fee is **45000** `INR` [1]. See [the notice](https://college.edu/fees).");
    expect(out).toContain("<strong>45000</strong>");
    expect(out).toContain("INR</code>");
    expect(out).toMatch(/<sup[^>]*>\[1\]<\/sup>/);
    expect(out).toContain('href="https://college.edu/fees"');
    expect(out).toContain('rel="noopener noreferrer"');
    expect(out).toContain('target="_blank"');
  });

  it("never outputs raw HTML from the answer", () => {
    const out = html('<script>alert(1)</script> <img src=x onerror="alert(1)"> **<b>x</b>**');
    expect(out).not.toMatch(/<script|<img|<b>/);
    expect(out).toContain("&lt;script&gt;");
  });

  it("drops dangerous link protocols but keeps the label", () => {
    const out = html("[click](javascript:alert(1)) [x](data:text/html,hi) [mail](mailto:a@b.c)");
    expect(out).not.toContain("javascript:");
    expect(out).not.toContain("data:");
    expect(out).toContain("click");
    expect(out).toContain('href="mailto:a@b.c"');
  });
});
