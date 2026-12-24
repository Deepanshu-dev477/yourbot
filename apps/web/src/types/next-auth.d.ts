import "next-auth";

declare module "next-auth" {
  interface Session {
    tenant: { id: string; name: string; role: "owner" | "editor" };
  }
}
