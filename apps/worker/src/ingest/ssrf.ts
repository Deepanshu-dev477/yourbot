import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import ipaddr from "ipaddr.js";
import { Agent } from "undici";
import { IngestError } from "./types";

const BLOCKED_HOST_SUFFIXES = [".localhost", ".local", ".internal", ".home.arpa", ".lan"];

/** Only globally routable unicast addresses. Private, loopback, link-local (incl. cloud metadata 169.254.169.254), CGNAT, ULA… are refused. */
export function isPublicAddress(ip: string): boolean {
  if (!ipaddr.isValid(ip)) return false;
  let addr = ipaddr.parse(ip);
  if (addr.kind() === "ipv6" && (addr as ipaddr.IPv6).isIPv4MappedAddress()) {
    addr = (addr as ipaddr.IPv6).toIPv4Address();
  }
  return addr.range() === "unicast";
}

/** Static checks on a URL before any network access (SECURITY.md §5, SSRF). */
export function assertSafeUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new IngestError("That is not a valid URL.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new IngestError("Only http and https URLs can be crawled.");
  if (url.username || url.password) throw new IngestError("URLs with credentials are not allowed.");
  if (url.port && !["80", "443"].includes(url.port)) throw new IngestError("Only standard web ports (80, 443) are allowed.");
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || BLOCKED_HOST_SUFFIXES.some((s) => host.endsWith(s)) || !host.includes(".") && !ipaddr.isValid(host)) {
    throw new IngestError("This address is not reachable from the public internet.");
  }
  if (ipaddr.isValid(host) && !isPublicAddress(host)) throw new IngestError("This address is not reachable from the public internet.");
  return url;
}

type LookupCb = (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void;

/** DNS lookup that fails if any resolved address is not public. Used at connect time. */
export function safeLookup(hostname: string, options: { all?: boolean }, cb: LookupCb): void {
  dnsLookup(hostname, { all: true }, (err, addresses) => {
    if (err) return cb(err, []);
    if (!addresses.length || addresses.some((a) => !isPublicAddress(a.address))) {
      const e: NodeJS.ErrnoException = new Error(`Blocked non-public address for ${hostname}`);
      e.code = "EBLOCKED";
      return cb(e, []);
    }
    if (options.all) cb(null, addresses);
    else cb(null, addresses[0]!.address, addresses[0]!.family);
  });
}

/** HTTP agent whose every connection goes through safeLookup (defeats DNS rebinding). */
export const safeAgent = new Agent({
  connect: { lookup: safeLookup as never, timeout: 10_000 },
  headersTimeout: 15_000,
  bodyTimeout: 15_000,
});
