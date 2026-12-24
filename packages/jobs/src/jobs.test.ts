import { describe, expect, it } from "vitest";
import { IngestDocumentJob } from "./index";

describe("IngestDocumentJob", () => {
  it("requires uuid tenant and document ids and defaults force to false", () => {
    expect(IngestDocumentJob.safeParse({ tenantId: "x", documentId: "y" }).success).toBe(false);
    const id = "3f1c4b52-7e2a-4c55-9a3b-1d2e3f4a5b6c";
    expect(IngestDocumentJob.parse({ tenantId: id, documentId: id })).toEqual({ tenantId: id, documentId: id, force: false });
  });
});
