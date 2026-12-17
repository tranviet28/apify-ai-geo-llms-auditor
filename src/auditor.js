import { normalizeTargetUrl } from "./security.js";
import { analyzeAiCrawlerPolicy } from "./robots-parser.js";
import { parseLlmsTxt } from "./llms-parser.js";
import { analyzeHomepageHtml } from "./html-analyzer.js";
import { computeGeoScore } from "./scorer.js";

const UA = "Mozilla/5.0 (compatible; ApifyGeoLlmsAuditor/1.0; +https://apify.com)";

async function safeFetchText(url, { fetchImpl = fetch, timeoutMs = 12000, maxBytes = 600_000 } = {}) {
  try {
    const res = await fetchImpl(url, {
      redirect: "follow",
      headers: {
        "User-Agent": UA,
        Accept: "text/html,text/plain,application/xml;q=0.9,*/*;q=0.8",
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    const contentType = res.headers.get("content-type") || "";
    const xRobotsTag = res.headers.get("x-robots-tag") || "";
    let text = "";
    if (res.ok) {
      const raw = await res.text();
      text = raw.length > maxBytes ? raw.slice(0, maxBytes) : raw;
    }
    return { ok: res.ok, status: res.status, finalUrl: res.url || url, contentType, xRobotsTag, text, error: null };
  } catch (err) {
    return { ok: false, status: 0, finalUrl: url, contentType: "", xRobotsTag: "", text: "", error: err.message };
  }
}

export async function auditSingleDomain(rawDomain, opts = {}) {
  const { checkLlmsFull = true, checkSitemap = true, fetchImpl = fetch, timeoutMs = 12000 } = opts;
  const startedAt = Date.now();

  let normalized;
  try {
    normalized = normalizeTargetUrl(rawDomain);
  } catch (err) {
    return {
      input: String(rawDomain || ""),
      domain: null,
      status: "error",
      error: err.message,
      auditedAt: new Date().toISOString(),
    };
  }

  const { domain, origin, targetUrl } = normalized;

  const [homeRes, robotsRes, llmsRes, llmsFullRes] = await Promise.all([
    safeFetchText(targetUrl, { fetchImpl, timeoutMs }),
    safeFetchText(`${origin}/robots.txt`, { fetchImpl, timeoutMs, maxBytes: 200_000 }),
    safeFetchText(`${origin}/llms.txt`, { fetchImpl, timeoutMs, maxBytes: 300_000 }),
    checkLlmsFull
      ? safeFetchText(`${origin}/llms-full.txt`, { fetchImpl, timeoutMs, maxBytes: 300_000 })
      : Promise.resolve({ ok: false, status: 0, text: "", contentType: "" }),
  ]);

  if (!homeRes.ok && !robotsRes.ok && !llmsRes.ok) {
    return {
      input: String(rawDomain || ""),
      domain,
      targetUrl,
      status: "error",
      error: homeRes.error || `HTTP ${homeRes.status} fetching homepage`,
      auditedAt: new Date().toISOString(),
    };
  }

  const robotsFound = robotsRes.ok && !/^<!doctype\s+html|^<html/i.test(robotsRes.text.trim());
  const robotsAnalysis = analyzeAiCrawlerPolicy(robotsFound ? robotsRes.text : "");
  const llmsParsed = llmsRes.ok ? parseLlmsTxt(llmsRes.text, llmsRes.contentType) : { valid: false, reason: `http_${llmsRes.status}`, bytes: 0, title: null, sectionCount: 0, linkCount: 0, estimatedTokens: 0 };
  const llmsFullParsed = llmsFullRes.ok ? parseLlmsTxt(llmsFullRes.text, llmsFullRes.contentType) : { valid: false, reason: checkLlmsFull ? `http_${llmsFullRes.status}` : "skipped", bytes: 0, title: null, sectionCount: 0, linkCount: 0, estimatedTokens: 0 };
  const htmlAnalysis = analyzeHomepageHtml(homeRes.text, homeRes.xRobotsTag);

  let sitemapUrl = robotsAnalysis.sitemaps[0] || `${origin}/sitemap.xml`;
  let sitemapOk = false;
  if (checkSitemap) {
    try {
      normalizeTargetUrl(sitemapUrl);
      const smRes = await safeFetchText(sitemapUrl, { fetchImpl, timeoutMs: Math.min(timeoutMs, 8000), maxBytes: 100_000 });
      sitemapOk = smRes.ok && /<urlset|<sitemapindex/i.test(smRes.text.slice(0, 2000));
    } catch {
      sitemapOk = false;
    }
  }

  const scored = computeGeoScore({
    llms: llmsParsed,
    llmsFull: llmsFullParsed,
    robots: { ...robotsAnalysis, found: robotsFound },
    sitemapOk,
    html: htmlAnalysis,
  });

  return {
    input: String(rawDomain || ""),
    domain,
    finalUrl: homeRes.finalUrl,
    httpStatus: homeRes.status,
    geoScore: scored.geoScore,
    grade: scored.grade,
    hasLlmsTxt: llmsParsed.valid,
    llmsTxtUrl: llmsParsed.valid ? `${origin}/llms.txt` : null,
    llmsTxtTitle: llmsParsed.title,
    llmsTxtLinks: llmsParsed.linkCount,
    llmsTxtTokens: llmsParsed.estimatedTokens,
    hasLlmsFullTxt: llmsFullParsed.valid,
    llmsFullTxtUrl: llmsFullParsed.valid ? `${origin}/llms-full.txt` : null,
    robotsTxtFound: robotsFound,
    aiBotsAllowedCount: robotsAnalysis.aiBotsAllowedCount,
    aiBotsBlockedCount: robotsAnalysis.aiBotsBlockedCount,
    aiBotsPartialCount: robotsAnalysis.aiBotsPartialCount,
    botPolicies: robotsAnalysis.botPolicies,
    sitemapFound: sitemapOk,
    sitemapUrl: sitemapOk ? sitemapUrl : null,
    title: htmlAnalysis.title,
    metaDescription: htmlAnalysis.metaDescription,
    canonicalUrl: htmlAnalysis.canonicalUrl,
    hasOpenGraph: htmlAnalysis.hasOpenGraph,
    hasNoIndex: htmlAnalysis.hasNoIndex,
    hasNoAi: htmlAnalysis.hasNoAi,
    schemaTypes: htmlAnalysis.schemaTypes,
    h1Count: htmlAnalysis.h1Count,
    h2Count: htmlAnalysis.h2Count,
    wordCount: htmlAnalysis.wordCount,
    estimatedTokens: htmlAnalysis.estimatedTokens,
    textToHtmlRatio: htmlAnalysis.textToHtmlRatio,
    ssrReady: htmlAnalysis.ssrReady,
    strengths: scored.strengths,
    recommendations: scored.recommendations,
    durationMs: Date.now() - startedAt,
    status: "ok",
    auditedAt: new Date().toISOString(),
  };
}

export async function runGeoAuditPipeline(options = {}) {
  const {
    domains = ["apify.com", "stripe.com", "anthropic.com"],
    checkLlmsFull = true,
    checkSitemap = true,
    maxConcurrency = 5,
    requestTimeoutMs = 12000,
    fetchImpl = fetch,
    onResult = null,
  } = options;

  const uniqueInputs = [];
  const seen = new Set();
  for (const raw of Array.isArray(domains) ? domains : []) {
    const key = String(raw || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/+$/, "");
    if (!key || seen.has(key)) continue;
    seen.add(key);
    uniqueInputs.push(raw);
  }

  const concurrency = Math.max(1, Math.min(10, Number(maxConcurrency) || 5));
  const results = [];
  let cursor = 0;

  async function worker() {
    while (cursor < uniqueInputs.length) {
      const idx = cursor++;
      const item = await auditSingleDomain(uniqueInputs[idx], {
        checkLlmsFull,
        checkSitemap,
        fetchImpl,
        timeoutMs: requestTimeoutMs,
      });
      results.push(item);
      if (typeof onResult === "function") {
        await onResult(item);
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, uniqueInputs.length) }, () => worker()));
  return results;
}
