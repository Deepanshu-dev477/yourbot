import type { PRESET_ICONS } from "./schema";

/**
 * Launcher preset icons as SVG path data (24×24 viewBox, stroke 2, round caps/joins).
 * Shared by the React components and the dependency-free widget.js loader.
 */
export const PRESET_ICON_PATHS: Record<(typeof PRESET_ICONS)[number], string[]> = {
  chat: ["M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"],
  help: ["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z", "M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3", "M12 17h.01"],
  sparkle: [
    "M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z",
    "M19 15l.7 1.8 1.8.7-1.8.7L19 20l-.7-1.8-1.8-.7 1.8-.7z",
  ],
  graduation: ["M22 9L12 4 2 9l10 5 10-5z", "M6 11v5c3 2 9 2 12 0v-5", "M22 9v6"],
};

export const CLOSE_ICON_PATHS = ["M18 6L6 18", "M6 6l12 12"];
