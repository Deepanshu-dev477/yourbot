import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { makeDocx } from "../../../tests/fixtures";
import { assertSafeZip } from "./zip-guard";

describe("zip guard", () => {
  it("passes a normal Word file", async () => {
    const docx = await makeDocx([{ style: "Heading1", text: "Fees" }, { text: "45000 per year." }]);
    expect(() => assertSafeZip(docx)).not.toThrow();
  });

  it("refuses an archive that unpacks past the limit (zip bomb)", async () => {
    const zip = new JSZip();
    zip.file("word/document.xml", Buffer.alloc(3 * 1024 * 1024));
    const bomb = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
    expect(bomb.length).toBeLessThan(64 * 1024);
    expect(() => assertSafeZip(bomb, 1024 * 1024)).toThrow(/unpacks to more than/);
  });

  it("refuses something that isn't a zip", () => {
    expect(() => assertSafeZip(Buffer.from("not a zip at all, just text"))).toThrow(/could not be read/);
    expect(() => assertSafeZip(Buffer.alloc(0))).toThrow(/could not be read/);
  });
});
