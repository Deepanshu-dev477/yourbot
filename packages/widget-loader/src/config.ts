import { readableTextColor } from "@yourbot/theme/contrast";

export type PresetIcon = "chat" | "help" | "sparkle" | "graduation";

/** The part of the branding the loader needs to draw the launcher before any iframe loads. */
export interface LauncherConfig {
  color: string;
  fg: string;
  icon: PresetIcon;
  iconUrl: string | null;
  position: "left" | "right";
  offset: number;
  label: string;
  title: string;
}

export const DEFAULTS: LauncherConfig = {
  color: "#4F46E5",
  fg: "#FFFFFF",
  icon: "chat",
  iconUrl: null,
  position: "right",
  offset: 20,
  label: "",
  title: "Assistant",
};

const HEX = /^#[0-9a-f]{6}$/i;
const ICONS: PresetIcon[] = ["chat", "help", "sparkle", "graduation"];

/** Defensive parse of /api/v1/widget-config: anything unexpected falls back to defaults (BRANDING §8). */
export function toLauncherConfig(raw: unknown): LauncherConfig {
  const b = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const l = (b.launcher && typeof b.launcher === "object" ? b.launcher : {}) as Record<string, unknown>;
  const h = (b.header && typeof b.header === "object" ? b.header : {}) as Record<string, unknown>;
  const color = typeof b.primaryColor === "string" && HEX.test(b.primaryColor) ? b.primaryColor : DEFAULTS.color;
  const url = typeof l.customIconUrl === "string" && /^https?:\/\//.test(l.customIconUrl) ? l.customIconUrl : null;
  const offset = typeof l.bottomOffset === "number" && l.bottomOffset >= 0 && l.bottomOffset <= 200 ? l.bottomOffset : DEFAULTS.offset;
  return {
    color,
    fg: readableTextColor(color),
    icon: ICONS.includes(l.presetIcon as PresetIcon) ? (l.presetIcon as PresetIcon) : "chat",
    iconUrl: l.iconType === "custom" ? url : null,
    position: l.position === "left" ? "left" : "right",
    offset: Math.round(offset),
    label: typeof l.label === "string" ? l.label.slice(0, 20) : "",
    title: typeof h.title === "string" && h.title ? h.title.slice(0, 40) : DEFAULTS.title,
  };
}

export async function fetchConfig(apiBase: string, key: string, timeoutMs = 4000): Promise<LauncherConfig> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${apiBase}/api/v1/widget-config?key=${encodeURIComponent(key)}`, { signal: ctrl.signal });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
      // origin_not_allowed / invalid_key: don't show a chat that can't work; tell the developer why.
      if (res.status === 401 || res.status === 403) {
        console.error(`[YourBot] ${body?.error?.code ?? res.status}: ${body?.error?.message ?? "request refused"}`);
        throw new Error("refused");
      }
      return DEFAULTS;
    }
    return toLauncherConfig(await res.json());
  } catch (err) {
    if ((err as Error).message === "refused") throw err;
    return DEFAULTS;
  } finally {
    clearTimeout(timer);
  }
}
