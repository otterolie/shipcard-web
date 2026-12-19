import dns from "node:dns/promises";
import net from "node:net";

const MAX_REDIRECTS = 5;
const MAX_URL_LENGTH = 2048;

export class UnsafeUrlError extends Error {
  constructor(message) {
    super(message);
    this.name = "UnsafeUrlError";
  }
}

/** Normalize user input into a safe public http(s) URL, rejecting credentials and non-web ports. */
export function normalizeTargetUrl(raw) {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) {
    throw new UnsafeUrlError("Enter a website URL to check (for example https://stripe.com).");
  }
  if (trimmed.length > MAX_URL_LENGTH) {
    throw new UnsafeUrlError("URL is too long.");
  }

  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed;
  try {
    parsed = new URL(withScheme);
  } catch {
    throw new UnsafeUrlError(`"${trimmed}" is not a valid URL.`);
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new UnsafeUrlError("Only http:// and https:// URLs are supported.");
  }
  if (parsed.username || parsed.password) {
    throw new UnsafeUrlError("URLs with embedded credentials are not allowed.");
  }
  if (parsed.port && parsed.port !== "80" && parsed.port !== "443") {
    throw new UnsafeUrlError("Only standard web ports (80 and 443) are allowed.");
  }
  if (!parsed.hostname || !parsed.hostname.includes(".")) {
    throw new UnsafeUrlError("Enter a public domain name (for example example.com).");
  }
  if (isBlockedHostname(parsed.hostname)) {
    throw new UnsafeUrlError("Private or local hostnames cannot be audited from the web checker.");
  }

  parsed.hash = "";
  return parsed.toString();
}

export function isBlockedHostname(hostname) {
  const host = hostname.toLowerCase().replace(/\.+$/, "");
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".arpa") ||
    host === "metadata.google.internal" ||
    host === "metadata"
  ) {
    return true;
  }
  if (net.isIP(host)) {
    return isPrivateIp(host);
  }
  return false;
}

/** Return true for loopback, RFC1918, CGNAT, link-local, cloud metadata, and ULA addresses. */
export function isPrivateIp(ip) {
  const clean = ip.toLowerCase().replace(/^\[|\]$/g, "");
  const version = net.isIP(clean);

  if (version === 4) {
    const parts = clean.split(".").map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
    if (a === 169 && b === 254) return true; // link-local & cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 0 && parts[2] === 0) return true;
    if (a === 192 && b === 0 && parts[2] === 2) return true;
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true; // multicast & reserved
    return false;
  }

  if (version === 6) {
    if (clean === "::" || clean === "::1") return true;
    if (clean.startsWith("::ffff:")) {
      const mapped = clean.slice("::ffff:".length);
      if (net.isIP(mapped) === 4) return isPrivateIp(mapped);
    }
    const firstHextet = parseInt(clean.split(":")[0] || "0", 16);
    if ((firstHextet & 0xfe00) === 0xfc00) return true; // fc00::/7 ULA
    if ((firstHextet & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
    if ((firstHextet & 0xff00) === 0xff00) return true; // ff00::/8 multicast
    return false;
  }

  return true;
}

/** Resolve DNS and ensure every address returned for `hostname` is publicly routable. */
export async function assertPublicHost(hostname, lookupImpl = dns.lookup) {
  if (isBlockedHostname(hostname)) {
    throw new UnsafeUrlError(`Blocked private or local host: ${hostname}`);
  }
  if (net.isIP(hostname)) {
    if (isPrivateIp(hostname)) {
      throw new UnsafeUrlError(`Blocked private IP address: ${hostname}`);
    }
    return;
  }

  let records;
  try {
    records = await lookupImpl(hostname, { all: true, verbatim: true });
  } catch (err) {
    throw new Error(`Could not resolve DNS for ${hostname}`, { cause: err });
  }
  if (!records || records.length === 0) {
    throw new Error(`No DNS records found for ${hostname}`);
  }
  for (const rec of records) {
    if (isPrivateIp(rec.address)) {
      throw new UnsafeUrlError(`Blocked host ${hostname} resolving to private IP`);
    }
  }
}

/**
 * Create a Fetch wrapper that validates DNS against private IP ranges before
 * every request and every redirect hop, preventing SSRF attacks.
 */
export function createSafeFetch(options = {}) {
  const baseFetch = options.fetchImpl ?? fetch;
  const lookupImpl = options.lookupImpl ?? dns.lookup;
  const verifiedHosts = new Set();

  return async function safeFetch(input, init = {}) {
    let currentUrl = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const parsed = new URL(currentUrl);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        throw new UnsafeUrlError(`Blocked non-HTTP protocol: ${parsed.protocol}`);
      }
      if (parsed.port && parsed.port !== "80" && parsed.port !== "443") {
        throw new UnsafeUrlError(`Blocked non-standard port: ${parsed.port}`);
      }
      if (!verifiedHosts.has(parsed.hostname)) {
        await assertPublicHost(parsed.hostname, lookupImpl);
        verifiedHosts.add(parsed.hostname);
      }

      const response = await baseFetch(currentUrl, {
        ...init,
        redirect: "manual",
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location) return response;
        if (hop === MAX_REDIRECTS) {
          throw new Error("Too many redirects (exceeded 5 hops).");
        }
        try {
          await response.body?.cancel();
        } catch {
          // ignore body cancel failures
        }
        currentUrl = new URL(location, currentUrl).toString();
        continue;
      }

      return response;
    }

    throw new Error("Too many redirects.");
  };
}
