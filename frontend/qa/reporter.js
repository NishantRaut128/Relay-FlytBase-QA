
import fs from "node:fs";

const run = JSON.parse(
  fs.readFileSync("qa/run-results.json", "utf8")
);

const analysis = JSON.parse(
  fs.readFileSync("qa/analysis.json", "utf8")
);

const passRate = run.total
  ? ((run.passed / run.total) * 100).toFixed(1)
  : "N/A";

const duration = run.results.reduce(
  (sum, r) => sum + r.duration, 0
);

let report = `# Relay Intelligent QA Report

Generated: ${new Date().toISOString()}

## Executive Summary

| Metric | Result |
|---|---|
| Test groups | ${run.total} |
| Passed | ${run.passed} |
| Failed | ${run.failed} |
| Execution errors | ${run.errors} |
| Pass rate | ${passRate}% |
| Detected issues | ${analysis.detectedIssues} |
| Execution time | ${duration.toFixed(1)} seconds |

## Release Recommendation

${
  run.failed || run.errors
    ? "HOLD - Investigate failed tests before release."
    : "PASS - All executed test groups passed."
}

## Test Execution Results

| Feature | Risk | Severity | Status | Duration |
|---|---|---|---|---|
`;

for (const result of run.results) {
  report += `| ${result.feature} | ${result.risk}/10 | ${result.severity} | ${result.status} | ${result.duration.toFixed(1)}s |\n`;
}

report += "\n## Detected Issues\n\n";

if (analysis.bugs.length === 0) {
  report += "No issues detected in this execution.\n";
}

for (const bug of analysis.bugs) {
  report += `
### ${bug.id}: ${bug.title}

- **Feature:** ${bug.feature}
- **Severity:** ${bug.severity}
- **Risk:** ${bug.risk}/10
- **Category:** ${bug.category}
- **Status:** ${bug.status}
- **Requirements:** ${bug.relatedRequirements.join(", ")}
- **Probable cause:** ${bug.probableCause}
- **Evidence:** ${bug.evidence || "Unavailable"}
- **Test location:** ${bug.source.file || "Unknown"}:${bug.source.line || "Unknown"}

#### Reproduction Steps

1. Start the FlytBase Docker simulator.
2. Start the Relay backend.
3. Enable the same product configuration used in this run.
4. Open a terminal inside frontend.
5. Execute:

\`\`\`powershell
${bug.reproduction.command}
\`\`\`

#### Observed Failure

\`\`\`text
${bug.error.replaceAll("\`\`\`", "'''")}
\`\`\`

---
`;
}

report += `
## Limitations

- Passing tests do not guarantee a defect-free product.
- Probable causes require developer verification.
- Severity is based on predefined requirement risk.
- Diagnosis is currently rule-based.
- Test-group results do not prove individual requirement coverage.

## Evidence

Raw Playwright reports are available in qa/evidence/.
`;

fs.writeFileSync("qa/QA-REPORT.md", report);

console.log("\n================================");
console.log("     QA REPORT GENERATED");
console.log("================================");
console.log(`Pass rate: ${passRate}%`);
console.log(`Detected issues: ${analysis.detectedIssues}`);
console.log("Report: qa/QA-REPORT.md");
