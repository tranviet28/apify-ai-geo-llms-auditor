export const AI_CRAWLERS = [
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "ClaudeBot",
  "Claude-Web",
  "PerplexityBot",
  "Google-Extended",
  "CCBot",
  "Applebot-Extended",
  "Bytespider",
  "Meta-ExternalAgent",
];

/**
 * Parses robots.txt into user-agent rule groups and Sitemap URLs.
 */
export function parseRobotsTxt(text) {
  const groups = new Map();
  const sitemaps = [];
  let currentAgents = [];
  let seenRule = false;

  for (const rawLine of String(text || "").split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const colon = line.indexOf(":");
    if (colon <= 0) continue;

    const field = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();

    if (field === "sitemap" && value) {
      if (!sitemaps.includes(value)) sitemaps.push(value);
      continue;
    }

    if (field === "user-agent") {
      if (seenRule) {
        currentAgents = [];
        seenRule = false;
      }
      const ua = value.toLowerCase();
      if (ua) {
        currentAgents.push(ua);
        if (!groups.has(ua)) groups.set(ua, []);
      }
      continue;
    }

    if ((field === "allow" || field === "disallow") && currentAgents.length > 0) {
      seenRule = true;
      for (const ua of currentAgents) {
        groups.get(ua).push({ type: field, path: value });
      }
    }
  }

  return { groups, sitemaps };
}

function evaluateRulesForRoot(rules) {
  if (!rules || rules.length === 0) return "UNSPECIFIED";
  // Evaluate longest-match rule against root path "/"
  let bestAllowLen = -1;
  let bestDisallowLen = -1;
  let hasNonRootDisallow = false;

  for (const r of rules) {
    if (r.type === "disallow" && r.path === "") {
      // Empty Disallow explicitly allows everything
      bestAllowLen = Math.max(bestAllowLen, 0);
      continue;
    }
    const p = r.path;
    const matchesRoot = p === "/" || p === "/*" || p === "/*$";
    if (matchesRoot) {
      const len = p.length;
      if (r.type === "allow") bestAllowLen = Math.max(bestAllowLen, len);
      else bestDisallowLen = Math.max(bestDisallowLen, len);
    } else if (r.type === "disallow" && p.startsWith("/")) {
      hasNonRootDisallow = true;
    }
  }

  if (bestDisallowLen > bestAllowLen) return "BLOCKED";
  if (bestAllowLen >= 0) return "ALLOWED";
  if (hasNonRootDisallow) return "PARTIAL";
  return "ALLOWED";
}

/**
 * Evaluates root crawl permissions for all major AI bots following RFC 9309 group specificity.
 */
export function analyzeAiCrawlerPolicy(robotsText) {
  const { groups, sitemaps } = parseRobotsTxt(robotsText);
  const wildcardRules = groups.get("*") || [];
  const botPolicies = {};
  let allowedCount = 0;
  let blockedCount = 0;
  let partialCount = 0;
  let explicitlyConfiguredBots = 0;

  for (const bot of AI_CRAWLERS) {
    const specificRules = groups.get(bot.toLowerCase());
    let status;
    if (specificRules && specificRules.length > 0) {
      explicitlyConfiguredBots += 1;
      status = evaluateRulesForRoot(specificRules);
    } else if (wildcardRules.length > 0) {
      const wc = evaluateRulesForRoot(wildcardRules);
      status = wc === "UNSPECIFIED" ? "ALLOWED" : wc;
    } else {
      status = "ALLOWED";
    }

    botPolicies[bot] = status;
    if (status === "BLOCKED") blockedCount += 1;
    else if (status === "PARTIAL") partialCount += 1;
    else allowedCount += 1;
  }

  return {
    botPolicies,
    aiBotsAllowedCount: allowedCount,
    aiBotsBlockedCount: blockedCount,
    aiBotsPartialCount: partialCount,
    explicitlyConfiguredBots,
    sitemaps,
  };
}
