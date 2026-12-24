import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DocContent } from "@/lib/docs/markdown";
import { DOC_PAGES, findDoc, loadDoc } from "@/lib/docs/pages";

export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return DOC_PAGES.map((p) => ({ slug: p.slug }));
}

type Props = { params: Promise<{ slug?: string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = findDoc((await params).slug);
  return page ? { title: `${page.title} · Docs` } : {};
}

export default async function DocPage({ params }: Props) {
  const page = findDoc((await params).slug);
  if (!page) notFound();
  const { blocks, resolve } = loadDoc(page);
  return <DocContent blocks={blocks} resolve={resolve} />;
}
