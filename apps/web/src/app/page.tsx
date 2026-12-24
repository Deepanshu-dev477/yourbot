import Link from "next/link";
import { Features } from "@/components/marketing/features";
import { Hero } from "@/components/marketing/hero";
import { Button } from "@/components/ui/button";

export default function HomePage() {
  return (
    <>
      <header className="sticky top-0 z-10 border-b bg-background/80 backdrop-blur">
        <nav className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
          <Link href="/" className="font-bold">
            YourBot
          </Link>
          <div className="flex items-center gap-1">
            <Button asChild variant="ghost">
              <Link href="/docs">Docs</Link>
            </Button>
            <Button asChild variant="ghost">
              <Link href="/login">Sign in</Link>
            </Button>
          </div>
        </nav>
      </header>
      <main>
        <Hero />
        <Features />
      </main>
      <footer className="border-t py-8 text-center text-sm text-muted-foreground">
        © {new Date().getFullYear()} YourBot
      </footer>
    </>
  );
}
