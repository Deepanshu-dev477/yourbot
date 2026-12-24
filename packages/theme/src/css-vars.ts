import { readableTextColor } from "./contrast";
import type { Branding } from "./schema";

export type CssVars = Record<`--yb-${string}`, string>;

/** Map tenant branding to the `--yb-*` CSS variables every UI component reads. */
export function brandingToCssVars(b: Branding): CssVars {
  const header = b.headerBg ?? b.primaryColor;
  return {
    "--yb-brand": b.primaryColor,
    "--yb-brand-fg": readableTextColor(b.primaryColor),
    "--yb-header-bg": header,
    "--yb-header-fg": readableTextColor(header),
    "--yb-radius": b.radius === "rounded" ? "16px" : "4px",
  };
}
