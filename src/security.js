import net from "node:net";

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
  "metadata",
  "instance-data",
]);

function isPrivateIp(host) {
  const clean = host.replace(/^\[|\]$/g, "");
  const ipType = net.isIP(clean);
  if (!ipType) return false;
  if (ipType === 4) {
    const parts = clean.split(".").map(Number);
    if (parts[0] === 10 || parts[0] === 127 || parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
    return false;
  }
  const lower = clean.toLowerCase();
  return (
    lower === "::1" ||
    lower === "::" ||
    lower.startsWith("fc") ||
    lower.startsWith("fd") ||
    lower.startsWith("fe80") ||
    lower.startsWith("::ffff:127.") ||
    lower.startsWith("::ffff:10.") ||
    lower.startsWith("::ffff:192.168.") ||
    lower.startsWith("::ffff:169.254.")
  );
}

/**
 * Normalizes a user-supplied domain or URL and rejects SSRF targets.
 * Returns { domain, origin, targetUrl }.
 */
export function normalizeTargetUrl(rawInput) {
  const raw = String(rawInput || "").trim();
  if (!raw) throw new Error("Empty domain or URL");

  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw);
  const withProto = hasScheme ? raw : `https://${raw}`;
  let parsed;
  try {
    parsed = new URL(withProto);
  } catch {
    throw new Error(`Invalid URL: ${raw}`);
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error(`Unsupported protocol: ${parsed.protocol}`);
  }

  const host = parsed.hostname.toLowerCase();
  if (!host || !host.includes(".") || BLOCKED_HOSTNAMES.has(host) || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new Error(`Blocked internal/invalid hostname: ${host}`);
  }
  if (isPrivateIp(host)) {
    throw new Error(`Blocked private/link-local IP: ${host}`);
  }

  const domain = host.replace(/^www\./, "");
  return {
    domain,
    origin: `${parsed.protocol}//${parsed.host}`,
    targetUrl: parsed.href,
  };
}
