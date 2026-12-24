import "server-only";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { AppError } from "./errors";

/** For dashboard pages and actions: the signed-in user's tenant, or redirect to /login. */
export async function requireTenant() {
  const session = await auth();
  if (!session?.tenant?.id) redirect("/login");
  return { tenant: session.tenant, user: session.user };
}

/** For dashboard API routes: like requireTenant, but throws a 401 AppError instead of redirecting. */
export async function requireTenantApi() {
  const session = await auth();
  if (!session?.tenant?.id) throw new AppError("unauthorized", "Sign in to continue.");
  return { tenant: session.tenant, user: session.user };
}
