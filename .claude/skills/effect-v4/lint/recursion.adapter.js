import ts from "typescript"
import { analyze } from "./recursion.analyze.js"
import { ruleId } from "./recursion.model.js"
import { admit } from "./recursion.admission.js"

/** @typedef {ReturnType<typeof analyze>} Inventory */

/** @param {string} file @param {string} category @param {string} reason
 * @returns {Inventory} */
export const failedInventory = (file, category, reason) => ({
  file, nodeCount: 0, edgeCount: 0, cycleCount: 0,
  nodes: [], edges: [], components: [], limits: [],
  diagnostics: [{ ruleId, category, severity: 2,
    site: { start: 0, end: 0 }, line: 1, column: 1, reason }],
})

/** @param {ts.Program | null | undefined} program @param {string} absolute
 * @param {string} file @param {string} text */
export const analyzeInput = (program, absolute, file, text) => {
  if (!program) {
    return failedInventory(file, "missing-program", "missing typed program")
  }
  const source = program.getSourceFile(absolute)
  if (!source) {
    return failedInventory(file, "missing-source", "file absent from program")
  }
  if (source.text !== text) {
    return failedInventory(file, "source-mismatch",
      "compiler and physical source differ")
  }
  if (program.getSyntacticDiagnostics(source).length) {
    return failedInventory(file, "invalid-source",
      "compiler syntactic diagnostics")
  }
  return analyze(program, source, file)
}

/** @param {ts.Program | null | undefined} program @param {string} absolute
 * @param {string} file @param {string} text
 * @param {import("./recursion.records.js").Approval[]} approvals
 * @param {string} sha256
 * @param {import("./recursion.records.js").Approval[]} [manifest] */
export const admitInput = (
  program, absolute, file, text, approvals, sha256, manifest,
) => {
  const inventory = analyzeInput(program, absolute, file, text)
  const source = program?.getSourceFile(absolute)
  const analyzed = !!source && !inventory.diagnostics.some(entry =>
    entry.category !== "unapproved-scc" &&
    entry.category !== "unresolved-supported-target")
  if (!source || !analyzed) return { inventory, accepted: [], analyzed: false }
  const local = admit(inventory, source, approvals, sha256)
  const external = manifest && admit(inventory, source, manifest, sha256)
  return { ...local, analyzed, external }
}
