const HIGH_VALUE_SCHEMAS = new Set([
  "Organization",
  "Corporation",
  "SoftwareApplication",
  "WebApplication",
  "Product",
  "FAQPage",
  "Article",
  "TechArticle",
  "HowTo",
  "WebSite",
  "Service",
  "LocalBusiness",
]);

/**
 * Computes a deterministic 0-100 AI Search / GEO Readiness Score and prioritized recommendations.
 */
export function computeGeoScore({ llms, llmsFull, robots, sitemapOk, html }) {
  let score = 0;
  const strengths = [];
  const recommendations = [];

  // 1. llms.txt & llms-full.txt (30 pts)
  if (llms?.valid) {
    score += 22;
    strengths.push("Valid /llms.txt discovered for LLM ingestion");
    if (llms.linkCount >= 3 || llms.sectionCount >= 2) {
      score += 4;
    }
  } else {
    recommendations.push("Publish a Markdown /llms.txt at site root listing your core docs, pricing, and product summary.");
  }

  if (llmsFull?.valid) {
    score += 4;
    strengths.push("Extended /llms-full.txt available for deep context");
  }

  // 2. AI Crawler Accessibility in robots.txt (25 pts)
  const keySearchBots = ["GPTBot", "OAI-SearchBot", "ClaudeBot", "PerplexityBot", "Google-Extended"];
  const allowedKeyBots = keySearchBots.filter((b) => robots?.botPolicies?.[b] !== "BLOCKED").length;
  score += Math.round((allowedKeyBots / keySearchBots.length) * 20);

  if (allowedKeyBots === keySearchBots.length) {
    strengths.push("All 5 major AI search/training bots permitted in robots.txt");
  } else {
    const blockedNames = keySearchBots.filter((b) => robots?.botPolicies?.[b] === "BLOCKED");
    recommendations.push(`Unblock AI search crawlers (${blockedNames.join(", ")}) in /robots.txt if you want citations in AI answers.`);
  }

  if (robots?.found) {
    score += 5;
  } else {
    recommendations.push("Add a valid /robots.txt declaring sitemap and explicit AI crawler policy.");
  }

  // 3. Structured Data / Schema.org JSON-LD (20 pts)
  const schemaTypes = html?.schemaTypes || [];
  if (schemaTypes.length > 0) {
    score += 12;
    const hasHighVal = schemaTypes.some((t) => HIGH_VALUE_SCHEMAS.has(t));
    if (hasHighVal) {
      score += 8;
      strengths.push(`Rich Schema.org JSON-LD detected (${schemaTypes.slice(0, 4).join(", ")})`);
    } else {
      score += 4;
    }
  } else {
    recommendations.push("Add JSON-LD Schema.org markup (Organization, Product/SoftwareApplication, FAQPage) to improve entity grounding.");
  }

  // 4. SSR Content, Semantic Headings & Discovery Metadata (25 pts)
  if (html?.ssrReady) {
    score += 10;
    strengths.push(`Server-rendered content readable without JS (${html.wordCount} words)`);
  } else {
    recommendations.push("Render primary copy server-side (SSR/SSG) — current HTML exposes too few words for non-JS AI crawlers.");
  }

  if (html?.title && html?.metaDescription) score += 5;
  else recommendations.push("Add concise <title> and <meta name=\"description\"> tags for AI snippet summarization.");

  if (html?.h1Count === 1 && html?.h2Count >= 2) score += 4;
  else recommendations.push("Use exactly one <h1> and structured <h2> sections to help LLMs chunk topics cleanly.");

  if (html?.canonicalUrl && html?.hasOpenGraph) score += 3;
  else recommendations.push("Set <link rel=\"canonical\"> and OpenGraph tags to consolidate entity identity.");

  if (sitemapOk) score += 3;
  else recommendations.push("Expose a valid XML sitemap referenced inside /robots.txt.");

  // Penalties for explicit opt-out headers/meta
  if (html?.hasNoIndex) {
    score -= 25;
    recommendations.unshift("CRITICAL: Homepage carries a noindex directive — search and AI engines will exclude it.");
  }
  if (html?.hasNoAi) {
    score -= 15;
    recommendations.unshift("Homepage sets noai/noimageai meta or header directive.");
  }

  const geoScore = Math.max(0, Math.min(100, Math.round(score)));
  let grade = "F";
  if (geoScore >= 90) grade = "A+";
  else if (geoScore >= 80) grade = "A";
  else if (geoScore >= 70) grade = "B";
  else if (geoScore >= 55) grade = "C";
  else if (geoScore >= 40) grade = "D";

  return {
    geoScore,
    grade,
    strengths,
    recommendations,
  };
}
