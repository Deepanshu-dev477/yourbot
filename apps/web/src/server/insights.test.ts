import { describe, expect, it } from "vitest";
import { csvCell, parseConversationFilters, parseRange, toCsv } from "./insights";

describe("CSV export", () => {
  it("quotes commas, quotes and line breaks", () => {
    expect(csvCell('fees, "hostel"\nok')).toBe('"fees, ""hostel""\nok"');
    expect(csvCell(3)).toBe("3");
  });

  it("neutralises spreadsheet formulas typed by visitors", () => {
    expect(csvCell("=HYPERLINK(\"http://x\")")).toBe("\"'=HYPERLINK(\"\"http://x\"\")\"");
    expect(csvCell("+91 phone")).toBe("'+91 phone");
    expect(csvCell("@admin")).toBe("'@admin");
    expect(csvCell(-1)).toBe("-1");
  });

  it("uses CRLF rows with a header", () => {
    expect(toCsv(["a", "b"], [["x", 1]])).toBe("a,b\r\nx,1\r\n");
  });
});

describe("dashboard query parsing", () => {
  it("accepts 7/30/90 days and falls back to 30", () => {
    const now = new Date("2026-12-18T15:00:00Z");
    const r = parseRange({ days: "7" }, now);
    expect(r.days).toBe(7);
    expect(r.to.toISOString()).toBe("2026-12-19T00:00:00.000Z");
    expect(r.from.toISOString()).toBe("2026-12-12T00:00:00.000Z");
    expect(parseRange({ days: "9999" }, now).days).toBe(30);
    expect(parseRange({}, now).days).toBe(30);
  });

  it("ignores unknown filter values instead of failing", () => {
    expect(parseConversationFilters({ role: "root", show: "x", before: "'; drop" })).toMatchObject({
      role: undefined,
      unanswered: undefined,
      rating: undefined,
      before: undefined,
    });
    expect(parseConversationFilters({ show: "down", role: ["student", "admin"], before: "2026-12-18 22:27:26.123456+00" })).toMatchObject({
      rating: "down",
      role: "student",
      before: "2026-12-18 22:27:26.123456+00",
    });
  });
});
