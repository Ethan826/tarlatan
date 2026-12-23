import { lstatSync, readFileSync, realpathSync } from "node:fs"
import { join } from "node:path"
import { isDeepStrictEqual } from "node:util"
import { digest } from "./bundle.verify.js"

/** @typedef {import("./recursion.records.js").Approval} Approval */
/** @typedef {import("./recursion.records.js").FileDigest} FileDigest */
/** @typedef {import("./recursion.graph.js").Span} Span */
/** @typedef {{root: string, records: Approval[]}} Inputs */
/** @typedef {{findings: {file: string, category: string, reason: string,
 * site: Span}[], approved: ReturnType<typeof summary>[],
 * approvalCount: number}} Report */

export const authorityNotice = "Agreement with the external manifest " +
  "selected by the owner's command. Host isolation is required to protect " +
  "that manifest from a process with write access. " +
  "Proof and limits require owner review."

/** @param {Report} report @param {Approval} record
 * @param {string} category @param {string} reason */
const recordFinding = (report, record, category, reason) => {
  report.findings.push({ file: record.file, category, reason,
    site: record.members[0] })
}

/** @param {Inputs} inputs @param {Report} report @param {string} file
 * @param {import("./recursion.validation.js").Options} options */
export const matchMirror = (inputs, report, file, options) => {
  if (isDeepStrictEqual(options.boundedRecursions, inputs.records)) return true
  report.findings.push({ file, category: "mirror-mismatch",
    reason: "effective mirror differs from external manifest",
    site: { start: 0, end: 0 } })
  return false
}

/** @param {string} root @param {string} file */
const physicalDigest = (root, file) => {
  let path = root
  for (const segment of file.split("/")) {
    path = join(path, segment)
    if (lstatSync(path).isSymbolicLink()) throw new Error("symlink")
  }
  if (!lstatSync(path).isFile() || realpathSync(path) !== path) {
    throw new Error("nonregular file")
  }
  return digest(readFileSync(path))
}

/** @param {string} root @param {FileDigest} entry */
const exactDigest = (root, entry) => {
  try {
    return physicalDigest(root, entry.file) === entry.sha256
  } catch {
    return false
  }
}

/** @param {Inputs} inputs @param {Report} report @param {Approval} record */
const verifyProof = (inputs, report, record) => {
  let valid = exactDigest(inputs.root, record)
  if (!valid) {
    recordFinding(report, record, "stale-record", "physical source hash")
  }
  for (const dependency of record.invariantFiles) {
    if (exactDigest(inputs.root, dependency)) continue
    recordFinding(report, record, "stale-invariant-file", dependency.file)
    valid = false
  }
  return valid
}

/** @param {Approval} record */
const summary = record => ({
  file: record.file, members: record.members, maxDepth: record.maxDepth,
  evidence: record.evidence, memberCount: record.members.length,
  recursiveEdgeCount: record.recursiveEdges.length,
  entryEdgeCount: record.entryEdges.length,
})

/** @param {Inputs} inputs @param {Report} report @param {Approval[]} accepted
 * @param {boolean} mirrorMatches */
export const authorize = (inputs, report, accepted, mirrorMatches) => {
  for (const candidate of accepted) {
    const record = inputs.records.find(entry =>
      isDeepStrictEqual(entry, candidate))
    if (!record || !verifyProof(inputs, report, record) || !mirrorMatches) {
      continue
    }
    report.approved.push(summary(record))
    report.approvalCount++
  }
}

/** @param {Inputs} inputs @param {Report} report
 * @param {Set<string>} analyzed */
export const reconcileScope = (inputs, report, analyzed) => {
  for (const record of inputs.records) {
    if (analyzed.has(record.file)) continue
    recordFinding(report, record, "record-not-analyzed",
      "record file was not analyzed")
  }
}

/** @param {Report} report
 * @param {import("./recursion.adapter.js").Inventory} local
 * @param {import("./recursion.adapter.js").Inventory} external */
export const reconcileExternal = (report, local, external) => {
  for (const diagnostic of external.diagnostics) {
    if (local.diagnostics.some(entry => isDeepStrictEqual(entry, diagnostic))) {
      continue
    }
    report.findings.push({ file: external.file, category: diagnostic.category,
      reason: "external manifest reconciliation", site: diagnostic.site })
  }
}
