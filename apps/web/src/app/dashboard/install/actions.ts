"use server";

import { revokeExpiringKeyNow, rotateApiKey, setAllowedOrigins } from "@yourbot/db";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { env } from "@/server/env";
import { encryptSecretKey, generateKeyPair, hashSecretKey } from "@/server/keys";
import { requireTenant } from "@/server/session";

const GRACE_MS = 24 * 60 * 60 * 1000; // old key keeps working for 24 h (SECURITY.md §2)

export type RotateResult = { ok: true; publicKey: string; secretKey: string } | { ok: false; error: string };

/** Create a new key pair; current keys expire after the grace period. The secret is returned once. */
export async function rotateKeyAction(): Promise<RotateResult> {
  const { tenant } = await requireTenant();
  if (tenant.role !== "owner") return { ok: false, error: "Only the workspace owner can rotate keys." };

  const { publicKey, secretKey } = generateKeyPair();
  await rotateApiKey(
    tenant.id,
    {
      publicKey,
      secretKeyHash: hashSecretKey(secretKey, env().API_KEY_PEPPER),
      secretKeyEnc: encryptSecretKey(secretKey, env().API_KEY_PEPPER),
    },
    new Date(Date.now() + GRACE_MS),
  );

  revalidatePath("/dashboard/install");
  return { ok: true, publicKey, secretKey };
}

/** Stop an old key now instead of at the end of its grace period (its secret leaked). Owner only. */
export async function revokeNowAction(keyId: string): Promise<{ ok: boolean; error?: string }> {
  const { tenant } = await requireTenant();
  if (tenant.role !== "owner") return { ok: false, error: "Only the workspace owner can revoke keys." };
  const id = z.uuid().safeParse(keyId);
  if (!id.success) return { ok: false, error: "Key not found." };
  const revoked = await revokeExpiringKeyNow(tenant.id, id.data);
  if (!revoked) return { ok: false, error: "This key has already stopped working." };
  revalidatePath("/dashboard/install");
  return { ok: true };
}

const OriginsForm = z.object({
  keyId: z.uuid(),
  origins: z
    .string()
    .max(5000)
    .transform((s) => s.split(/[\s,]+/).filter(Boolean)),
});

export type OriginsState = { ok?: boolean; error?: string };

export async function updateOriginsAction(_prev: OriginsState, fd: FormData): Promise<OriginsState> {
  const { tenant } = await requireTenant();
  const parsed = OriginsForm.safeParse({ keyId: fd.get("keyId"), origins: fd.get("origins") });
  if (!parsed.success) return { error: "Invalid input." };
  try {
    const updated = await setAllowedOrigins(tenant.id, parsed.data.keyId, parsed.data.origins);
    if (!updated) return { error: "Key not found." };
  } catch (e) {
    if (e instanceof z.ZodError) return { error: e.issues[0]?.message ?? "Invalid domain." };
    throw e;
  }
  revalidatePath("/dashboard/install");
  return { ok: true };
}
