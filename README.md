# AI Search / GEO & `llms.txt` Readiness Auditor

Audit any list of websites for **Generative Engine Optimization (GEO)** and AI Search visibility across ChatGPT Search, Claude, Perplexity, and Google AI Overviews — in pure fast HTTP without heavy headless browsers or expensive proxies.

## What This Actor Checks

1. **`/llms.txt` & `/llms-full.txt` Verification**: Detects real Markdown LLM manifests while automatically rejecting SPA soft-404 HTML fallback pages, measuring link count, section count, and token footprint.
2. **AI Crawler `robots.txt` Matrix (RFC 9309)**: Evaluates exact `ALLOWED` / `PARTIAL` / `BLOCKED` status for 11 major AI crawlers: `GPTBot`, `OAI-SearchBot`, `ChatGPT-User`, `ClaudeBot`, `Claude-Web`, `PerplexityBot`, `Google-Extended`, `CCBot`, `Applebot-Extended`, `Bytespider`, and `Meta-ExternalAgent`.
3. **Structured Data (JSON-LD Schema.org)**: Parses nested JSON-LD & `@graph` blocks to inventory entity types (`Organization`, `SoftwareApplication`, `Product`, `FAQPage`, `Article`, etc.).
4. **SSR Content & AI Opt-Out Detection**: Verifies whether real copy renders without JavaScript (`ssrReady`), checks `wordCount`, `estimatedTokens`, `textToHtmlRatio`, `<h1>/<h2>` structure, canonical/OpenGraph tags, XML sitemap validity, and `noindex`/`noai` directives.
5. **Deterministic 0–100 GEO Score & Recommendations**: Assigns a clear `0–100` score (`A+` to `F`), strengths, and prioritized fixes ready for SEO agencies, SaaS growth teams, and AI Agents / MCP workflows.

## Fair Pay-Per-Event Billing

Designed for **Pay-Per-Event** monetization (`site-audited`): you are only billed when a domain is successfully audited (`status === "ok"`). Unreachable hosts or invalid/blocked addresses are logged and never charged.

## Example Output Item

```json
{
  "domain": "anthropic.com",
  "geoScore": 84,
  "grade": "A",
  "hasLlmsTxt": true,
  "hasLlmsFullTxt": false,
  "aiBotsAllowedCount": 11,
  "aiBotsBlockedCount": 0,
  "schemaTypes": ["Organization", "WebSite"],
  "wordCount": 1240,
  "ssrReady": true,
  "recommendations": [
    "Add JSON-LD FAQPage or SoftwareApplication markup..."
  ],
  "status": "ok"
}
```

## Quick Local Verification

```bash
npm test
node src/cli.js --domains apify.com,stripe.com,anthropic.com
```
