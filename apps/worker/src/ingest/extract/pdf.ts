import { PDFParse } from "pdf-parse";
import type { Ocr } from "../ocr";
import { clean, IngestError, type Block, type ExtractedDoc } from "../types";

const PAGE_NUMBER = /^(page\s*)?\d{1,4}(\s*(of|\/)\s*\d{1,4})?$/i;
const MIN_CHARS_PER_PAGE = 100; // below this a page is probably scanned (RAG_PIPELINE.md §1)
export const MAX_OCR_PAGES = 60; // OCR is slow (~1–3 s/page); larger scans should be split
const OCR_WIDTH = 2000; // px; ~240 dpi for A4/Letter, a good accuracy/speed balance

const textChars = (s: string) => s.replace(/\s/g, "").length;

/**
 * Guess whether a short PDF line is a heading, and at what level: ALL-CAPS titles are 1,
 * numbered sections nest below them ("1." → 2, "1.2" → 3), other Title Case lines are 2.
 */
export function headingLevel(line: string): number | null {
  if (line.length < 3 || line.length > 70 || /[.,;:]$/.test(line) || !/\p{L}/u.test(line)) return null;
  const numbered = /^(\d+(?:\.\d+)*)[.)]?\s+\p{Lu}/u.exec(line);
  if (numbered) return Math.min(numbered[1]!.split(".").length + 1, 4);
  const letters = line.replace(/[^\p{L}]/gu, "");
  if (letters.length >= 3 && letters === letters.toUpperCase()) return 1;
  const words = line.split(/\s+/);
  const titled = words.filter((w) => /^[\p{Lu}\d]/u.test(w)).length;
  if (words.length <= 8 && titled / words.length >= 0.75 && /^\p{Lu}/u.test(line)) return 2;
  return null;
}

/** Turn per-page text into blocks, dropping running headers/footers and page numbers. */
export function pagesToBlocks(pages: string[]): Block[] {
  const pageLines = pages.map((p) => p.split(/\r?\n/).map(clean));
  const counts = new Map<string, number>();
  for (const lines of pageLines) for (const l of new Set(lines)) if (l) counts.set(l, (counts.get(l) ?? 0) + 1);
  const repeated = (l: string) => pages.length >= 3 && (counts.get(l) ?? 0) >= pages.length * 0.6;

  const blocks: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    const text = clean(para.join(" ").replace(/(\w)- (\w)/g, "$1$2"));
    if (text) blocks.push({ kind: "text", text });
    para = [];
  };
  for (const lines of pageLines) {
    for (const [i, line] of lines.entries()) {
      if (!line) {
        flush();
        continue;
      }
      if (PAGE_NUMBER.test(line) || repeated(line)) continue;
      // A line whose next line continues in lowercase is a wrapped sentence, not a heading.
      const continues = /^\p{Ll}/u.test(lines[i + 1] ?? "");
      const level = continues ? null : headingLevel(line);
      if (level) {
        flush();
        blocks.push({ kind: "heading", level, text: line });
      } else {
        para.push(line);
        if (/[.!?:]$/.test(line) && line.length < 60) flush(); // short closing line ends a paragraph
      }
    }
    flush();
  }
  return blocks;
}

export interface PdfOptions {
  /** OCR engine for pages without a text layer; null disables OCR. */
  ocr?: Ocr | null;
}

/**
 * Text PDFs are read directly. Pages with < 100 characters (scans, photos of notices) are
 * rendered and OCR'd when an engine is given; mixed documents only OCR the pages that need it.
 */
export async function extractPdf(data: Buffer, { ocr = null }: PdfOptions = {}): Promise<ExtractedDoc> {
  const parser = new PDFParse({ data: new Uint8Array(data) });
  try {
    const result = await parser.getText();
    const pages = result.pages.map((p) => ({ num: p.num, text: p.text }));
    const scanned = pages.filter((p) => textChars(p.text) < MIN_CHARS_PER_PAGE);

    if (scanned.length && ocr) {
      if (scanned.length > MAX_OCR_PAGES) {
        throw new IngestError(
          `This PDF has ${scanned.length} scanned pages; the limit is ${MAX_OCR_PAGES}. Split it into smaller files.`,
        );
      }
      const shots = await parser.getScreenshot({
        partial: scanned.map((p) => p.num),
        desiredWidth: OCR_WIDTH,
        imageDataUrl: false,
        imageBuffer: true,
      });
      for (const shot of shots.pages) {
        const page = pages.find((p) => p.num === shot.pageNumber);
        if (!page) continue;
        const text = await ocr.recognize(shot.data);
        if (textChars(text) > textChars(page.text)) page.text = text;
      }
    }

    const total = pages.reduce((n, p) => n + textChars(p.text), 0);
    if (total < MIN_CHARS_PER_PAGE * Math.max(1, pages.length) * 0.5 && total < 2000) {
      throw new IngestError(
        ocr
          ? "No readable text was found in this PDF, even with text recognition. Check the scan quality, or upload a DOCX."
          : "This PDF has little or no selectable text (it may be a scanned image). Upload a text-based PDF or a DOCX.",
      );
    }
    return { title: null, blocks: pagesToBlocks(pages.map((p) => p.text)) };
  } catch (e) {
    if (e instanceof IngestError) throw e;
    const name = (e as Error).name;
    if (name === "PasswordException") throw new IngestError("This PDF is password-protected. Remove the password and upload it again.");
    throw new IngestError("This PDF could not be read. It may be damaged; try exporting it again.");
  } finally {
    await parser.destroy();
  }
}
