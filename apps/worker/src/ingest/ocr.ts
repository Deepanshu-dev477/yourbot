import { createRequire } from "node:module";
import { createWorker, OEM, type Worker } from "tesseract.js";

/** Turns a page image into text. Injected so tests and environments without OCR can skip it. */
export interface Ocr {
  recognize(image: Uint8Array): Promise<string>;
  close(): Promise<void>;
}

const require = createRequire(import.meta.url);

/**
 * Tesseract (LSTM, English) with the language data bundled from @tesseract.js-data/eng, so
 * nothing is downloaded at runtime. One worker is reused for all pages and jobs.
 */
export class TesseractOcr implements Ocr {
  private worker: Promise<Worker> | null = null;

  private get(): Promise<Worker> {
    if (!this.worker) {
      const { langPath } = require("@tesseract.js-data/eng") as { langPath: string };
      this.worker = createWorker("eng", OEM.LSTM_ONLY, { langPath, gzip: true, cacheMethod: "none" });
      this.worker.catch(() => (this.worker = null)); // allow a retry after a failed start
    }
    return this.worker;
  }

  async recognize(image: Uint8Array): Promise<string> {
    const w = await this.get();
    const { data } = await w.recognize(Buffer.from(image));
    return data.text;
  }

  async close(): Promise<void> {
    const w = await this.worker?.catch(() => null);
    this.worker = null;
    await w?.terminate();
  }
}
