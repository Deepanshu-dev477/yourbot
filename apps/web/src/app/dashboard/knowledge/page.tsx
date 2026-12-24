import { FlaskConical } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { listDocuments } from "@yourbot/db";
import type { Metadata } from "next";
import { PageHeader } from "@/components/dashboard/page-header";
import { toDocumentDto } from "@/server/documents";
import { requireTenant } from "@/server/session";
import { KnowledgeBase } from "./knowledge-base";

export const metadata: Metadata = { title: "Knowledge base" };

export default async function KnowledgePage() {
  const { tenant } = await requireTenant();
  const docs = (await listDocuments(tenant.id)).map(toDocumentDto);
  return (
    <>
      <PageHeader
        title="Knowledge base"
        description="Everything the assistant is allowed to answer from."
        actions={
          <Link href="/dashboard/playground" className={buttonVariants({ variant: "outline" })}>
            <FlaskConical aria-hidden />
            Test your assistant
          </Link>
        }
      />
      <KnowledgeBase initial={docs} />
    </>
  );
}
