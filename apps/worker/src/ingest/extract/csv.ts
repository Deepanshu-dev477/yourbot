import { parse } from "csv-parse/sync";
import { clean, IngestError, type ExtractedDoc } from "../types";

const MAX_ROWS = 50_000;

/** Each CSV row → one self-contained chunk: "Course: B.Sc CS · Semester: 3 · Subjects: …". */
export function extractCsv(input: string): ExtractedDoc {
  let records: Record<string, string>[];
  try {
    records = parse(input, {
      columns: (header: string[]) => header.map((h, i) => clean(h) || `Column ${i + 1}`),
      bom: true,
      skip_empty_lines: true,
      relax_column_count: true,
      trim: true,
    });
  } catch (e) {
    throw new IngestError(`This CSV could not be read: ${(e as Error).message.split("\n")[0]}`);
  }
  if (records.length > MAX_ROWS) throw new IngestError(`CSV has more than ${MAX_ROWS.toLocaleString()} rows. Split it into smaller files.`);
  return {
    title: null,
    blocks: records
      .map((r) =>
        Object.entries(r)
          .filter(([, v]) => v)
          .map(([k, v]) => `${k}: ${clean(v)}`)
          .join(" · "),
      )
      .filter(Boolean)
      .map((text) => ({ kind: "row" as const, text })),
  };
}
