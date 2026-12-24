import { randomUUID } from "node:crypto";
import type { Audience, NewTurn, RetrievedChunk, SearchInput, SourceRef } from "@yourbot/db";
import type { AnswerModel, Embedder } from "@yourbot/ai";
import { buildRewriteInput, buildSystemPrompt, citedIndexes, noAnswerText, REWRITE_SYSTEM } from "./prompt";

export type ChatEvent =
  | { event: "meta"; data: { conversationId: string; messageId: string } }
  | { event: "delta"; data: { text: string } }
  | { event: "sources"; data: SourceRef[] }
  | { event: "done"; data: { answered: boolean } }
  | { event: "error"; data: { code: string; message: string } };

export interface ChatDeps {
  embedder: Embedder;
  model: AnswerModel;
  search: (input: SearchInput) => Promise<RetrievedChunk[]>;
  history: (conversationId: string) => Promise<{ sender: string; content: string }[]>;
  saveTurn: (turn: NewTurn) => Promise<string>;
  now?: () => number;
}

export interface ChatTurnInput {
  conversationId: string;
  question: string;
  audiences: readonly Audience[];
  botName: string;
  tenantName: string;
  signal?: AbortSignal;
}

const HISTORY_TURNS = 6;
const SNIPPET_CHARS = 180;

/**
 * One question → streamed answer (docs/RAG_PIPELINE.md §2–4). The conversation must already be
 * resolved and authorised by the caller. Emits meta → delta* → sources → done.
 */
export async function runChatTurn(input: ChatTurnInput, deps: ChatDeps, emit: (e: ChatEvent) => void): Promise<void> {
  const now = deps.now ?? Date.now;
  const started = now();
  const messageId = randomUUID();
  emit({ event: "meta", data: { conversationId: input.conversationId, messageId } });

  const history = (await deps.history(input.conversationId)).slice(-HISTORY_TURNS);
  const query = history.length
    ? (await deps.model.complete(REWRITE_SYSTEM, buildRewriteInput(history, input.question), input.signal)) ||
      input.question
    : input.question;

  const { vectors } = await deps.embedder.embed([query], "query");
  const hits = await deps.search({ embedding: vectors[0]!, query, audiences: input.audiences, limit: 6 });
  const best = Math.min(...hits.map((h) => h.distance ?? Infinity));
  const relevant = best <= deps.embedder.maxDistance ? hits : [];

  let answer: string;
  let answered: boolean;
  let usage = { inputTokens: 0, outputTokens: 0 };
  let sources: SourceRef[] = [];

  if (!relevant.length) {
    answer = noAnswerText(input.tenantName);
    answered = false;
    emit({ event: "delta", data: { text: answer } });
  } else {
    const system = buildSystemPrompt({ botName: input.botName, tenantName: input.tenantName }, relevant);
    const messages = [
      ...history.map((m) => ({ role: m.sender === "user" ? ("user" as const) : ("assistant" as const), content: m.content })),
      { role: "user" as const, content: input.question },
    ];
    let partial = "";
    let result: Awaited<ReturnType<ChatDeps["model"]["answer"]>>;
    try {
      result = await deps.model.answer({
        system,
        messages,
        signal: input.signal,
        onText: (text) => {
          partial += text;
          emit({ event: "delta", data: { text } });
        },
      });
    } catch (err) {
      // A visitor who disconnects mid-answer has still cost tokens: save the turn so the quota and spend
      // alerts count it (the provider's exact usage isn't available after an abort, so estimate it).
      if (input.signal?.aborted) {
        await deps
          .saveTurn({
            conversationId: input.conversationId,
            assistantMessageId: messageId,
            question: input.question,
            answer: partial || "(stopped)",
            sources: [],
            answered: null,
            inputTokens: estimateTokens(system + messages.map((m) => m.content).join("\n")),
            outputTokens: estimateTokens(partial),
            latencyMs: now() - started,
          })
          .catch(() => {});
      }
      throw err;
    }
    usage = { inputTokens: result.inputTokens, outputTokens: result.outputTokens };
    answer = result.text;
    answered = true;
    if (result.stopReason === "refusal" || !answer.trim()) {
      const fallback = noAnswerText(input.tenantName);
      emit({ event: "delta", data: { text: answer.trim() ? `\n\n${fallback}` : fallback } });
      answer = answer.trim() ? `${answer}\n\n${fallback}` : fallback;
      answered = false;
    } else {
      // The prompt requires [n] citations: an answer citing nothing is the model saying it
      // doesn't know, so it counts as unanswered and gets no sources.
      const cited = citedIndexes(answer, relevant.length);
      answered = cited.length > 0;
      sources = toSources(relevant, cited);
    }
  }

  emit({ event: "sources", data: sources });
  await deps.saveTurn({
    conversationId: input.conversationId,
    assistantMessageId: messageId,
    question: input.question,
    answer,
    sources,
    answered,
    ...usage,
    latencyMs: now() - started,
  });
  emit({ event: "done", data: { answered } });
}

/** Rough token count (about 4 characters per token for English) for metering aborted answers. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/** Distinct documents of the cited chunks, in citation order. */
export function toSources(chunks: RetrievedChunk[], cited: number[]): SourceRef[] {
  const picked = cited.map((n) => chunks[n - 1]!);
  const byDoc = new Map<string, SourceRef>();
  for (const c of picked) {
    if (byDoc.has(c.documentId)) continue;
    const snippet = c.content.replace(/\s+/g, " ").trim();
    byDoc.set(c.documentId, {
      documentId: c.documentId,
      title: c.documentTitle,
      url: c.url,
      snippet: snippet.length > SNIPPET_CHARS ? `${snippet.slice(0, SNIPPET_CHARS - 1)}…` : snippet,
    });
  }
  return [...byDoc.values()];
}
