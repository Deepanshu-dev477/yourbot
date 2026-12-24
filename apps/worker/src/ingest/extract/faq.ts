import { z } from "zod";
import { clean, IngestError, type ExtractedDoc } from "../types";

export const FaqItems = z
  .array(z.object({ q: z.string().trim().min(1).max(500), a: z.string().trim().min(1).max(5000) }))
  .min(1)
  .max(500);
export type FaqItems = z.infer<typeof FaqItems>;

/** Each question/answer pair is one chunk, so a question always retrieves its own answer. */
export function extractFaq(json: string): ExtractedDoc {
  const parsed = FaqItems.safeParse(JSON.parse(json));
  if (!parsed.success) throw new IngestError("The FAQ list is invalid. Edit it and save again.");
  return {
    title: null,
    blocks: parsed.data.map(({ q, a }) => ({ kind: "row" as const, text: `Q: ${clean(q)}\nA: ${a.trim()}` })),
  };
}
