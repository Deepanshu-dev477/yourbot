import Link from "next/link";
import { DocsNav } from "./docs-nav";

export default function DocsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="sticky top-0 z-10 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4">
          <Link href="/" className="font-bold">
            YourBot <span className="font-normal text-muted-foreground">Docs</span>
          </Link>
          <Link href="/login" className="grid min-h-11 place-items-center px-2 text-sm hover:underline">
            Sign in
          </Link>
        </div>
      </header>
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-6 md:grid-cols-[220px_1fr] md:gap-10 md:py-10">
        <DocsNav />
        <main className="min-w-0 max-w-3xl text-[15px]">{children}</main>
      </div>
    </>
  );
}
