import { Actor, log } from "apify";
import { runGeoAuditPipeline } from "./auditor.js";

await Actor.init();

try {
  const input = (await Actor.getInput()) || {};
  const domains =
    Array.isArray(input.domains) && input.domains.length > 0
      ? input.domains
      : ["apify.com", "stripe.com", "anthropic.com"];

  log.info("Starting AI Search / GEO & llms.txt Readiness Auditor", {
    domainCount: domains.length,
    checkLlmsFull: input.checkLlmsFull !== false,
    checkSitemap: input.checkSitemap !== false,
  });

  let okCount = 0;
  let errorCount = 0;
  let llmsFoundCount = 0;
  let scoreSum = 0;

  await runGeoAuditPipeline({
    domains,
    checkLlmsFull: input.checkLlmsFull !== false,
    checkSitemap: input.checkSitemap !== false,
    maxConcurrency: input.maxConcurrency ?? 5,
    requestTimeoutMs: input.requestTimeoutMs ?? 12000,
    onResult: async (record) => {
      if (record.status === "ok") {
        okCount += 1;
        scoreSum += record.geoScore || 0;
        if (record.hasLlmsTxt) llmsFoundCount += 1;
        // Fair Pay-Per-Event billing: charge only for successfully audited sites
        await Actor.pushData(record, "site-audited");
      } else {
        errorCount += 1;
        log.warning("Skipped invalid or unreachable domain (not billed)", {
          input: record.input,
          error: record.error,
        });
      }
    },
  });

  const summary = {
    totalRequested: domains.length,
    auditedSuccessfully: okCount,
    failedOrBlocked: errorCount,
    sitesWithLlmsTxt: llmsFoundCount,
    averageGeoScore: okCount > 0 ? Number((scoreSum / okCount).toFixed(1)) : 0,
    completedAt: new Date().toISOString(),
  };

  await Actor.setValue("SUMMARY", summary);
  log.info("GEO Audit run completed", summary);
} finally {
  await Actor.exit();
}
