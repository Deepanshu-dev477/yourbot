import { IngestError } from "../types";

/** A real Word document unpacks to a few MB; anything over this is refused before unzipping. */
export const MAX_UNZIPPED_BYTES = 200 * 1024 * 1024;
const MAX_ENTRIES = 10_000;

/**
 * Reads a ZIP's central directory (no decompression) and refuses archives whose declared unpacked size
 * is too large: a "zip bomb" .docx would otherwise exhaust the worker's memory and stall every tenant's
 * ingestion. ZIP64 archives are refused outright (a Word file never needs them).
 *
 * Limits are what the archive declares; a lying archive is caught by the library's CRC/size check after
 * inflating each entry, bounded by the container's memory limit (docs/DEPLOYMENT.md).
 */
export function assertSafeZip(data: Buffer, maxUnzipped = MAX_UNZIPPED_BYTES): void {
  const bad = () => new IngestError("This Word file could not be read. Save it again as .docx and re-upload.");
  const tooBig = () => new IngestError("This Word file unpacks to more than 200 MB. Remove large images or split it.");
  // End of central directory: 22 bytes + a comment of up to 65,535 bytes at the end of the file.
  let eocd = -1;
  for (let i = data.length - 22; i >= Math.max(0, data.length - 22 - 0xffff); i--) {
    if (data.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw bad();
  const entries = data.readUInt16LE(eocd + 10);
  const cdSize = data.readUInt32LE(eocd + 12);
  const cdOffset = data.readUInt32LE(eocd + 16);
  if (entries === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) throw tooBig();
  if (entries > MAX_ENTRIES || cdOffset + cdSize > eocd) throw bad();

  let total = 0;
  let p = cdOffset;
  for (let n = 0; n < entries; n++) {
    if (p + 46 > eocd || data.readUInt32LE(p) !== 0x02014b50) throw bad();
    const uncompressed = data.readUInt32LE(p + 24);
    if (uncompressed === 0xffffffff) throw tooBig();
    total += uncompressed;
    if (total > maxUnzipped) throw tooBig();
    p += 46 + data.readUInt16LE(p + 28) + data.readUInt16LE(p + 30) + data.readUInt16LE(p + 32);
  }
}
