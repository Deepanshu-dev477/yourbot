import { NativeSelect } from "@/components/ui/select";
import { AUDIENCE_LABELS, type Audience } from "./api";

export function AudienceSelect({
  value,
  onChange,
  id,
  label,
  disabled,
}: {
  value: Audience;
  onChange: (a: Audience) => void;
  id: string;
  label?: string;
  disabled?: boolean;
}) {
  return (
    <NativeSelect
      id={id}
      aria-label={label}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value as Audience)}
    >
      {(Object.keys(AUDIENCE_LABELS) as Audience[]).map((a) => (
        <option key={a} value={a}>
          {AUDIENCE_LABELS[a]}
        </option>
      ))}
    </NativeSelect>
  );
}
