import { getUsageSummary, listApiKeys, listDocuments } from "@yourbot/db";
import Link from "next/link";
import { PageHeader } from "@/components/dashboard/page-header";
import { UsageCard } from "@/components/dashboard/usage-card";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { requireTenant } from "@/server/session";

export default async function OverviewPage() {
  const { tenant } = await requireTenant();
  const [docs, keys, usage] = await Promise.all([listDocuments(tenant.id), listApiKeys(tenant.id), getUsageSummary(tenant.id)]);
  const hasOrigins = keys.some((k) => !k.revokedAt && k.allowedOrigins.length > 0);

  const steps = [
    { done: docs.length > 0, title: "Add your content", body: "Upload a PDF or add a URL.", href: "/dashboard/knowledge" },
    { done: false, title: "Brand your assistant", body: "Colours, icon and welcome message.", href: "/dashboard/branding" },
    { done: hasOrigins, title: "Install on your site", body: "Allow your domain, paste one line.", href: "/dashboard/install" },
  ];

  return (
    <>
      <PageHeader title={`Welcome, ${tenant.name}`} description="Three steps to go live." />
      <ol className="grid gap-4 md:grid-cols-3">
        {steps.map((s, i) => (
          <li key={s.title}>
            <Card className="h-full">
              <p className="text-xs font-medium text-muted-foreground">
                Step {i + 1} {s.done && "· Done"}
              </p>
              <CardTitle className="mt-1">{s.title}</CardTitle>
              <CardDescription className="mt-1">{s.body}</CardDescription>
              <Button asChild variant="outline" className="mt-4">
                <Link href={s.href}>Open</Link>
              </Button>
            </Card>
          </li>
        ))}
      </ol>
      <UsageCard usage={usage} className="mt-4 md:max-w-sm" />
    </>
  );
}
