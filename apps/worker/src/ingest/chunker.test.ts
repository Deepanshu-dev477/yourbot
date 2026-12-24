import { describe, expect, it } from "vitest";
import { CHUNK, chunkDocument, estimateTokens, splitSentences } from "./chunker";
import type { Block } from "./types";

const sentence = (i: number) => `Sentence number ${i} talks about the syllabus in some useful detail here.`;

describe("chunkDocument", () => {
  it("packs paragraphs up to the size limit with overlap inside a section", () => {
    const blocks: Block[] = [{ kind: "heading", level: 1, text: "Guide" }];
    for (let i = 0; i < 200; i++) blocks.push({ kind: "text", text: sentence(i) });
    const chunks = chunkDocument({ title: null, blocks });
    expect(chunks.length).toBeGreaterThan(3);
    for (const c of chunks) expect(c.tokenCount).toBeLessThanOrEqual(CHUNK.max);
    // Overlap: chunk 2 starts with the tail of chunk 1 (≤ 15% of the max size).
    const firstUnits = chunks[0]!.content.split("\n\n");
    const secondUnits = chunks[1]!.content.split("\n\n");
    const shared = firstUnits.filter((u) => secondUnits.includes(u));
    expect(shared.length).toBeGreaterThan(0);
    expect(secondUnits.slice(0, shared.length)).toEqual(firstUnits.slice(-shared.length));
    expect(shared.join(" ").length / 4).toBeLessThanOrEqual(CHUNK.max * CHUNK.overlapRatio);
    // Every sentence survives.
    const all = chunks.map((c) => c.content).join("\n");
    for (let i = 0; i < 200; i++) expect(all).toContain(sentence(i));
  });

  it("starts a new chunk at each heading, without overlap across sections", () => {
    const chunks = chunkDocument({
      title: null,
      blocks: [
        { kind: "heading", level: 1, text: "A" },
        { kind: "text", text: "alpha" },
        { kind: "heading", level: 2, text: "B" },
        { kind: "text", text: "beta" },
        { kind: "heading", level: 1, text: "C" },
        { kind: "text", text: "gamma" },
      ],
    });
    expect(chunks.map((c) => [c.headingPath, c.content])).toEqual([
      ["A", "alpha"],
      ["A > B", "beta"],
      ["C", "gamma"],
    ]);
  });

  it("keeps sibling headings as siblings when a level is skipped", () => {
    const chunks = chunkDocument({
      title: null,
      blocks: [
        { kind: "heading", level: 2, text: "1. Module One" },
        { kind: "text", text: "one" },
        { kind: "heading", level: 3, text: "1.1 Detail" },
        { kind: "text", text: "detail" },
        { kind: "heading", level: 2, text: "2. Module Two" },
        { kind: "text", text: "two" },
        { kind: "heading", level: 1, text: "APPENDIX" },
        { kind: "text", text: "app" },
      ],
    });
    expect(chunks.map((c) => c.headingPath)).toEqual(["1. Module One", "1. Module One > 1.1 Detail", "2. Module Two", "APPENDIX"]);
  });

  it("splits a huge paragraph by sentence", () => {
    const text = Array.from({ length: 120 }, (_, i) => sentence(i)).join(" ");
    const chunks = chunkDocument({ title: null, blocks: [{ kind: "text", text }] });
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) expect(c.tokenCount).toBeLessThanOrEqual(CHUNK.max);
  });

  it("nests crawled-page headings under the page title and records the URL", () => {
    const chunks = chunkDocument({
      title: null,
      blocks: [
        { kind: "page", url: "https://c.edu/fees", title: "Fees" },
        { kind: "heading", level: 1, text: "Hostel" },
        { kind: "text", text: "Hostel fee is charged yearly." },
      ],
    });
    expect(chunks[0]).toMatchObject({ headingPath: "Fees > Hostel", sourceUrl: "https://c.edu/fees" });
  });
});

describe("helpers", () => {
  it("estimates tokens and splits sentences", () => {
    expect(estimateTokens("abcd".repeat(10))).toBe(10);
    expect(splitSentences("One. Two! Three?")).toEqual(["One.", "Two!", "Three?"]);
    expect(splitSentences("x".repeat(10_000), 100).every((s) => s.length <= 400)).toBe(true);
  });
});
