#!/usr/bin/env bun
import { verifyBundle } from "./bundle.verify.js"

const report = {
  schemaVersion: 1, ruleId: "rigor/no-unbounded-recursion",
  scanned: [], unscanned: [], files: [], configurations: [], findings: [],
  lintReports: [], toolDetails: [], sources: [],
  bundle: null, outcome: "invalid",
  approved: [], approvalCount: 0, authority: null,
}

try {
  report.bundle = verifyBundle()
  const { parseFlags } = await import("./recursion.validation.js")
  const { auditInputs } = await import("./recursion.audit-files.js")
  const inputs = auditInputs(parseFlags(process.argv.slice(2)))
  const { authorityNotice } = await import("./recursion.authority.js")
  report.authority = authorityNotice
  const { audit } = await import("./recursion.audit-engine.js")
  const exit = await audit(inputs, report)
  report.outcome = exit === 0 ? "pass" : exit === 1 ? "fail" : "invalid"
  process.exitCode = exit
} catch (error) {
  report.findings.push({ file: "", category: "tool-input",
    reason: String(error.message ?? error) })
  process.exitCode = 2
}
console.log(JSON.stringify(report))
