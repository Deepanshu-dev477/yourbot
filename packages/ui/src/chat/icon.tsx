import { CLOSE_ICON_PATHS, PRESET_ICON_PATHS, type PRESET_ICONS } from "@yourbot/theme";

export function PathIcon({ paths, className }: { paths: string[]; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={className}
    >
      {paths.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

export const PresetIcon = ({ name, className }: { name: (typeof PRESET_ICONS)[number]; className?: string }) => (
  <PathIcon paths={PRESET_ICON_PATHS[name]} className={className} />
);

export const CloseIcon = ({ className }: { className?: string }) => (
  <PathIcon paths={CLOSE_ICON_PATHS} className={className} />
);

export const SendIcon = ({ className }: { className?: string }) => (
  <PathIcon paths={["M12 19V5", "M5 12l7-7 7 7"]} className={className} />
);

export const StopIcon = ({ className }: { className?: string }) => (
  <PathIcon paths={["M7 7h10v10H7z"]} className={className} />
);

export const ResetIcon = ({ className }: { className?: string }) => (
  <PathIcon paths={["M3 12a9 9 0 1 0 3-6.7L3 8", "M3 3v5h5"]} className={className} />
);

export const DocIcon = ({ className }: { className?: string }) => (
  <PathIcon paths={["M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z", "M14 3v5h5"]} className={className} />
);

export const ThumbUpIcon = ({ className }: { className?: string }) => (
  <PathIcon className={className} paths={["M7 10v11", "M15 5.9L14 10h5.8a2 2 0 0 1 2 2.3l-1.4 7A2 2 0 0 1 18.4 21H7V10l4.6-7.3a1.6 1.6 0 0 1 3 .6z"]} />
);
export const ThumbDownIcon = ({ className }: { className?: string }) => (
  <PathIcon className={className} paths={["M17 14V3", "M9 18.1L10 14H4.2a2 2 0 0 1-2-2.3l1.4-7A2 2 0 0 1 5.6 3H17v11l-4.6 7.3a1.6 1.6 0 0 1-3-.6z"]} />
);
