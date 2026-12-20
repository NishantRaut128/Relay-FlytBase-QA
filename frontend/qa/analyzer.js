
import fs from "node:fs";

const run = JSON.parse(
  fs.readFileSync("qa/run-results.json", "utf8")
);

const bugs = [];


function diagnose(message, feature) {
  const msg = message.toLowerCase();
  const context = feature.toLowerCase();

  if (
    context.includes("telemetry") ||
    msg.includes("expected pattern: /telemetry")
  ) {
    return {
      category: "Telemetry",
      probableCause:
        "Telemetry freshness or connection-state classification is incorrect"
    };
  }

  if (
    context.includes("video") ||
    msg.includes("reconnecting")
  ) {
    return {
      category: "Video streaming",
      probableCause:
        "Stream isolation or automatic recovery mechanism failed"
    };
  }

  if (
    context.includes("offline") ||
    msg.includes("outbox")
  ) {
    return {
      category: "Offline synchronization",
      probableCause:
        "Offline queue, duplicate prevention or bandwidth handling failed"
    };
  }

  if (
    context.includes("map") &&
    msg.includes("expected: true") &&
    msg.includes("received: false")
  ) {
    return {
      category: "Map stability",
      probableCause:
        "Map marker may have been recreated during state updates"
    };
  }

  if (
    msg.includes("wcag") ||
    msg.includes("contrast") ||
    msg.includes("aria")
  ) {
    return {
      category: "Accessibility",
      probableCause:
        "Interface violates an accessibility assertion"
    };
  }

  if (
    msg.includes("timeout") ||
    msg.includes("timed out")
  ) {
    return {
      category: "Timeout",
      probableCause:
        "Expected application state was not reached in time"
    };
  }

  return {
    category: feature,
    probableCause:
      "Expected and actual application behaviour differ"
  };
}


function extractFailures(suites, failures = []) {
  for (const suite of suites || []) {
    for (const spec of suite.specs || []) {
      for (const test of spec.tests || []) {
        if (test.status !== "unexpected") continue;

        const attempts = test.results || [];
        const result = attempts[attempts.length - 1];

        if (!result) continue;

        const message =
          result.error?.message ||
          result.errors?.map(e => e.message).join("\n") ||
          "Unknown failure";

        failures.push({
          title: spec.title,
          file: spec.file,
          line: spec.line,
          message,
          attachments: result.attachments || []
        });
      }
    }

    extractFailures(suite.suites, failures);
  }

  return failures;
}

for (const group of run.results) {
  if (group.status === "PASS") continue;

  let failures = [];

  if (group.evidence && fs.existsSync(group.evidence)) {
    const report = JSON.parse(
      fs.readFileSync(group.evidence, "utf8")
    );

    failures = extractFailures(report.suites);
  }

  if (failures.length === 0) {
    failures.push({
      title: group.feature,
      message: "No individual test failure was extracted",
      attachments: []
    });
  }

  for (const failure of failures) {
    const diagnosis = diagnose(
      failure.message,
      group.feature
    );

    bugs.push({
      id: `BUG-${String(bugs.length + 1).padStart(3, "0")}`,
      title: failure.title,
      feature: group.feature,
      relatedRequirements: group.requirements,
      severity: group.severity,
      risk: group.risk,
      category: diagnosis.category,
      probableCause: diagnosis.probableCause,
      status: "Needs investigation",
      error: failure.message,
      source: {
        file: failure.file,
        line: failure.line
      },
      reproduction: {
        prerequisites: [
          "Start FlytBase Docker simulator",
          "Start Relay backend",
          "Open terminal inside frontend"
        ],
        command: `npx playwright test -g "${group.testPattern}"`
      },
      evidence: group.evidence,
      attachments: failure.attachments
    });
  }
}

const analysis = {
  timestamp: new Date().toISOString(),
  totalGroups: run.total,
  passedGroups: run.passed,
  failedGroups: run.failed,
  executionErrors: run.errors,
  detectedIssues: bugs.length,
  bugs
};

fs.writeFileSync(
  "qa/analysis.json",
  JSON.stringify(analysis, null, 2)
);

console.log("\n====== QA FAILURE ANALYSIS ======");
console.log(`Test groups: ${run.total}`);
console.log(`Passed: ${run.passed}`);
console.log(`Detected issues: ${bugs.length}`);

for (const bug of bugs) {
  console.log(`\n${bug.id}: ${bug.title}`);
  console.log(`Severity: ${bug.severity}`);
  console.log(`Category: ${bug.category}`);
  console.log(`Probable cause: ${bug.probableCause}`);
  console.log(`Reproduce: ${bug.reproduction.command}`);
}

console.log("\nAnalysis saved to qa/analysis.json");
