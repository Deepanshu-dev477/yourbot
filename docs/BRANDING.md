# Client Branding

Clients customise the chat from **Dashboard → Branding**. Settings are stored per tenant as JSON, validated with zod, and applied at runtime — no code changes and no redeploys.

## 1. What clients can change

| Area | Settings |
| --- | --- |
| Launcher (chat icon) | Preset icon or uploaded icon, button colour, position (left/right), bottom offset, optional label |
| Header | Logo/avatar, bot name, subtitle, header background colour |
| Chat window | Primary colour, light/dark/auto, rounded/sharp corners |
| Content | Welcome message, up to 4 suggested questions |
| Paid plans (later) | Remove "Powered by YourBot", custom font |

## 2. Schema (`packages/theme/src/schema.ts`)

```ts
import { z } from "zod";
const hex = z.string().regex(/^#[0-9a-f]{6}$/i);

export const BrandingSchema = z.object({
  primaryColor: hex.default("#4F46E5"),
  headerBg: hex.optional(),                       // falls back to primaryColor
  launcher: z.object({
    iconType: z.enum(["preset", "custom"]).default("preset"),
    presetIcon: z.enum(["chat", "help", "sparkle", "graduation"]).default("chat"),
    customIconUrl: z.string().url().optional(),
    position: z.enum(["right", "left"]).default("right"),
    bottomOffset: z.number().int().min(0).max(200).default(20),
    label: z.string().max(20).optional(),
  }).default({}),
  header: z.object({
    logoUrl: z.string().url().optional(),
    title: z.string().min(1).max(40).default("Assistant"),
    subtitle: z.string().max(60).optional(),
  }).default({}),
  mode: z.enum(["light", "dark", "auto"]).default("light"),
  radius: z.enum(["sharp", "rounded"]).default("rounded"),
  welcomeMessage: z.string().max(300).default("Hi! How can I help?"),
  suggestedQuestions: z.array(z.string().max(80)).max(4).default([]),
  showPoweredBy: z.boolean().default(true),
});
export type Branding = z.infer<typeof BrandingSchema>;
```

## 3. How branding reaches the widget

1. Client clicks **Publish** → `PUT /api/dashboard/branding` validates and saves and increments `version`. `widget-config` is cached for 60 s (`s-maxage=60`), so live sites update within about a minute; there is no purge step.
2. `widget.js` fetches `GET /api/v1/widget-config?key=…` and draws the launcher (icon, colour, position) **before** any iframe loads.
3. The `/embed` page maps branding to CSS variables; every `ui` component reads only these variables.

```ts
export function brandingToCssVars(b: Branding) {
  const header = b.headerBg ?? b.primaryColor;
  return {
    "--yb-brand": b.primaryColor,
    "--yb-brand-fg": readableTextColor(b.primaryColor),
    "--yb-header-bg": header,
    "--yb-header-fg": readableTextColor(header),
    "--yb-radius": b.radius === "rounded" ? "16px" : "4px",
  };
}
```

## 4. Contrast rule

```ts
// WCAG relative luminance → choose black or white text
export function readableTextColor(hex: string) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return L > 0.179 ? "#111111" : "#FFFFFF";
}
```

The dashboard warns when the contrast ratio between the chosen colour and its text is below 4.5:1.

## 5. Uploads (logo and launcher icon)

| Rule | Value |
| --- | --- |
| Types | PNG, WebP, SVG |
| Max size | 200 KB |
| Processing | Every upload is re-encoded to PNG with `sharp`: 128×128 (icon), ≤ 256 px tall (logo); metadata stripped |
| SVG | Rasterised to PNG (scripts and event handlers can't survive). SVGs with `<!DOCTYPE>`/`<!ENTITY>` or links to other files are refused |
| Storage | Object storage under `tenants/<id>/branding/<kind>-<random>.png`, served by `/assets/…` (immutable, 1-year cache) |
| Never | Hot-link a client-supplied external URL — `PUT /api/dashboard/branding` rejects any image URL that isn't the tenant's own asset |

## 6. Mobile rules for branded elements

- Header height fixed at 56 px; logo max 32×32; long names truncate with "…".
- Close button always visible, min 44×44 px, uses `--yb-header-fg`.
- Launcher 56 px (desktop) / 52 px (phone), respects `bottomOffset` + safe-area inset.
- Label next to the launcher shows on screens ≥ 640 px only.

## 7. Dashboard Branding page

- Left: form (colour pickers, icon picker/upload, logo upload, text fields).
- Right: live preview using the real `ChatLauncher` and `ChatWindow`, phone/desktop toggle.
- Buttons: **Reset to default**, **Publish**. Unsaved changes show a banner.

## 8. Fallbacks

If the config request fails, the loader uses built-in defaults so the launcher still appears. Broken image URLs fall back to the preset icon and to initials for the logo.
