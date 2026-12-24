/* eslint-disable no-console -- command-line tool: printing results is its job. */
/**
 * pnpm eval <evals/file.jsonl> --tenant <tenant-uuid> [--verbose]
 *
 * Runs each question through the real retrieval + answer pipeline (docs/RAG_PIPELINE.md §5) and
 * scores it. One JSON object per line:
 *   {"question": "What is the B.Sc fee?", "expect": ["45,000"], "forbid": ["50,000"], "role": "public"}
 *   {"question": "What is the canteen menu?", "refuse": true}
 * Release gate: ≥ 85% of answerable questions correct, ≥ 95% of out-of-scope questions refused.
 * Nothing is saved: eval questions don't count towards usage or analytics.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { getTenant, getWidgetSettings, searchChunks, type Audience } from "@yourbot/db";
import { answerModelFromEnv, embedderFromEnv } from "@yourbot/ai";
import { z } from "zod";
import { runChatTurn, type ChatEvent } from "../src/server/chat/engine";

const Case = z.object({
  question: z.string().min(1).max(2000),
  expect: z.array(z.string().min(1)).default([]),
  forbid: z.array(z.string().min(1)).default([]),
  refuse: z.boolean().default(false),
  role: z.enum(["public", "student", "admin"]).default("public"),
});
type Case = z.infer<typeof Case>;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { tenant: { type: "string" }, verbose: { type: "boolean", default: false } },
});
const file = positionals[0];
if (!file || !values.tenant) {
  console.error("Usage: pnpm eval <evals/file.jsonl> --tenant <tenant-uuid> [--verbose]");
  process.exit(2);
}
const tenantId = z.uuid().parse(values.tenant);

// pnpm runs this from apps/web; resolve the path against where `pnpm eval` was typed.
const path = resolve(process.env.INIT_CWD ?? process.cwd(), file);
const cases = readFileSync(path, "utf8")
  .split(/\r?\n/)
  .map((l, i) => [l.trim(), i + 1] as const)
  .filter(([l]) => l && !l.startsWith("//"))
  .map(([l, n]) => {
    const parsed = Case.safeParse(JSON.parse(l));
    if (!parsed.success) throw new Error(`${file}:${n}: ${z.prettifyError(parsed.error)}`);
    return parsed.data;
  });

const tenant = await getTenant(tenantId);
if (!tenant) throw new Error("Tenant not found (check --tenant and DATABASE_URL)");
const settings = await getWidgetSettings(tenantId);
const botName = (settings?.branding as { header?: { title?: string } } | undefined)?.header?.title || "Assistant";
const embedder = embedderFromEnv();
const model = answerModelFromEnv();
console.log(`Eval: ${cases.length} questions · ${tenant.name} · ${model.model} · ${embedder.model}\n`);

const norm = (s: string) => s.toLowerCase().replace(/[\s,]+/g, " ");

interface Result {
  c: Case;
  answer: string;
  answered: boolean;
  pass: boolean;
  why: string;
  ms: number;
}

const results: Result[] = [];
for (const c of cases) {
  const started = performance.now();
  let answer = "";
  let answered = false;
  await runChatTurn(
    {
      conversationId: "eval",
      question: c.question,
      audiences: (c.role === "public" ? ["public"] : ["public", c.role]) as Audience[],
      botName,
      tenantName: tenant.name,
    },
    {
      embedder,
      model,
      search: (input) => searchChunks(tenantId, input),
      history: async () => [],
      saveTurn: async () => "eval",
    },
    (e: ChatEvent) => {
      if (e.event === "delta") answer += e.data.text;
      if (e.event === "done") answered = e.data.answered;
    },
  );
  const text = norm(answer);
  const missing = c.expect.filter((f) => !text.includes(norm(f)));
  const forbidden = c.forbid.filter((f) => text.includes(norm(f)));
  let pass: boolean;
  let why: string;
  if (c.refuse) {
    pass = !answered && !forbidden.length;
    why = pass ? "refused" : answered ? "answered an out-of-scope question" : `mentioned ${forbidden.join(", ")}`;
  } else {
    pass = answered && !missing.length && !forbidden.length;
    why = !answered
      ? "did not answer"
      : missing.length
        ? `missing ${missing.join(", ")}`
        : forbidden.length
          ? `invented ${forbidden.join(", ")}`
          : "correct";
  }
  const r = { c, answer, answered, pass, why, ms: Math.round(performance.now() - started) };
  results.push(r);
  console.log(`${pass ? "PASS" : "FAIL"}  ${c.question}  (${why}, ${r.ms} ms)`);
  if (values.verbose || !pass) console.log(`      ${answer.replace(/\n/g, "\n      ")}\n`);
}

const answerable = results.filter((r) => !r.c.refuse);
const outOfScope = results.filter((r) => r.c.refuse);
const pct = (rs: Result[]) => (rs.length ? (100 * rs.filter((r) => r.pass).length) / rs.length : 100);
const correct = pct(answerable);
const refusals = pct(outOfScope);
const p50 = results.map((r) => r.ms).sort((a, b) => a - b)[Math.floor(results.length / 2)] ?? 0;
const ok = correct >= 85 && refusals >= 95;
console.log(
  `\nCorrect answers: ${correct.toFixed(1)}% of ${answerable.length} (gate 85%)` +
    `\nCorrect refusals: ${refusals.toFixed(1)}% of ${outOfScope.length} (gate 95%)` +
    `\nMedian time per question: ${p50} ms` +
    `\n${ok ? "PASSED" : "FAILED"} release gate`,
);
process.exit(ok ? 0 : 1);
