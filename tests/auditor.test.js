import assert from "node:assert/strict";
import test from "node:test";
import { normalizeTargetUrl } from "../src/security.js";
import { analyzeAiCrawlerPolicy } from "../src/robots-parser.js";
import { parseLlmsTxt } from "../src/llms-parser.js";
import { analyzeHomepageHtml } from "../src/html-analyzer.js";
import { runGeoAuditPipeline } from "../src/auditor.js";

test("normalizeTargetUrl normalizes public domains and blocks SSRF targets", () => {
  const ok = normalizeTargetUrl("www.Stripe.com");
  assert.equal(ok.domain, "stripe.com");
  assert.equal(ok.origin, "https://www.stripe.com");

  assert.throws(() => normalizeTargetUrl("http://127.0.0.1:8080"), /Blocked/);
  assert.throws(() => normalizeTargetUrl("http://169.254.169.254/latest/meta-data"), /Blocked/);
  assert.throws(() => normalizeTargetUrl("http://localhost/admin"), /Blocked/);
  assert.throws(() => normalizeTargetUrl("file:///etc/passwd"), /Unsupported protocol/);
});

test("analyzeAiCrawlerPolicy enforces RFC 9309 bot specificity vs wildcard", () => {
  const robots = `
User-agent: *
Allow: /

User-agent: GPTBot
Disallow: /

User-agent: ClaudeBot
Disallow: /private/

Sitemap: https://example.com/sitemap.xml
`;
  const res = analyzeAiCrawlerPolicy(robots);
  assert.equal(res.botPolicies.GPTBot, "BLOCKED");
  assert.equal(res.botPolicies.ClaudeBot, "PARTIAL");
  assert.equal(res.botPolicies.PerplexityBot, "ALLOWED");
  assert.equal(res.aiBotsBlockedCount, 1);
  assert.equal(res.aiBotsPartialCount, 1);
  assert.equal(res.sitemaps[0], "https://example.com/sitemap.xml");
});

test("parseLlmsTxt accepts valid markdown and rejects HTML soft-404 catch-all pages", () => {
  const soft404 = parseLlmsTxt("<!doctype html><html><head><title>404</title></head><body>Not found</body></html>", "text/html; charset=utf-8");
  assert.equal(soft404.valid, false);
  assert.equal(soft404.reason, "html_soft_404");

  const valid = parseLlmsTxt(
    "# Acme Cloud\n\n> Fast API infrastructure.\n\n## Docs\n- [Quickstart](https://acme.com/docs)\n- [API](https://acme.com/api)\n- [Pricing](https://acme.com/pricing)\n",
    "text/plain",
  );
  assert.equal(valid.valid, true);
  assert.equal(valid.title, "Acme Cloud");
  assert.equal(valid.sectionCount, 1);
  assert.equal(valid.linkCount, 3);
});

test("analyzeHomepageHtml extracts @graph Schema.org, SSR text, and noai/noindex flags", () => {
  const longBody = "Server side rendered enterprise documentation about AI workflows and API automation. ".repeat(15);
  const html = `<!doctype html>
<html>
<head>
  <title>Acme AI</title>
  <meta name="description" content="Enterprise AI search platform.">
  <meta property="og:title" content="Acme AI">
  <link rel="canonical" href="https://acme.com/">
  <script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "Organization", "name": "Acme" },
      { "@type": ["SoftwareApplication", "Product"], "name": "Acme Cloud" }
    ]
  }
  </script>
</head>
<body>
  <h1>Acme AI Search</h1>
  <h2>Features</h2>
  <h2>Pricing</h2>
  <p>${longBody}</p>
</body>
</html>`;
  const res = analyzeHomepageHtml(html, "noai");
  assert.equal(res.title, "Acme AI");
  assert.equal(res.ssrReady, true);
  assert.equal(res.hasNoAi, true);
  assert.equal(res.hasNoIndex, false);
  assert.deepEqual(res.schemaTypes, ["Organization", "Product", "SoftwareApplication"]);
});

test("runGeoAuditPipeline runs full mock audit, deduplicates, and isolates SSRF inputs", async () => {
  const longCopy = "Comprehensive server rendered product guide for autonomous AI agents and structured web data. ".repeat(15);
  const mockFetch = async (url) => {
    const u = String(url);
    if (u.endsWith("/robots.txt")) {
      return new Response("User-agent: *\nAllow: /\nSitemap: https://goodgeo.example/sitemap.xml\n", { status: 200, headers: { "content-type": "text/plain" } });
    }
    if (u.endsWith("/llms.txt")) {
      return new Response("# GoodGEO\n\n## Core\n- [Docs](https://goodgeo.example/docs)\n- [API](https://goodgeo.example/api)\n- [Blog](https://goodgeo.example/blog)\n## Pricing\n- [Plans](https://goodgeo.example/pricing)\n", { status: 200, headers: { "content-type": "text/plain" } });
    }
    if (u.endsWith("/llms-full.txt")) {
      return new Response("# GoodGEO Full\n\n- [Guide](https://goodgeo.example/guide)\n", { status: 200, headers: { "content-type": "text/plain" } });
    }
    if (u.endsWith("/sitemap.xml")) {
      return new Response('<?xml version="1.0"?><urlset><url><loc>https://goodgeo.example/</loc></url></urlset>', { status: 200, headers: { "content-type": "application/xml" } });
    }
    return new Response(
      `<!doctype html><html><head><title>GoodGEO</title><meta name="description" content="GEO test"><meta property="og:title" content="GoodGEO"><link rel="canonical" href="https://goodgeo.example/"><script type="application/ld+json">{"@type":"Organization","name":"GoodGEO"}</script></head><body><h1>GoodGEO</h1><h2>Overview</h2><h2>Docs</h2><p>${longCopy}</p></body></html>`,
      { status: 200, headers: { "content-type": "text/html" } },
    );
  };

  const results = await runGeoAuditPipeline({
    domains: ["goodgeo.example", "https://www.goodgeo.example/", "http://127.0.0.1/internal"],
    fetchImpl: mockFetch,
  });

  assert.equal(results.length, 2);
  const ok = results.find((r) => r.status === "ok");
  const err = results.find((r) => r.status === "error");
  assert.ok(ok);
  assert.equal(ok.geoScore, 100);
  assert.equal(ok.grade, "A+");
  assert.equal(ok.hasLlmsTxt, true);
  assert.equal(ok.hasLlmsFullTxt, true);
  assert.equal(ok.sitemapFound, true);
  assert.ok(err);
  assert.match(err.error, /Blocked/);
});
