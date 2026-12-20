
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const requirements = JSON.parse(
  fs.readFileSync("qa/requirements.json", "utf8")
);

const sorted = [...requirements].sort(
  (a, b) => b.risk - a.risk
);

const results = [];
const executed = new Set();

fs.mkdirSync("qa/evidence", { recursive: true });

console.log("\n================================");
console.log("    RELAY INTELLIGENT QA ENGINE");
console.log("================================\n");

for (const req of sorted) {
  if (executed.has(req.testPattern)) {
    continue;
  }

  executed.add(req.testPattern);

  const related = sorted.filter(
    r => r.testPattern === req.testPattern
  );

  console.log(`\nTesting: ${req.feature}`);
  console.log(`Risk score: ${req.risk}/10`);
  console.log(`Severity: ${req.severity}`);

  const start = Date.now();

  if (fs.existsSync("qa-results.json")) {
    fs.unlinkSync("qa-results.json");
  }

  const execution = spawnSync(
    process.execPath,
    [
      "node_modules/@playwright/test/cli.js",
      "test",
      "-g",
      req.testPattern
    ],
    {
      stdio: "inherit"
    }
  );

  const duration = (Date.now() - start) / 1000;

  const status = execution.error || execution.status === null
    ? "ERROR"
    : execution.status === 0
      ? "PASS"
      : "FAIL";

  let evidence = null;

  if (fs.existsSync("qa-results.json")) {
    evidence = path.join(
      "qa/evidence",
      `${req.id}.json`
    );

    fs.copyFileSync("qa-results.json", evidence);
  }

  results.push({
    requirements: related.map(r => r.id),
    feature: req.feature,
    testPattern: req.testPattern,
    severity: req.severity,
    risk: req.risk,
    status,
    duration,
    evidence
  });

  console.log(`Result: ${status}`);
  console.log(`Duration: ${duration}s`);
}

const summary = {
  timestamp: new Date().toISOString(),
  total: results.length,
  passed: results.filter(r => r.status === "PASS").length,
  failed: results.filter(r => r.status === "FAIL").length,
  errors: results.filter(r => r.status === "ERROR").length,
  results
};

fs.writeFileSync(
  "qa/run-results.json",
  JSON.stringify(summary, null, 2)
);

console.log("\n========== QA SUMMARY ==========");
console.log(`Test groups: ${summary.total}`);
console.log(`Passed: ${summary.passed}`);
console.log(`Failed: ${summary.failed}`);
console.log(`Errors: ${summary.errors}`);
console.log("Results saved to qa/run-results.json");

process.exitCode = summary.failed || summary.errors ? 1 : 0;
