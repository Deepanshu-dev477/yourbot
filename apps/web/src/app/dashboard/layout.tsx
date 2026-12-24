import Link from "next/link";
import { signOut } from "@/auth";
import { BottomNav, SideNav } from "@/components/dashboard/nav";
import { Button } from "@/components/ui/button";
import { requireTenant } from "@/server/session";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { tenant, user } = await requireTenant();
  return (
    <div className="min-h-dvh bg-surface">
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b bg-background px-4">
        <Link href="/dashboard" className="truncate font-bold">
          YourBot <span className="font-normal text-muted-foreground">· {tenant.name}</span>
        </Link>
        <form
          action={async () => {
            "use server";
            await signOut({ redirectTo: "/" });
          }}
        >
          <Button type="submit" variant="ghost" title={user?.email ?? undefined}>
            Sign out
          </Button>
        </form>
      </header>
      <div className="flex">
        <SideNav />
        <main className="min-w-0 flex-1 px-4 pt-6 pb-24 md:px-8 md:pb-10">{children}</main>
      </div>
      <BottomNav />
    </div>
  );
}
