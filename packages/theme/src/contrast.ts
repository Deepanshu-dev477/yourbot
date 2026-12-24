/** WCAG relative luminance of a #RRGGBB colour. */
export function relativeLuminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [
    number,
    number,
    number,
  ];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two colours (1–21). */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** Pick near-black or white text for a background, whichever reads better. */
export function readableTextColor(bg: string): "#111111" | "#FFFFFF" {
  return relativeLuminance(bg) > 0.179 ? "#111111" : "#FFFFFF";
}

/** True when the auto-chosen text colour still fails WCAG AA (4.5:1) on this background. */
export function hasLowContrast(bg: string): boolean {
  return contrastRatio(bg, readableTextColor(bg)) < 4.5;
}
