import "server-only";
import {
  createConversation,
  getConversation,
  getTenant,
  getWidgetSettings,
  listRecentMessages,
  questionsThisMonth,
  saveTurn,
  searchChunks,
  type Audience,
  type Surface,
} from "@yourbot/db";
import { answerModelFromEnv, embedderFromEnv, type AnswerModel, type Embedder } from "@yourbot/ai";
import { z } from "zod";
import { checkDailySpend } from "../alerts";
import { AppError } from "../errors";
import { audiencesFor } from "../user-token";
import { runChatTurn, type ChatDeps, type ChatEvent } from "./engine";

export const ChatBody = z.object({
  message: z.string().trim().min(1, "Message is empty.").max(2000, "Message is longer than 2,000 characters."),
  conversationId: z.uuid().optional(),
  surface: z.enum(["web", "react", "mobile", "admin"]).default("web"),
});
export type ChatBody = z.infer<typeof ChatBody>;

const g = globalThis as unknown as { __ybEmbedder?: Embedder; __ybModel?: AnswerModel };
const embedder = () => (g.__ybEmbedder ??= embedderFromEnv());
const model = () => (g.__ybModel ??= answerModelFromEnv());

export interface PreparedChat {
  conversationId: string;
  botName: string;
  tenantName: string;
}

/**
 * Checks everything that can fail with a normal HTTP error before the stream starts:
 * tenant, quota and conversation ownership. A new conversation is created when none is given.
 */
export async function prepareChat(
  tenantId: string,
  body: ChatBody,
  role: Audience = "public",
  endUserId: string | null = null,
): Promise<PreparedChat> {
  const tenant = await getTenant(tenantId);
  if (!tenant) throw new AppError("not_found", "Workspace not found.");
  if ((await questionsThisMonth(tenantId)) >= tenant.monthlyQuota) {
    throw new AppError("quota_exceeded", "This assistant has reached its monthly question limit.");
  }
  let conversationId = body.conversationId;
  if (conversationId) {
    const conv = await getConversation(tenantId, conversationId);
    // Unknown, foreign, or started by another user or role: never continue it.
    if (!conv || conv.role !== role || (conv.endUserId ?? null) !== endUserId) {
      throw new AppError("not_found", "Conversation not found.");
    }
  } else {
    conversationId = (await createConversation(tenantId, { surface: body.surface as Surface, role, endUserId })).id;
  }
  const settings = await getWidgetSettings(tenantId);
  const botName = (settings?.branding as { header?: { title?: string } } | undefined)?.header?.title || "Assistant";
  return { conversationId, botName, tenantName: tenant.name };
}

export function chatDeps(tenantId: string): ChatDeps {
  return {
    embedder: embedder(),
    model: model(),
    search: (input) => searchChunks(tenantId, input),
    history: (conversationId) => listRecentMessages(tenantId, conversationId, 6),
    saveTurn: (turn) => saveTurn(tenantId, turn),
  };
}

export async function streamChat(
  tenantId: string,
  prepared: PreparedChat,
  question: string,
  role: Audience,
  emit: (event: string, data: unknown) => void,
  signal: AbortSignal,
) {
  await runChatTurn(
    { ...prepared, question, audiences: audiencesFor(role), signal },
    chatDeps(tenantId),
    (e: ChatEvent) => emit(e.event, e.data),
  );
  void checkDailySpend(tenantId, prepared.tenantName);
}
