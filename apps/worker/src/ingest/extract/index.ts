import { IngestError, type ExtractedDoc } from "../types";
import { extractCsv } from "./csv";
import { extractDocx } from "./docx";
import { extractHtml } from "./html";
import { extractPdf, type PdfOptions } from "./pdf";
import { extractText } from "./text";

export const SUPPORTED_EXTENSIONS = ["pdf", "docx", "csv", "txt", "md"] as const;

function decodeText(data: Buffer): string {
  const text = new TextDecoder("utf-8", { fatal: false }).decode(data);
  if (text.includes("\u0000")) throw new IngestError("This file looks binary, not text.");
  return text;
}

/**
 * Pick the extractor from the file extension and check the bytes match it (an upload's
 * declared type is never trusted).
 */
export async function extractFile(data: Buffer, fileName: string, opts: PdfOptions = {}): Promise<ExtractedDoc> {
  const ext = fileName.toLowerCase().split(".").pop() ?? "";
  const isPdf = data.subarray(0, 5).toString("latin1") === "%PDF-";
  const isZip = data.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
  switch (ext) {
    case "pdf":
      if (!isPdf) throw new IngestError("This file is named .pdf but is not a PDF.");
      return extractPdf(data, opts);
    case "docx":
      if (!isZip) throw new IngestError("This file is named .docx but is not a Word document.");
      return extractDocx(data);
    case "csv":
      return extractCsv(decodeText(data));
    case "txt":
    case "md":
      return extractText(decodeText(data));
    case "html":
    case "htm":
      return extractHtml(decodeText(data));
    default:
      throw new IngestError(`.${ext} files are not supported. Use PDF, DOCX, CSV or TXT.`);
  }
}
