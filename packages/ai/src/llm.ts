import Anthropic from "@anthropic-ai/sdk";

/** One answer turn: a system prompt plus the conversation, streamed back as text. */
export interface AnswerRequest {
  system: string;
  messages: Anthropic.MessageParam[];
  maxTokens?: number;
  signal?: AbortSignal;
  onText: (text: string) => void;
}

export interface AnswerResult {
  text: string;
  inputTokens: number;
  outputTokens: number;
  /** "refusal" means the model declined; callers show a safe fallback message. */
  stopReason: string | null;
}

export interface AnswerModel {
  readonly model: string;
  answer(req: AnswerRequest): Promise<AnswerResult>;
  /** Short, non-streamed completion (used for query rewriting). */
  complete(system: string, user: string, signal?: AbortSignal): Promise<string>;
}

/**
 * Claude via the official SDK. The model comes from LLM_MODEL (docs: Claude Haiku 5.5).
 * Haiku 5.5 rejects non-default sampling params, so length and tone are set in the prompt and
 * `effort: "low"` keeps chat latency down (time to first token target < 1.5 s).
 */
export class ClaudeAnswerModel implements AnswerModel {
  private readonly client: Anthropic;

  constructor(
    readonly model = "claude-haiku-5-5",
    client?: Anthropic,
  ) {
    // Credentials resolve from the environment (ANTHROPIC_API_KEY or an `ant auth login` profile).
    this.client = client ?? new Anthropic({ maxRetries: 2, timeout: 60_000 });
  }

  async answer({ system, messages, maxTokens = 2000, signal, onText }: AnswerRequest): Promise<AnswerResult> {
    const stream = this.client.messages.stream(
      { model: this.model, max_tokens: maxTokens, system, messages, output_config: { effort: "low" } },
      { signal },
    );
    let text = "";
    for await (const event of stream) {
      if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
        text += event.delta.text;
        onText(event.delta.text);
      }
    }
    const final = await stream.finalMessage();
    return {
      text,
      inputTokens: final.usage.input_tokens,
      outputTokens: final.usage.output_tokens,
      stopReason: final.stop_reason,
    };
  }

  async complete(system: string, user: string, signal?: AbortSignal): Promise<string> {
    const res = await this.client.messages.create(
      { model: this.model, max_tokens: 1000, system, messages: [{ role: "user", content: user }], output_config: { effort: "low" } },
      { signal },
    );
    if (res.stop_reason === "refusal") return user;
    return res.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("")
      .trim();
  }
}

/**
 * Offline stand-in for development and tests: answers by quoting the context sentence that
 * shares the most words with the question, with a [n] citation. Not a real model; refused in
 * production.
 */
export class OfflineAnswerModel implements AnswerModel {
  readonly model = "offline-extractive";

  async answer({ system, messages, signal, onText }: AnswerRequest): Promise<AnswerResult> {
    const last = messages.at(-1);
    const question = typeof last?.content === "string" ? last.content : "";
    const context = /<context>([\s\S]*?)<\/context>/.exec(system)?.[1] ?? "";
    const tokens = (t: string) => t.toLowerCase().match(/\p{L}{3,}|\p{N}+/gu) ?? [];
    const words = new Set(tokens(question));

    let best = { score: 0, sentence: "", n: 0 };
    for (const m of context.matchAll(/\[(\d+)\][^\n]*\n([\s\S]*?)(?=\n\[\d+\]|$)/g)) {
      for (const sentence of m[2]!.split(/(?<=[.!?])\s+|\n+/)) {
        if (sentence.trim().endsWith("?")) continue; // quote answers, not questions (FAQ "Q:" lines)
        const score = tokens(sentence).filter((w) => words.has(w)).length;
        if (score > best.score) best = { score, sentence: sentence.trim(), n: Number(m[1]) };
      }
    }
    const text = best.score
      ? `${best.sentence} [${best.n}]`
      : "I don't have that information in the documents I can use. Please contact the organisation directly.";

    for (const word of text.split(/(?<= )/)) {
      if (signal?.aborted) break;
      onText(word);
      await new Promise((r) => setTimeout(r, 5));
    }
    return { text, inputTokens: 0, outputTokens: 0, stopReason: "end_turn" };
  }

  async complete(_system: string, user: string): Promise<string> {
    return user.split("\n").at(-1) ?? user;
  }
}

/** Claude when credentials are configured; the offline stand-in only outside production. */
export function answerModelFromEnv(env: NodeJS.ProcessEnv = process.env): AnswerModel {
  if (env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN || env.LLM_USE_PROFILE === "true") {
    return new ClaudeAnswerModel(env.LLM_MODEL || "claude-haiku-5-5");
  }
  if (env.NODE_ENV === "production") throw new Error("ANTHROPIC_API_KEY is required in production");
  console.warn("[ai] ANTHROPIC_API_KEY not set: using the offline extractive answerer (development only)");
  return new OfflineAnswerModel();
}
