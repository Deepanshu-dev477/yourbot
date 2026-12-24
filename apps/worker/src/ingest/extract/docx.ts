import mammoth from "mammoth";
import { IngestError, type ExtractedDoc } from "../types";
import { extractHtml } from "./html";
import { assertSafeZip } from "./zip-guard";

/** DOCX → HTML (Word heading styles become h1–h6) → the HTML extractor. */
export async function extractDocx(data: Buffer): Promise<ExtractedDoc> {
  assertSafeZip(data);
  let html: string;
  try {
    ({ value: html } = await mammoth.convertToHtml({ buffer: data }));
  } catch {
    throw new IngestError("This Word file could not be read. Save it again as .docx and re-upload.");
  }
  const doc = extractHtml(`<html><body>${html}</body></html>`);
  return { title: null, blocks: doc.blocks };
}
