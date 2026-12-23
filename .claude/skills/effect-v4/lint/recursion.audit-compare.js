import { join } from "node:path"
import { isDeepStrictEqual } from "node:util"
import { ruleId } from "./recursion.model.js"
import { readSource } from "./recursion.rule.js"
import { relativeFile } from "./recursion.audit-files.js"
import { digest, strictJson } from "./bundle.verify.js"

export const finding = (file, category, reason) => ({ file, category, reason })

const endLocation = (text, end) => {
  const lines = text.slice(0, end).split(/\r\n|[\r\n\u2028\u2029]/u)
  return { endLine: lines.length,
    endColumn: lines[lines.length - 1].length + 1 }
}

const comparisonText = (inputs, report, file, inventory, sourceDigest) => {
  let text = ""
  try {
    text = readSource(join(inputs.root, file))
    if (digest(text) !== sourceDigest) {
      report.findings.push(finding(file, "source-mismatch",
        "source changed during audit"))
    }
  } catch {
    // The invalid-source diagnostic has a zero-length span at the first
    // position. The incomplete inventory already records the decode error.
    if (!inventory.diagnostics.some(entry =>
      entry.category === "invalid-source")) {
      report.findings.push(finding(file, "source-mismatch",
        "source became unreadable during audit"))
    }
  }
  return text
}

const wantedReports = (inventory, text) =>
  inventory.diagnostics.map(diagnostic => ({
    ruleId, severity: 2, line: diagnostic.line, column: diagnostic.column,
    ...endLocation(text, diagnostic.site.end),
    diagnostic,
  }))

const actualReports = messages => messages
  .filter(message => message.ruleId === ruleId)
  .map(message => ({
    ruleId: message.ruleId, severity: message.severity,
    line: message.line, column: message.column,
    endLine: message.endLine, endColumn: message.endColumn,
    diagnostic: strictJson(message.message),
  }))

const compareMessages = (
  inputs, report, file, result, inventory, sourceDigest,
) => {
  if (!inventory) return
  if (result.messages.some(message => message.fatal)) {
    report.findings.push(finding(file, "fatal-parse",
      "ESLint fatal diagnostic"))
    report.toolDetails.push({ file, category: "fatal-parse",
      messages: result.messages.filter(message => message.fatal) })
    return
  }
  const text = comparisonText(inputs, report, file, inventory, sourceDigest)
  try {
    if (isDeepStrictEqual(actualReports(result.messages),
      wantedReports(inventory, text))) return
  } catch (error) {
    report.findings.push(finding(file, "invalid-rule-report",
      String(error.message)))
    return
  }
  report.findings.push(finding(file, "recursion-report-mismatch",
    "independent analysis differs from ESLint"))
}

const analysisIndex = (report, remaining) => {
  const byFile = new Map(
    report.files.map(inventory => [inventory.file, inventory]))
  if (byFile.size !== report.files.length) {
    report.findings.push(finding("", "analysis-inventory",
      "duplicate analysis"))
  }
  for (const file of byFile.keys()) {
    if (!remaining.has(file)) {
      report.findings.push(finding(file, "analysis-inventory",
        "extra analysis"))
    }
  }
  return byFile
}

export const compareResults = (inputs, report, results) => {
  const remaining = new Set(report.scanned)
  const byFile = analysisIndex(report, remaining)
  const digests = new Map(report.sources.map(source =>
    [source.file, source.sha256]))
  for (const result of results) {
    const file = relativeFile(inputs.root, result.filePath)
    if (!remaining.delete(file)) {
      report.findings.push(finding(file, "lint-inventory",
        "extra or duplicate result"))
    }
    compareMessages(inputs, report, file, result,
      byFile.get(file), digests.get(file))
    report.lintReports.push({ file, messages: result.messages })
    if (!byFile.has(file)) {
      report.findings.push(finding(file, "analysis-inventory",
        "missing analysis"))
    }
  }
  for (const file of remaining) {
    report.findings.push(finding(file, "lint-inventory",
      "missing ESLint result"))
  }
}
