import { compareEdge, compareSpan } from "./recursion.graph.js"
import { ruleId } from "./recursion.model.js"
import { spanKey, spansInRange } from "./recursion.records.js"
import { readTags } from "./recursion.tags.js"

/** @typedef {import("typescript").SourceFile} SourceFile */
/** @typedef {import("./recursion.adapter.js").Inventory} Inventory */
/** @typedef {import("./recursion.graph.js").Component} Component */
/** @typedef {import("./recursion.graph.js").Span} Span */
/** @typedef {import("./recursion.records.js").Approval} Approval */
/** @typedef {import("./recursion.tags.js").Tag} Tag */
/** @typedef {import("./recursion.model.js").Failure} Failure */
/** @typedef {ReturnType<typeof readTags> & {accepted: Approval[],
 * remaining: Set<Approval>, rejected: Set<string>, sha256: string,
 * sourceLength: number}} Match */

/** @template T @param {T[]} left @param {T[]} right
 * @param {(first: T, second: T) => number} compare */
const identical = (left, right, compare) => left.length === right.length &&
  left.every((value, index) => compare(value, right[index]) === 0)

/** @param {Tag} left @param {Tag} right */
const sameTag = (left, right) =>
  left.depth === right.depth && left.reason === right.reason

/** @param {Match} match @param {Span} site @param {string} category
 * @param {string} [reason] */
const fault = (match, site, category, reason = category) => {
  match.failures.push({ site, category, reason })
}

/** @param {Match} match @param {Approval} record */
const rangeFault = (match, record) => {
  if (spansInRange(record, match.sourceLength)) return false
  fault(match, { start: 0, end: 0 }, "record-span-out-of-range",
    "record span exceeds source UTF-16 length")
  return true
}

/** @param {Match} match @param {Component} component */
const matchingRecord = (match, component) => {
  const records = [...match.remaining]
  const exact = records.find(record =>
    identical(record.members, component.members, compareSpan))
  if (exact) return exact
  const members = new Set(component.members.map(spanKey))
  return records.find(record =>
    record.members.some(member => members.has(spanKey(member))) ||
    // A declaration may retain its start while its body changes length.
    record.members.some(member =>
      component.members.some(current => current.start === member.start)))
}

/** @param {Match} match @param {Component} component
 * @param {Approval | undefined} record */
const componentTags = (match, component, record) => {
  /** @type {Tag[]} */
  const valid = []
  for (const member of component.members) {
    const key = spanKey(member)
    const tag = match.tags.get(key)?.tag
    if (tag) valid.push(tag)
    else if (record && !match.tags.has(key)) fault(match, member, "missing-tag")
    match.tags.delete(key)
  }
  const first = valid[0]
  for (const tag of valid.slice(1)) {
    if (!sameTag(first, tag)) fault(match, tag.site, "member-tag-mismatch")
  }
  return valid
}

/** @param {Match} match @param {Component} component
 * @param {Approval} record @param {Tag[]} tags */
const staleReason = (match, component, record, tags) => {
  if (record.sha256 !== match.sha256) return "source hash"
  if (!identical(record.members, component.members, compareSpan)) {
    return "members"
  }
  if (!identical(record.recursiveEdges, component.edges, compareEdge)) {
    return "recursive edges"
  }
  if (!identical(record.entryEdges, component.entries, compareEdge)) {
    return "entry edges"
  }
  if (tags.some(tag => tag.depth !== record.maxDepth ||
      tag.reason !== record.reason)) return "depth or reason"
}

/** @param {Match} match @param {Component} component */
const matchComponent = (match, component) => {
  const record = matchingRecord(match, component)
  const before = match.failures.length
  const tags = componentTags(match, component, record)
  const site = component.members[0]
  if (record) match.remaining.delete(record)
  if (!record && tags.length) {
    fault(match, site, "missing-record", "tagged component has no record")
  } else if (record && !rangeFault(match, record)) {
    const reason = staleReason(match, component, record, tags)
    if (reason) fault(match, site, "stale-record", reason)
    if (!reason && before === match.failures.length &&
        tags.length === component.members.length) {
      match.accepted.push(record)
      return
    }
  }
  match.rejected.add(spanKey(site))
}

/** @param {Match} match @param {Inventory} inventory */
const reconcile = (match, inventory) => {
  for (const component of inventory.components) matchComponent(match, component)
  for (const tag of match.tags.values()) {
    fault(match, tag.site, "acyclic-tag")
  }
  for (const record of match.remaining) {
    if (rangeFault(match, record)) continue
    fault(match, { start: 0, end: 0 }, "unmatched-record",
      "no matching component: " + spanKey(record.members[0]))
  }
}

/** @param {SourceFile} source @param {Failure} failure */
const diagnostic = (source, failure) => {
  const position = source.getLineAndCharacterOfPosition(failure.site.start)
  return { ruleId, severity: 2, ...failure,
    line: position.line + 1, column: position.character + 1 }
}

/** @param {Inventory} inventory @param {SourceFile} source
 * @param {Approval[]} approvals @param {string} sha256 */
export const admit = (inventory, source, approvals, sha256) => {
  const local = approvals.filter(record => record.file === inventory.file)
  const tags = readTags(source)
  /** @type {Match} */
  const match = { ...tags, sha256, sourceLength: source.text.length,
    remaining: new Set(local),
    rejected: new Set(), accepted: [] }
  reconcile(match, inventory)
  const diagnostics = inventory.diagnostics.filter(entry =>
    entry.category !== "unapproved-scc" ||
    match.rejected.has(spanKey(entry.site)))
  for (const failure of match.failures) {
    diagnostics.push(diagnostic(source, failure))
  }
  diagnostics.sort((left, right) => compareSpan(left.site, right.site))
  return { inventory: { ...inventory, diagnostics }, accepted: match.accepted }
}
