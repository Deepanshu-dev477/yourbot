import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth, DEV_LOGIN_ENABLED, signIn } from "@/auth";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const metadata: Metadata = { title: "Sign in" };

const googleEnabled = Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);

export default async function LoginPage() {
  if ((await auth())?.tenant?.id) redirect("/dashboard");

  return (
    <main className="grid min-h-dvh place-items-center bg-surface px-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <h1 className="text-xl font-semibold">Sign in to YourBot</h1>
          <CardDescription>New here? Signing in creates your workspace.</CardDescription>
        </CardHeader>
        <div className="flex flex-col gap-4">
          {googleEnabled && (
            <form
              action={async () => {
                "use server";
                await signIn("google", { redirectTo: "/dashboard" });
              }}
            >
              <Button type="submit" variant="outline" className="w-full">
                Continue with Google
              </Button>
            </form>
          )}
          {DEV_LOGIN_ENABLED && (
            <form
              className="flex flex-col gap-3"
              action={async (fd: FormData) => {
                "use server";
                await signIn("dev", { email: fd.get("email"), redirectTo: "/dashboard" });
              }}
            >
              <Label htmlFor="email">Email (dev login)</Label>
              <Input id="email" name="email" type="email" required autoComplete="email" placeholder="you@college.edu" />
              <Button type="submit">Continue</Button>
            </form>
          )}
          {!googleEnabled && !DEV_LOGIN_ENABLED && (
            <p className="text-sm text-destructive">No sign-in provider is configured.</p>
          )}
        </div>
      </Card>
    </main>
  );
}
