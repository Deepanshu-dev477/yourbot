import { describe, expect, it } from "vitest";
import { makeDocx, makePdf } from "../../../tests/fixtures";
import { chunkDocument } from "../chunker";
import { IngestError } from "../types";
import { extractCsv } from "./csv";
import { extractFaq } from "./faq";
import { extractHtml } from "./html";
import { extractFile } from "./index";
import { headingLevel, pagesToBlocks } from "./pdf";
import { extractText } from "./text";

const paths = (doc: Parameters<typeof chunkDocument>[0]) => chunkDocument(doc).map((c) => c.headingPath);

describe("text / markdown", () => {
  it("keeps the heading hierarchy", () => {
    const doc = extractText("# Courses\n\n## B.Sc CS\n\n### Semester 3\nData Structures, DBMS.\n\n- OS\n- Maths");
    expect(doc.title).toBe("Courses");
    expect(paths(doc)).toEqual(["Courses > B.Sc CS > Semester 3"]);
    expect(chunkDocument(doc)[0]!.content).toContain("- OS");
  });
});

describe("html", () => {
  const html = `<html><head><title>Admissions</title></head><body>
    <nav><a href="/">Home</a> Menu</nav>
    <main><h1>Fees</h1><p>Fees are charged per semester.</p>
      <table><tr><th>Course</th><th>Fee</th></tr><tr><td>B.Sc CS</td><td>₹40,000</td></tr></table>
      <ul><li><p>Pay online</p></li></ul></main>
    <footer>© College</footer><script>alert(1)</script></body></html>`;

  it("drops navigation, scripts and footers; rows read on their own", () => {
    const doc = extractHtml(html);
    expect(doc.title).toBe("Admissions");
    const texts = doc.blocks.map((b) => ("text" in b ? b.text : ""));
    expect(texts).toContain("Course: B.Sc CS · Fee: ₹40,000");
    expect(texts).toContain("• Pay online");
    expect(texts.join(" ")).not.toMatch(/Menu|© College|alert/);
  });
});

describe("csv", () => {
  it("turns each row into one chunk with column names", () => {
    const doc = extractCsv("﻿Course,Semester,Subjects\nB.Sc CS,3,\"Data Structures, DBMS\"\n,,\nBCA,1,C\n");
    const chunks = chunkDocument(doc);
    expect(chunks.map((c) => c.content)).toEqual([
      "Course: B.Sc CS · Semester: 3 · Subjects: Data Structures, DBMS",
      "Course: BCA · Semester: 1 · Subjects: C",
    ]);
  });
});

describe("faq", () => {
  it("keeps each pair together and rejects bad input", () => {
    expect(chunkDocument(extractFaq(JSON.stringify([{ q: "Hostel?", a: "Yes, for girls." }])))[0]!.content).toBe(
      "Q: Hostel?\nA: Yes, for girls.",
    );
    expect(() => extractFaq("[]")).toThrow(IngestError);
  });
});

describe("pdf", () => {
  it("detects headings", () => {
    expect(headingLevel("COURSE STRUCTURE")).toBe(1);
    expect(headingLevel("2. Semester Three")).toBe(2);
    expect(headingLevel("2.1 Practical Work")).toBe(3);
    expect(headingLevel("Semester Three Subjects")).toBe(2);
    expect(headingLevel("Students must attend 75% of classes.")).toBeNull();
  });

  it("does not mistake a wrapped sentence for a heading", () => {
    const blocks = pagesToBlocks(["ADMISSION NOTICE\nApplications for B.Sc Computer Science\nclose on 30 June 2026."]);
    expect(blocks).toEqual([
      { kind: "heading", level: 1, text: "ADMISSION NOTICE" },
      { kind: "text", text: "Applications for B.Sc Computer Science close on 30 June 2026." },
    ]);
  });

  it("removes running headers and page numbers", () => {
    const blocks = pagesToBlocks([1, 2, 3].map((n) => `Riverside College\nSection ${n} text goes here and continues.\n${n}`));
    const text = blocks.map((b) => ("text" in b ? b.text : "")).join("|");
    expect(text).not.toContain("Riverside College");
    expect(text).not.toMatch(/\|\d\|/);
  });

  it("extracts a real PDF into chunks with heading paths", async () => {
    const body = "Students study Data Structures, Database Management Systems and Operating Systems this term.";
    const pdf = makePdf([
      ["BSC COMPUTER SCIENCE", "1. Semester Three", body, body, body],
      ["2. Semester Four", "Students study Computer Networks and Software Engineering in the fourth term.", body],
    ]);
    const doc = await extractFile(pdf, "syllabus.pdf");
    const chunks = chunkDocument(doc);
    expect(chunks.map((c) => c.headingPath)).toEqual([
      "BSC COMPUTER SCIENCE > 1. Semester Three",
      "BSC COMPUTER SCIENCE > 2. Semester Four",
    ]);
    expect(chunks[1]!.content).toContain("Computer Networks");
  });

  it("refuses a PDF without a text layer with a clear message", async () => {
    await expect(extractFile(makePdf([[""], [""]]), "scan.pdf")).rejects.toThrow(/scanned/);
  });
});

describe("docx", () => {
  it("maps Word heading styles to heading paths", async () => {
    const docx = await makeDocx([
      { style: "Heading1", text: "Admin Guide" },
      { style: "Heading2", text: "Publishing Results" },
      { text: "Open Results, choose the exam, then click Publish." },
    ]);
    const chunks = chunkDocument(await extractFile(docx, "guide.docx"));
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toMatchObject({ headingPath: "Admin Guide > Publishing Results" });
    expect(chunks[0]!.content).toContain("click Publish");
  });
});

describe("file type checks", () => {
  it("rejects mismatched or unsupported files", async () => {
    await expect(extractFile(Buffer.from("hello"), "a.pdf")).rejects.toThrow(/not a PDF/);
    await expect(extractFile(Buffer.from("hello"), "a.docx")).rejects.toThrow(/not a Word/);
    await expect(extractFile(Buffer.from("x"), "a.exe")).rejects.toThrow(/not supported/);
    await expect(extractFile(Buffer.from([0x68, 0, 0x69]), "a.txt")).rejects.toThrow(/binary/);
  });
});
