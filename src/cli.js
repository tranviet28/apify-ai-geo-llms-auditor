import { runGeoAuditPipeline } from "./auditor.js";

const args = process.argv.slice(2);
const domainsArgIdx = args.indexOf("--domains");
const domains =
  domainsArgIdx >= 0 && args[domainsArgIdx + 1]
    ? args[domainsArgIdx + 1].split(",").map((s) => s.trim()).filter(Boolean)
    : ["apify.com", "stripe.com", "anthropic.com"];

const results = await runGeoAuditPipeline({ domains });
for (const r of results) {
  if (r.status === "ok") {
    console.log(
      `[OK] ${r.domain} | GEO=${r.geoScore}/100 (${r.grade}) | llms.txt=${r.hasLlmsTxt} | llms-full=${r.hasLlmsFullTxt} | AI Bots=${r.aiBotsAllowedCount} allow / ${r.aiBotsPartialCount} partial / ${r.aiBotsBlockedCount} block | Schemas=[${r.schemaTypes.join(",")}] | Words=${r.wordCount}`,
    );
  } else {
    console.log(`[ERR] ${r.input} -> ${r.error}`);
  }
}
