"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { DOC_PAGES, docHref } from "@/lib/docs/registry";
import { cn } from "@/lib/utils";

const LINKS = DOC_PAGES.map((p) => ({ href: docHref(p), label: p.title }));

/** Horizontal scroller on phones, a sidebar from md up. */
export function DocsNav() {
  const path = usePathname();
  return (
    <nav aria-label="Docs" className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
      <ul className="flex gap-1 md:sticky md:top-20 md:flex-col">
        {LINKS.map((l) => {
          const active = path === l.href;
          return (
            <li key={l.href} className="shrink-0">
              <Link
                href={l.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-11 items-center rounded-yb-sm px-3 text-sm",
                  active ? "bg-brand/10 font-medium text-brand" : "hover:bg-surface",
                )}
              >
                {l.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
