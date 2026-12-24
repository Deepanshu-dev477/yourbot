import NextAuth, { type NextAuthConfig } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import { z } from "zod";
import { ensureTenantForUser } from "@/server/onboarding";

const providers: NextAuthConfig["providers"] = [];
if (process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET) providers.push(Google);

// Local development only: sign in with any email, no password. Never registered in production.
export const DEV_LOGIN_ENABLED = process.env.NODE_ENV === "development";
if (DEV_LOGIN_ENABLED) {
  providers.push(
    Credentials({
      id: "dev",
      name: "Dev login",
      credentials: { email: { label: "Email", type: "email" } },
      authorize: (raw) => {
        const parsed = z.object({ email: z.email().toLowerCase() }).safeParse(raw);
        return parsed.success ? { id: parsed.data.email, email: parsed.data.email } : null;
      },
    }),
  );
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers,
  session: { strategy: "jwt", maxAge: 60 * 60 * 24 * 7 },
  pages: { signIn: "/login" },
  callbacks: {
    async jwt({ token, user }) {
      // Only on sign-in: attach the tenant (created on first login).
      if (user?.email) {
        const m = await ensureTenantForUser(user.email, user.name);
        token.tenantId = m.tenantId;
        token.tenantName = m.tenantName;
        token.memberRole = m.role;
      }
      return token;
    },
    session({ session, token }) {
      session.tenant = {
        id: token.tenantId as string,
        name: token.tenantName as string,
        role: token.memberRole as "owner" | "editor",
      };
      return session;
    },
  },
});
