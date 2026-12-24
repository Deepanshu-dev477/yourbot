import { BarChart3, BookOpen, Code2, FlaskConical, Home, MessagesSquare, Palette, Settings, type LucideIcon } from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Sidebar only: the bottom bar holds six tabs at 360 px. */
  desktopOnly?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Overview", icon: Home },
  { href: "/dashboard/knowledge", label: "Knowledge", icon: BookOpen },
  { href: "/dashboard/playground", label: "Playground", icon: FlaskConical, desktopOnly: true },
  { href: "/dashboard/branding", label: "Branding", icon: Palette },
  { href: "/dashboard/install", label: "Install", icon: Code2 },
  { href: "/dashboard/conversations", label: "Chats", icon: MessagesSquare },
  { href: "/dashboard/analytics", label: "Analytics", icon: BarChart3, desktopOnly: true },
  { href: "/dashboard/settings", label: "Settings", icon: Settings },
];

export function isActive(pathname: string, href: string) {
  return href === "/dashboard" ? pathname === href : pathname.startsWith(href);
}
