import type { Metadata } from "next";
import { EmptyState, PageHeader } from "@/components/dashboard/page-header";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" description="Workspace and team." />
      <EmptyState title="Team settings coming soon" body="Invite editors and manage your workspace here." />
    </>
  );
}
