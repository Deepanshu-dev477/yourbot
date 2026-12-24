"use client";

import { AnimatePresence, motion } from "motion/react";
import { Ban, Check, Copy, RotateCw } from "lucide-react";
import { useActionState, useState, useTransition } from "react";
import { ConfirmDialog } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { revokeNowAction, rotateKeyAction, updateOriginsAction, type RotateResult } from "./actions";

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      variant="outline"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
      <span aria-live="polite">{copied ? "Copied" : label}</span>
    </Button>
  );
}

export function CodeBlock({ code }: { code: string }) {
  return (
    <div className="flex flex-col gap-2">
      <pre
        tabIndex={0}
        aria-label="Code snippet"
        className="overflow-x-auto rounded-yb-sm bg-surface p-3 text-xs leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        <code>{code}</code>
      </pre>
      <div>
        <CopyButton text={code} />
      </div>
    </div>
  );
}

export function RotateKey({ canRotate }: { canRotate: boolean }) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<RotateResult | null>(null);
  return (
    <div className="flex flex-col gap-3">
      <div>
        <Button
          variant="outline"
          disabled={!canRotate || pending}
          onClick={() => start(async () => setResult(await rotateKeyAction()))}
        >
          <RotateCw aria-hidden className={pending ? "animate-spin" : undefined} />
          {pending ? "Generating…" : "Generate new keys"}
        </Button>
      </div>
      <AnimatePresence>
        {result?.ok && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            className="flex flex-col gap-2 overflow-hidden rounded-yb-sm border border-brand/40 bg-brand/5 p-3"
            role="status"
          >
            <p className="text-sm font-medium">Copy your secret key now — it won&apos;t be shown again.</p>
            <code className="break-all text-xs">{result.secretKey}</code>
            <div>
              <CopyButton text={result.secretKey} label="Copy secret key" />
            </div>
            <p className="text-xs text-muted-foreground">
              Keep it on your server only. Previous keys keep working for 24 hours.
            </p>
          </motion.div>
        )}
        {result && !result.ok && <p className="text-sm text-destructive">{result.error}</p>}
      </AnimatePresence>
    </div>
  );
}

export function OriginsForm({ keyId, origins }: { keyId: string; origins: string[] }) {
  const [state, action, pending] = useActionState(updateOriginsAction, {});
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="keyId" value={keyId} />
      <Label htmlFor={`origins-${keyId}`}>Allowed domains (one per line)</Label>
      <Textarea
        id={`origins-${keyId}`}
        name="origins"
        defaultValue={origins.join("\n")}
        placeholder={"https://college.edu\nhttps://*.college.edu"}
        aria-invalid={!!state.error}
        aria-describedby={`origins-${keyId}-msg`}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save domains"}
        </Button>
        <p id={`origins-${keyId}-msg`} className="text-sm" aria-live="polite">
          {state.error && <span className="text-destructive">{state.error}</span>}
          {state.ok && <span className="text-success">Saved</span>}
        </p>
      </div>
    </form>
  );
}

/** For an old key in its grace period: switch it off now (its secret leaked). */
export function RevokeNow({ keyId, publicKey, canRevoke }: { keyId: string; publicKey: string; canRevoke: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  if (!canRevoke) return null;
  return (
    <>
      <ConfirmDialog
        title="Stop this key now?"
        description={`Sites still using ${publicKey.slice(0, 16)}… lose the chat immediately, and tokens signed with its secret stop working. Use this if the secret key leaked.`}
        confirmLabel="Stop now"
        destructive
        onConfirm={() =>
          start(async () => {
            const r = await revokeNowAction(keyId);
            setError(r.ok ? undefined : r.error);
          })
        }
        trigger={
          <Button variant="outline" disabled={pending}>
            <Ban aria-hidden />
            {pending ? "Stopping…" : "Stop now"}
          </Button>
        }
      />
      {error && (
        <span role="alert" className="text-destructive">
          {error}
        </span>
      )}
    </>
  );
}
