import { getStorage, isBrandingKey } from "@yourbot/storage";

export const runtime = "nodejs";

/** GET /assets/tenants/<id>/branding/<name>.png — processed branding images only, immutable. */
export async function GET(_req: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const key = (await params).key.join("/");
  if (!isBrandingKey(key)) return new Response("Not found", { status: 404 });
  try {
    const body = await getStorage().get(key);
    return new Response(new Uint8Array(body), {
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
        "Cross-Origin-Resource-Policy": "cross-origin",
        "Content-Security-Policy": "default-src 'none'",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
