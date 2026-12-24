import { getWidgetSettings, resolvePublicKey } from "@yourbot/db";
import { BrandingSchema, brandingToCssVars } from "@yourbot/theme";
import type { Metadata, Viewport } from "next";
import { z } from "zod";
import { EmbedChat } from "./embed-chat";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Chat", robots: { index: false, follow: false } };
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

const Query = z.object({
  key: z.string().regex(/^pk_(live|test)_[A-Za-z0-9]{8,64}$/),
  surface: z.enum(["web", "react", "mobile", "admin"]).catch("web"),
  token: z.string().max(4096).optional().catch(undefined),
  open: z.string().optional(),
});

/** /embed?key=pk_live_…&surface=web|mobile — the chat UI loaded inside the widget iframe or a WebView. */
export default async function EmbedPage({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const parsed = Query.safeParse(await searchParams);
  const resolved = parsed.success ? await resolvePublicKey(parsed.data.key) : null;
  const live = resolved && (!resolved.revokedAt || resolved.revokedAt > new Date());
  if (!parsed.success || !live) {
    return (
      <main className="flex h-dvh items-center justify-center p-6 text-center text-sm text-muted-foreground">
        This chat isn&apos;t available. Check the key in Dashboard → Install.
      </main>
    );
  }
  const settings = await getWidgetSettings(resolved.tenantId);
  const branding = BrandingSchema.parse(settings?.branding ?? {});
  return (
    <EmbedChat
      branding={branding}
      cssVars={brandingToCssVars(branding)}
      publicKey={parsed.data.key}
      surface={parsed.data.surface}
      userToken={parsed.data.token}
      allowedOrigins={resolved.allowedOrigins}
    />
  );
}
