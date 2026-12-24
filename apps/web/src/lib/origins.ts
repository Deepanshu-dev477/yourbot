/**
 * Exact origin match; `https://*.example.com` entries match any subdomain (not the apex) on the default
 * port only, and `https://*.example.com:8443` on that port only.
 */
export function isOriginAllowed(origin: string, allowed: readonly string[]): boolean {
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  return allowed.some((entry) => {
    if (entry === url.origin) return true;
    const m = /^(https?):\/\/\*\.([^/:]+)(?::(\d+))?$/.exec(entry);
    return !!m && url.protocol === `${m[1]}:` && url.hostname.endsWith(`.${m[2]}`) && url.port === (m[3] ?? "");
  });
}
