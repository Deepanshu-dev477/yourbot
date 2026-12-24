import { z } from "zod";

const hex = z.string().regex(/^#[0-9a-f]{6}$/i, "Use a 6-digit hex colour, e.g. #4F46E5");
/** Only https URLs (or our own http://localhost in dev) are accepted for images. */
const assetUrl = z.url({ protocol: /^https?$/ });

export const PRESET_ICONS = ["chat", "help", "sparkle", "graduation"] as const;

export const LauncherSchema = z.object({
  iconType: z.enum(["preset", "custom"]).default("preset"),
  presetIcon: z.enum(PRESET_ICONS).default("chat"),
  customIconUrl: assetUrl.optional(),
  position: z.enum(["right", "left"]).default("right"),
  bottomOffset: z.number().int().min(0).max(200).default(20),
  label: z.string().trim().max(20).optional(),
});

export const HeaderSchema = z.object({
  logoUrl: assetUrl.optional(),
  title: z.string().trim().min(1).max(40).default("Assistant"),
  subtitle: z.string().trim().max(60).optional(),
});

export const BrandingSchema = z.object({
  primaryColor: hex.default("#4F46E5"),
  headerBg: hex.optional(), // falls back to primaryColor
  launcher: LauncherSchema.prefault({}),
  header: HeaderSchema.prefault({}),
  mode: z.enum(["light", "dark", "auto"]).default("light"),
  radius: z.enum(["sharp", "rounded"]).default("rounded"),
  welcomeMessage: z.string().trim().max(300).default("Hi! How can I help?"),
  suggestedQuestions: z.array(z.string().trim().min(1).max(80)).max(4).default([]),
  showPoweredBy: z.boolean().default(true),
});

export type Branding = z.infer<typeof BrandingSchema>;
export type BrandingInput = z.input<typeof BrandingSchema>;

export const DEFAULT_BRANDING: Branding = BrandingSchema.parse({});
