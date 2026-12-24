import type { Metadata } from "next";
import { PageHeader } from "@/components/dashboard/page-header";
import { requireTenant } from "@/server/session";
import { Playground } from "./playground";

export const metadata: Metadata = { title: "Playground" };

export default async function PlaygroundPage() {
  await requireTenant();
  return (
    <>
      <PageHeader
        title="Playground"
        description="Ask questions the way your users would. Answers come only from your knowledge base."
      />
      <Playground />
    </>
  );
}
