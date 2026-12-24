import { getTenant, getWidgetSettings } from "@yourbot/db";
import { DEFAULT_BRANDING } from "@yourbot/theme";
import type { Metadata } from "next";
import { PageHeader } from "@/components/dashboard/page-header";
import { requireTenant } from "@/server/session";
import { BrandingEditor } from "./editor";

export const metadata: Metadata = { title: "Branding" };

export default async function BrandingPage() {
  const { tenant } = await requireTenant();
  const [settings, t] = await Promise.all([getWidgetSettings(tenant.id), getTenant(tenant.id)]);
  return (
    <>
      <PageHeader title="Branding" description="Launcher, colours, header and welcome message. Changes reach live sites within about a minute." />
      <BrandingEditor initial={settings?.branding ?? DEFAULT_BRANDING} canHidePoweredBy={t?.plan === "pro"} />
    </>
  );
}
