import { describe, expect, it } from "vitest";
import { answerModelFromEnv, ClaudeAnswerModel, OfflineAnswerModel } from "./llm";

const system = "Rules…\n<context>\n[1] Fees — Handbook\nQ: What is the fee?\nThe B.Sc fee is 45000 per year.\n\n[2] Semesters — Syllabus\nSemester 3 covers DBMS. Semester 4 covers Networks.\n</context>";

async function ask(q: string) {
  let streamed = "";
  const res = await new OfflineAnswerModel().answer({
    system,
    messages: [{ role: "user", content: q }],
    onText: (t) => (streamed += t),
  });
  return { ...res, streamed };
}

describe("OfflineAnswerModel", () => {
  it("quotes the best matching sentence with its citation and streams it", async () => {
    const r = await ask("What is the B.Sc fee?");
    expect(r.text).toBe("The B.Sc fee is 45000 per year. [1]");
    expect(r.streamed).toBe(r.text);
  });

  it("uses numbers to pick between similar sentences", async () => {
    expect((await ask("What does semester 3 cover?")).text).toBe("Semester 3 covers DBMS. [2]");
  });

  it("answers without a citation when nothing matches", async () => {
    expect((await ask("canteen menu")).text).not.toMatch(/\[\d\]/);
  });
});

describe("answerModelFromEnv", () => {
  it("uses Claude when a key is set", () => {
    expect(answerModelFromEnv({ ANTHROPIC_API_KEY: "test", NODE_ENV: "development" })).toBeInstanceOf(ClaudeAnswerModel);
  });

  it("refuses the offline stand-in in production", () => {
    expect(() => answerModelFromEnv({ NODE_ENV: "production" })).toThrow();
  });
});
