import "server-only";
import { tokensToday } from "@yourbot/db";
import { z } from "zod";
import { getRedis } from "./redis-rate-store";

/*
 * Operational alerts (docs/DEPLOYMENT.md §7). Messages go to ALERT_WEBHOOK_URL as {"text": …}, the shape
 * Slack, Discord (/slack suffix) and Better Stack incoming webhooks accept. Without a URL they are only logged.
 * Alerts never contain message text, keys or end-user ids.
 */

const AlertEnv = z.object({
  ALERT_WEBHOOK_URL: z.url().optional().catch(undefined),
  /** Estimated AI spend per workspace per day (USD) that triggers an alert. */
  DAILY_SPEND_ALERT_USD: z.coerce.number().positive().default(5).catch(5),
});

/** USD per million tokens. Claude Haiku 5.5 list price (December 2026); recheck when the model changes. */
export const PRICE_PER_MTOK = { input: 0.1, output: 0.5 };

export function estimateUsd(t: { tokensIn: number; tokensOut: number }) {
  return (t.tokensIn * PRICE_PER_MTOK.input + t.tokensOut * PRICE_PER_MTOK.output) / 1_000_000;
}

export async function sendAlert(text: string, fetcher: typeof fetch = fetch): Promise<void> {
  const { ALERT_WEBHOOK_URL } = AlertEnv.parse(process.env);
  console.warn(`[alert] ${text}`);
  if (!ALERT_WEBHOOK_URL) return;
  try {
    const res = await fetcher(ALERT_WEBHOOK_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) console.error(`[alert] webhook answered ${res.status}`);
  } catch (err) {
    console.error(`[alert] webhook failed: ${(err as Error).message}`);
  }
}

/**
 * After each answer: alert once per workspace per day when today's estimated spend passes the budget.
 * Runs after the response is streamed and never throws, so it can't slow down or break chat.
 */
export async function checkDailySpend(tenantId: string, tenantName: string): Promise<void> {
  try {
    const { DAILY_SPEND_ALERT_USD: budget } = AlertEnv.parse(process.env);
    const usd = estimateUsd(await tokensToday(tenantId));
    if (usd < budget) return;
    const day = new Date().toISOString().slice(0, 10);
    // SET NX: only the first request past the budget today sends the alert.
    const first = await getRedis().set(`alert:spend:${tenantId}:${day}`, "1", "EX", 26 * 3600, "NX");
    if (first !== "OK") return;
    await sendAlert(
      `Spend alert: workspace "${tenantName}" (${tenantId}) reached about $${usd.toFixed(2)} of AI usage today (budget $${budget}).`,
    );
  } catch (err) {
    console.error(`[alert] spend check failed: ${(err as Error).message}`);
  }
}
