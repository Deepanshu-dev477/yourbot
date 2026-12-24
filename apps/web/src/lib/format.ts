/** Dashboard dates are shown in India time: the pilot clients are colleges in India. */
const TZ = "Asia/Kolkata";

export function formatWhen(d: Date) {
  return d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: TZ });
}

export function formatDay(isoDay: string) {
  return new Date(`${isoDay}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
}

export const formatNumber = (n: number) => n.toLocaleString("en-IN");
