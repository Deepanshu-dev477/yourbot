import { describe, expect, it } from "vitest";
import {
  BrandingSchema,
  DEFAULT_BRANDING,
  brandingToCssVars,
  contrastRatio,
  hasLowContrast,
  readableTextColor,
} from "./index";

describe("BrandingSchema", () => {
  it("fills every default from an empty object", () => {
    expect(DEFAULT_BRANDING.primaryColor).toBe("#4F46E5");
    expect(DEFAULT_BRANDING.launcher.position).toBe("right");
    expect(DEFAULT_BRANDING.header.title).toBe("Assistant");
    expect(DEFAULT_BRANDING.suggestedQuestions).toEqual([]);
  });

  it.each([
    [{ primaryColor: "red" }],
    [{ primaryColor: "#12345" }],
    [{ launcher: { bottomOffset: 500 } }],
    [{ suggestedQuestions: ["a", "b", "c", "d", "e"] }],
    [{ header: { logoUrl: "javascript:alert(1)" } }],
    [{ header: { title: "x".repeat(41) } }],
  ])("rejects invalid input %j", (input) => {
    expect(BrandingSchema.safeParse(input).success).toBe(false);
  });
});

describe("contrast", () => {
  it("chooses white on dark and black on light", () => {
    expect(readableTextColor("#000000")).toBe("#FFFFFF");
    expect(readableTextColor("#FFFFFF")).toBe("#111111");
    expect(readableTextColor("#4F46E5")).toBe("#FFFFFF");
  });

  it("computes the WCAG ratio", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 0);
    expect(contrastRatio("#777777", "#777777")).toBeCloseTo(1, 5);
  });

  it("flags mid-tone colours that fail AA", () => {
    expect(hasLowContrast("#000000")).toBe(false);
    expect(hasLowContrast("#767676")).toBe(true);
  });
});

describe("brandingToCssVars", () => {
  it("falls back to the primary colour for the header", () => {
    const vars = brandingToCssVars(BrandingSchema.parse({ primaryColor: "#FACC15", radius: "sharp" }));
    expect(vars["--yb-header-bg"]).toBe("#FACC15");
    expect(vars["--yb-brand-fg"]).toBe("#111111");
    expect(vars["--yb-radius"]).toBe("4px");
  });
});
