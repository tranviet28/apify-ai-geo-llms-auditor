function collectSchemaTypes(node, out) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) collectSchemaTypes(item, out);
    return;
  }
  const t = node["@type"];
  if (typeof t === "string" && t.trim()) out.add(t.trim());
  else if (Array.isArray(t)) {
    for (const item of t) {
      if (typeof item === "string" && item.trim()) out.add(item.trim());
    }
  }
  if (Array.isArray(node["@graph"])) {
    collectSchemaTypes(node["@graph"], out);
  }
  for (const key of ["mainEntity", "publisher", "author", "about", "itemListElement"]) {
    if (node[key]) collectSchemaTypes(node[key], out);
  }
}

function decodeBasicEntities(text) {
  return text
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

function extractMetaContent(html, attrName, attrVal) {
  const re = new RegExp(
    `<meta[^>]*\\b${attrName}\\s*=\\s*["']${attrVal}["'][^>]*\\bcontent\\s*=\\s*["']([^"']+)["']|<meta[^>]*\\bcontent\\s*=\\s*["']([^"']+)["'][^>]*\\b${attrName}\\s*=\\s*["']${attrVal}["']`,
    "i",
  );
  const m = html.match(re);
  return m ? decodeBasicEntities((m[1] || m[2] || "").trim()) : null;
}

/**
 * Extracts GEO / AI-Search signals from homepage HTML and HTTP response headers.
 */
export function analyzeHomepageHtml(htmlInput, xRobotsTagHeader = "") {
  const html = String(htmlInput || "");
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeBasicEntities(titleMatch[1].replace(/\s+/g, " ").trim()).slice(0, 180) : null;
  const metaDescription = extractMetaContent(html, "name", "description");
  const ogTitle = extractMetaContent(html, "property", "og:title");
  const ogDescription = extractMetaContent(html, "property", "og:description");
  const metaRobots = extractMetaContent(html, "name", "robots") || "";

  const canonicalMatch = html.match(/<link[^>]*rel\s*=\s*["']canonical["'][^>]*href\s*=\s*["']([^"']+)["']/i);
  const canonicalUrl = canonicalMatch ? canonicalMatch[1].trim() : null;

  const combinedDirectives = `${metaRobots} ${xRobotsTagHeader || ""}`.toLowerCase();
  const hasNoIndex = /\bnoindex\b/.test(combinedDirectives);
  const hasNoAi = /\bnoai\b|\bnoimageai\b/.test(combinedDirectives);

  // Extract JSON-LD Schema.org blocks
  const schemaSet = new Set();
  let jsonLdBlockCount = 0;
  const ldRe = /<script[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let ldMatch;
  while ((ldMatch = ldRe.exec(html)) !== null) {
    jsonLdBlockCount += 1;
    try {
      const parsed = JSON.parse(ldMatch[1].trim());
      collectSchemaTypes(parsed, schemaSet);
    } catch {
      // Ignore malformed JSON-LD block while still tracking block presence
    }
  }

  // Heading structure
  const h1Matches = html.match(/<h1\b[^>]*>[\s\S]*?<\/h1>/gi) || [];
  const h2Matches = html.match(/<h2\b[^>]*>[\s\S]*?<\/h2>/gi) || [];

  // Strip script/style/noscript/svg for clean visible text metrics
  const cleanText = decodeBasicEntities(
    html
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, " ")
      .replace(/></g, "> <")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim(),
  );

  const words = cleanText ? cleanText.split(/\s+/).filter((w) => w.length > 0) : [];
  const wordCount = words.length;
  const estimatedTokens = Math.round(cleanText.length / 4);
  const htmlBytes = Buffer.byteLength(html, "utf8");
  const textToHtmlRatio = htmlBytes > 0 ? Number(((cleanText.length / htmlBytes) * 100).toFixed(2)) : 0;

  // Detect empty SPA shell vs server-side rendered content
  const ssrReady = wordCount >= 80 && !(/enable javascript to run this app/i.test(cleanText) && wordCount < 60);

  return {
    title,
    metaDescription: metaDescription ? metaDescription.slice(0, 300) : null,
    hasOpenGraph: Boolean(ogTitle || ogDescription),
    canonicalUrl,
    hasNoIndex,
    hasNoAi,
    jsonLdBlockCount,
    schemaTypes: [...schemaSet].sort(),
    h1Count: h1Matches.length,
    h2Count: h2Matches.length,
    wordCount,
    estimatedTokens,
    htmlBytes,
    textToHtmlRatio,
    ssrReady,
  };
}
