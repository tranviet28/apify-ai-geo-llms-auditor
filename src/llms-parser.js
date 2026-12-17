/**
 * Validates and parses /llms.txt or /llms-full.txt content.
 * Strictly rejects HTML soft-404 fallback pages that many SPAs return with HTTP 200.
 */
export function parseLlmsTxt(body, contentType = "") {
  const raw = String(body || "");
  const trimmed = raw.trim();
  const ct = String(contentType || "").toLowerCase();

  if (!trimmed) {
    return { valid: false, reason: "empty", bytes: 0, title: null, sectionCount: 0, linkCount: 0, estimatedTokens: 0 };
  }

  const looksLikeHtml =
    ct.includes("text/html") ||
    /^<!doctype\s+html/i.test(trimmed) ||
    /^<html[\s>]/i.test(trimmed) ||
    /<head[\s>][\s\S]*?<body[\s>]/i.test(trimmed.slice(0, 2000));

  if (looksLikeHtml) {
    return { valid: false, reason: "html_soft_404", bytes: Buffer.byteLength(raw, "utf8"), title: null, sectionCount: 0, linkCount: 0, estimatedTokens: 0 };
  }

  const lines = trimmed.split(/\r?\n/);
  const h1Match = trimmed.match(/^#\s+(.+)$/m);
  const sectionMatches = trimmed.match(/^##\s+.+$/gm) || [];
  const markdownLinks = trimmed.match(/\[[^\]]+\]\(https?:\/\/[^)\s]+\)/g) || [];
  const rawUrls = trimmed.match(/https?:\/\/[^\s)>"']+/g) || [];
  const bytes = Buffer.byteLength(raw, "utf8");
  const estimatedTokens = Math.max(1, Math.round(trimmed.length / 4));

  // Must look like actual structured markdown or plain documentation text (not random 1-line JSON error)
  const looksLikeJsonError = trimmed.startsWith("{") && /"error"|"statusCode"|"message"/i.test(trimmed) && trimmed.length < 500;
  if (looksLikeJsonError) {
    return { valid: false, reason: "json_error", bytes, title: null, sectionCount: 0, linkCount: 0, estimatedTokens: 0 };
  }

  const valid = Boolean(h1Match || markdownLinks.length > 0 || (lines.length >= 3 && bytes >= 80));
  return {
    valid,
    reason: valid ? "ok" : "unstructured",
    bytes,
    title: h1Match ? h1Match[1].trim().slice(0, 140) : null,
    sectionCount: sectionMatches.length,
    linkCount: Math.max(markdownLinks.length, rawUrls.length),
    estimatedTokens,
  };
}
