import { compareEdge, compareSpan } from "./recursion.graph.js"
import { ruleId } from "./recursion.model.js"

/** @param {unknown} value @returns {value is string} */
export const validPath = value =>
  typeof value === "string" && value.length > 0 &&
  !/[\\*?{}\[\]!\u0000-\u001f\u007f]/u.test(value) &&
  !/[@+]\(/u.test(value) && !/^[A-Za-z]:/u.test(value) &&
  value.split("/").every(segment =>
    segment !== "" && segment !== "." && segment !== "..")

/** @param {unknown} value @returns {value is Record<string, unknown>} */
export const record = value =>
  typeof value === "object" && value !== null && !Array.isArray(value)

/** @param {unknown} value @param {string[]} names */
export const exactKeys = (value, names) =>
  record(value) && Reflect.ownKeys(value).length === names.length &&
  names.every(name => Object.hasOwn(value, name))

/** @typedef {import("./recursion.graph.js").Span} Span */
/** @typedef {import("./recursion.graph.js").Edge} Edge */
/** @typedef {{file: string, sha256: string}} FileDigest */
/** @typedef {FileDigest & {ruleId: string, members: Span[],
 * recursiveEdges: Edge[], entryEdges: Edge[], maxDepth: number,
 * reason: string, invariant: string, decrease: string, evidence: string,
 * invariantFiles: FileDigest[]}} Approval */

/** @param {unknown} value @returns {value is number} */
const offset = value => typeof value === "number" &&
  Number.isSafeInteger(value) && value >= 0

/** @param {unknown} value @returns {value is Span} */
const validSpan = value => record(value) &&
  exactKeys(value, ["start", "end"]) &&
  offset(value.start) && offset(value.end) && value.start < value.end

/** @param {unknown} value @returns {value is Edge} */
const validEdge = value => record(value) &&
  exactKeys(value, ["from", "to", "site", "origin", "kind"]) &&
  (value.from === "module" || validSpan(value.from)) &&
  validSpan(value.to) && validSpan(value.site) && validSpan(value.origin) &&
  (value.kind === "call" || value.kind === "construct" ||
    value.kind === "callback")

/** @param {Approval} approval @param {number} length */
export const spansInRange = (approval, length) => {
  const edges = [...approval.recursiveEdges, ...approval.entryEdges]
  return approval.members.every(member => member.end <= length) &&
    edges.every(edge =>
      (edge.from === "module" || edge.from.end <= length) &&
      edge.to.end <= length && edge.site.end <= length &&
      edge.origin.end <= length)
}

/** @param {unknown} value @returns {value is string} */
const validHash = value => typeof value === "string" &&
  /^[a-f0-9]{64}$/u.test(value)

/** @param {unknown} value @returns {value is string} */
const proofText = value => typeof value === "string" &&
  value.length > 0 && !/^[\s\p{White_Space}]|[\s\p{White_Space}]$/u.test(value)

/** @param {unknown} value @returns {value is number} */
export const validDepth = value => offset(value) && value >= 1 && value <= 64

/** @param {unknown} value @returns {value is string} */
export const validReason = value => proofText(value) &&
  !/[\r\n\u2028\u2029]/u.test(value)

/** @param {string} left @param {string} right */
const compareText = (left, right) => left < right ? -1 : Number(left > right)

/** @param {FileDigest} left @param {FileDigest} right */
const compareFile = (left, right) => compareText(left.file, right.file)

/** @template T @param {unknown} value
 * @param {(entry: unknown) => entry is T} valid
 * @param {(left: T, right: T) => number} compare
 * @returns {value is T[]} */
const ordered = (value, valid, compare) => {
  if (!Array.isArray(value) ||
      Reflect.ownKeys(value).length !== value.length + 1) {
    return false
  }
  return Array.from(value).every((entry, index) =>
    valid(entry) && (index === 0 || compare(value[index - 1], entry) < 0))
}

/** @param {unknown} value @returns {value is FileDigest} */
const validDigest = value => record(value) &&
  exactKeys(value, ["file", "sha256"]) &&
  validPath(value.file) && validHash(value.sha256)

/** @param {Record<string, unknown>} value */
const validProof = value => validDepth(value.maxDepth) &&
  validReason(value.reason) && proofText(value.invariant) &&
  proofText(value.decrease) && proofText(value.evidence) &&
  ordered(value.invariantFiles, validDigest, compareFile) &&
  value.invariantFiles.every(entry => entry.file !== value.file)

/** @param {Record<string, unknown>} value */
const validIdentity = value => value.ruleId === ruleId &&
  validPath(value.file) && value.file.endsWith(".ts") && validHash(value.sha256)

/** @param {Record<string, unknown>} value */
const validInventory = value =>
  ordered(value.members, validSpan, compareSpan) && value.members.length > 0 &&
  ordered(value.recursiveEdges, validEdge, compareEdge) &&
  value.recursiveEdges.length > 0 &&
  ordered(value.entryEdges, validEdge, compareEdge)

/** @param {unknown} value @returns {value is Approval} */
const validApproval = value => record(value) && exactKeys(value, [
  "ruleId", "file", "sha256", "members", "recursiveEdges", "entryEdges",
  "maxDepth", "reason", "invariant", "decrease", "evidence", "invariantFiles",
]) && validIdentity(value) && validInventory(value) && validProof(value)

/** @param {Approval} left @param {Approval} right */
const compareApproval = (left, right) => compareFile(left, right) ||
  compareSpan(left.members[0], right.members[0])

/** @param {Span} site */
export const spanKey = site => site.start + ":" + site.end

/** @param {Approval[]} approvals */
const requireUniqueMembers = approvals => {
  /** @type {Map<string, number>} */
  const selected = new Map()
  for (const [index, approval] of approvals.entries()) {
    for (const member of approval.members) {
      const key = approval.file + ":" + spanKey(member)
      const previous = selected.get(key)
      if (previous !== undefined && previous !== index) {
        throw new TypeError("duplicate-record")
      }
      selected.set(key, index)
    }
  }
}

/** @param {unknown} value @returns {Approval[]} */
export const decodeApprovals = value => {
  if (!Array.isArray(value) ||
      Reflect.ownKeys(value).length !== value.length + 1 ||
      !Array.from(value).every(validApproval)) {
    throw new TypeError("invalid-bounded-recursions")
  }
  requireUniqueMembers(value)
  if (!ordered(value, validApproval, compareApproval)) {
    throw new TypeError("invalid-bounded-recursions")
  }
  return value
}
