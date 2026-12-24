import { afterAll, describe, expect, it } from "vitest";
import { makeScannedPdf } from "../../tests/fixtures";
import { chunkDocument } from "./chunker";
import { extractPdf, MAX_OCR_PAGES } from "./extract/pdf";
import { TesseractOcr, type Ocr } from "./ocr";

const BODY = "Students study Data Structures, Database Systems and Operating Systems in this semester of the course.";

class FakeOcr implements Ocr {
  calls = 0;
  async recognize() {
    this.calls++;
    return `NOTICE FROM THE OFFICE\nHostel fees are due by 15 July every year for all residents of the campus hostel.`;
  }
  async close() {}
}

describe("PDF OCR fallback", () => {
  it("only OCRs pages without a text layer", async () => {
    const pdf = await makeScannedPdf([{ text: ["SYLLABUS", BODY, BODY] }, ["(scanned page)"]]);
    const ocr = new FakeOcr();
    const doc = await extractPdf(pdf, { ocr });
    expect(ocr.calls).toBe(1);
    const all = chunkDocument(doc).map((c) => c.content).join("\n");
    expect(all).toContain("Data Structures");
    expect(all).toContain("Hostel fees are due by 15 July");
  });

  it("explains the failure when OCR is off", async () => {
    const pdf = await makeScannedPdf([["Scanned notice"]]);
    await expect(extractPdf(pdf, { ocr: null })).rejects.toThrow(/scanned image/);
  });

  it("refuses scans larger than the page limit before rendering anything", async () => {
    const pdf = await makeScannedPdf(Array.from({ length: MAX_OCR_PAGES + 1 }, () => ["x"]));
    const ocr = new FakeOcr();
    await expect(extractPdf(pdf, { ocr })).rejects.toThrow(/limit is 60/);
    expect(ocr.calls).toBe(0);
  });

  describe("with real Tesseract", () => {
    const ocr = new TesseractOcr();
    afterAll(() => ocr.close());

    it("reads a scanned page into chunks with its heading", { timeout: 120_000 }, async () => {
      const pdf = await makeScannedPdf([
        ["ADMISSION NOTICE", "", "Applications for the B.Sc Computer Science", "programme close on 30 June 2026.", "The hostel fee is Rs 60,000 per year."],
      ]);
      const chunks = chunkDocument(await extractPdf(pdf, { ocr }));
      const text = chunks.map((c) => c.content).join(" ");
      expect(chunks[0]!.headingPath).toBe("ADMISSION NOTICE");
      expect(text).toMatch(/Computer Science/);
      expect(text).toMatch(/30 June 2026/);
      expect(text).toMatch(/60,000/);
    });
  });
});
