import { listApiKeys } from "@yourbot/db";
import type { Metadata } from "next";
import { BookOpen } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/dashboard/page-header";
import { buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { env } from "@/server/env";
import { requireTenant } from "@/server/session";
import { CodeBlock, CopyButton, OriginsForm, RevokeNow, RotateKey } from "./key-panels";

export const metadata: Metadata = { title: "Install" };

export default async function InstallPage() {
  const { tenant } = await requireTenant();
  const keys = await listApiKeys(tenant.id);
  const now = new Date();
  const active = keys.find((k) => !k.revokedAt);
  const expiring = keys.filter((k) => k.revokedAt && k.revokedAt > now);
  const { NEXT_PUBLIC_CDN_URL: cdn, NEXT_PUBLIC_APP_URL: app } = env();
  const pk = active?.publicKey ?? "pk_live_…";

  const hostProp = app.replace(/\/$/, "") === "https://app.yourbot.com" ? "" : ` host="${app.replace(/\/$/, "")}"`;
  const embedUrl = `${app}/embed?key=${pk}&surface=mobile`;
  const snippets = {
    html: `<script src="${cdn}/v1/widget.js" data-key="${pk}" async></script>`,
    wordpress: `<!-- Appearance → Theme File Editor → footer.php, just before </body>\n     (or paste into a "header and footer scripts" plugin) -->\n<script src="${cdn}/v1/widget.js" data-key="${pk}" async></script>`,
    react: `npm install @yourbot/react\n\nimport { ChatWidget } from "@yourbot/react";\n\n// in your root layout, once:\n<ChatWidget publicKey="${pk}"${hostProp} />`,
    reactNative: `import { WebView } from "react-native-webview";\n\n<WebView\n  source={{ uri: "${embedUrl}" }}\n  onMessage={(e) => {\n    if (e.nativeEvent.data === "yourbot:close") navigation.goBack();\n  }}\n/>`,
    flutter: `WebViewWidget(\n  controller: WebViewController()\n    ..setJavaScriptMode(JavaScriptMode.unrestricted)\n    ..addJavaScriptChannel('YourBot', onMessageReceived: (m) {\n      if (m.message == 'yourbot:close') Navigator.pop(context);\n    })\n    ..loadRequest(Uri.parse('${embedUrl}')),\n)`,
  };

  return (
    <>
      <PageHeader
        title="Install"
        description="Allow your domains, then paste one line on your site."
        actions={
          <Link href="/docs" className={buttonVariants({ variant: "outline" })}>
            <BookOpen aria-hidden />
            Integration guide
          </Link>
        }
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Public key</CardTitle>
            <CardDescription>Safe to use in the browser. It only works from your allowed domains.</CardDescription>
          </CardHeader>
          {active ? (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center gap-2">
                <code className="break-all rounded-yb-sm bg-surface px-2 py-1 text-sm">{active.publicKey}</code>
                <CopyButton text={active.publicKey} />
              </div>
              <OriginsForm keyId={active.id} origins={active.allowedOrigins} />
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No active key. Generate one below.</p>
          )}
          {expiring.length > 0 && (
            <ul className="mt-4 flex flex-col gap-1 text-sm">
              {expiring.map((k) => (
                <li key={k.id} className="flex flex-wrap items-center gap-2">
                  <code className="text-xs">{k.publicKey}</code>
                  <Badge variant="danger">expires {k.revokedAt!.toLocaleString("en-IN")}</Badge>
                  <RevokeNow keyId={k.id} publicKey={k.publicKey} canRevoke={tenant.role === "owner"} />
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Secret key</CardTitle>
            <CardDescription>
              For your server only: signing user tokens and the server API. It is stored hashed and shown once.
            </CardDescription>
          </CardHeader>
          {active && !active.canSignTokens && (
            <p role="note" className="mb-4 rounded-yb-sm border border-destructive/30 bg-destructive/5 p-3 text-sm">
              This key was created before signed-in users were supported. Rotate it once to use user tokens
              (student and admin answers). Your current snippet keeps working for 24 hours after rotating.
            </p>
          )}
          <RotateKey canRotate={tenant.role === "owner"} />
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Snippets</CardTitle>
            <CardDescription>Your domain must be in Allowed domains first, or the chat button won&apos;t appear.</CardDescription>
          </CardHeader>
          <div className="grid gap-6 lg:grid-cols-2">
            {(
              [
                ["Any website", "Paste before </body>.", snippets.html],
                ["WordPress", "Theme footer or a header/footer scripts plugin.", snippets.wordpress],
                ["React / Next.js", "Add the component once, in your root layout.", snippets.react],
                ["React Native", "Full-screen chat in a WebView. Signed-in roles arrive with user tokens.", snippets.reactNative],
                ["Flutter", "Same URL with webview_flutter.", snippets.flutter],
              ] as const
            ).map(([title, hint, code]) => (
              <section key={title} className="min-w-0">
                <h3 className="text-sm font-medium">{title}</h3>
                <p className="mb-2 text-xs text-muted-foreground">{hint}</p>
                <CodeBlock code={code} />
              </section>
            ))}
          </div>
        </Card>
      </div>
    </>
  );
}
