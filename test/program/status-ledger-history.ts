// The histories of the finding ledger's property in `status` and `next`
// (dogfood-54, facts 6 and 7): dogfood-53's generated histories
// (finding-ledger-history.ts), whose session is still open, with the state
// directory they need written as the commands write it. Each review that
// recorded no findings has its handoff, marked or not, its report naming
// the digest of those bytes; each correction approved with a findings
// digest after a review with findings has its copy, keeping the contract
// and answering that review's first finding, except every third, which is
// free-form, its approval naming the copy's digest. A variant of the
// directory leaves each copy or handoff present, removes it, or changes its
// bytes, in turn from a shift.
import { Array as Arr, Option, Schema } from "effect"
import {
  FindingsRecorded,
  HandoffApproved,
  ReportRecorded,
} from "../../src/domain/events.ts"
import type { Finding } from "../../src/domain/findings.ts"
import type { OpId } from "../../src/domain/ids.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import type { Sha256 } from "../../src/domain/session.ts"
import type { History } from "../features/finding-ledger-history.ts"
import {
  contractCopy,
  digestOf,
  section,
  utf8,
} from "./account-copy-fixtures.ts"
import { stoppedHandoff } from "./account-justify-fixtures.ts"
import { stateDir } from "./account-state-files.ts"
import type { StatusDirectory } from "./status-ledger-directory.ts"

/** A history with its state directory, and which names are copies. */
export interface FiledHistory {
  readonly events: ReadonlyArray<ProjectEvent>
  readonly directory: StatusDirectory
  readonly copies: ReadonlyArray<string>
  readonly handoffs: ReadonlyArray<string>
}

/** What an unmarked handoff says before its block. */
const unmarkedLine = "The review ended here."

/** What a free-form copy holds. */
const freeForm = utf8("Fix what the review found.\n")

/** What a changed file holds. */
const changedBytes = utf8("Changed since it was recorded.\n")

const isReport = Schema.is(ReportRecorded)
const isApproval = Schema.is(HandoffApproved)
const isRecord = Schema.is(FindingsRecorded)

/** The name of a path in the made-up state directory. */
const nameOf = (path: string) => path.slice(stateDir.length + 1)

/** `history` with its state directory (see the module comment). */
export const filedHistoryOf = (history: History): FiledHistory => {
  const handoffBytes = new Map<string, Uint8Array>()
  for (const [opId, handoff] of history.handoffs)
    handoffBytes.set(
      opId,
      handoff.marked
        ? stoppedHandoff(handoff.findings)
        : stoppedHandoff(handoff.findings, unmarkedLine),
    )
  const directory: Record<string, Uint8Array> = {}
  const copies: Array<string> = []
  const handoffs: Array<string> = []
  let approvals = 0
  const events = history.events.map((event): ProjectEvent => {
    if (isReport(event)) {
      const bytes = handoffBytes.get(event.opId)
      if (bytes === undefined) return event
      const name = nameOf(event.handoffPath)
      if (!handoffs.includes(name)) handoffs.push(name)
      directory[name] = bytes
      return reportWith(event, digestOf(bytes))
    }
    if (!isApproval(event) || Option.isNone(event.findingsSha256)) return event
    const findings = findingsOf(history, event.fromOpId)
    const first = Arr.head(findings)
    if (Option.isNone(first)) return event
    approvals += 1
    const bytes =
      approvals % 3 === 0
        ? freeForm
        : contractCopy([section(event.fromOpId, first.value)])
    const name = `s-1.${digestOf(bytes)}.findings.md`
    if (!copies.includes(name)) copies.push(name)
    directory[name] = bytes
    return approvalWith(event, digestOf(bytes))
  })
  return { events, directory, copies, handoffs }
}

/**
 * `filed`'s directory with each of `names` present, removed or changed in
 * turn from `shift`.
 */
export const variantOf = (
  filed: FiledHistory,
  names: ReadonlyArray<string>,
  shift: number,
): StatusDirectory => {
  const turnOf = (name: string) => {
    const index = names.indexOf(name)
    return index < 0 ? 0 : (shift + index) % 3
  }
  return Object.fromEntries(
    Object.entries(filed.directory)
      .filter(([name]) => turnOf(name) !== 1)
      .map(([name, entry]) => [
        name,
        turnOf(name) === 2 ? changedBytes : entry,
      ]),
  )
}

/**
 * The three turns of a variant from one shift: over them, each name
 * {@link variantOf} varies is present once, removed once and changed once
 * (dogfood-55 ruling 11, F2).
 */
export const turns = [0, 1, 2]

/** The conditions a path can be in, in a variant of the directory. */
export const everyCondition = ["changed", "missing", "present"]

/** What became of `name` in `variant`: present, missing or changed. */
const conditionOf = (
  filed: FiledHistory,
  variant: StatusDirectory,
  name: string,
) =>
  !(name in variant)
    ? "missing"
    : variant[name] === filed.directory[name]
      ? "present"
      : "changed"

/**
 * For each of `names`, the conditions it met over `variants`, sorted and
 * without repeats, so a test can check each path on each history.
 */
export const conditionsMet = (
  filed: FiledHistory,
  variants: ReadonlyArray<StatusDirectory>,
  names: ReadonlyArray<string>,
): ReadonlyArray<ReadonlyArray<string>> =>
  names.map((name) =>
    [...new Set(variants.map((each) => conditionOf(filed, each, name)))].sort(),
  )

/** `report` naming a handoff with `digest`. */
const reportWith = (report: ReportRecorded, digest: Sha256) =>
  new ReportRecorded({
    sessionId: report.sessionId,
    opId: report.opId,
    role: report.role,
    rawPath: report.rawPath,
    rawSha256: report.rawSha256,
    handoffPath: report.handoffPath,
    handoffSha256: digest,
  })

/** `approval` naming a copy with `digest`. */
const approvalWith = (approval: HandoffApproved, digest: Sha256) =>
  new HandoffApproved({
    sessionId: approval.sessionId,
    fromOpId: approval.fromOpId,
    toRole: approval.toRole,
    tree: approval.tree,
    findingsSha256: Option.some(digest),
    attests: approval.attests,
  })

/**
 * The findings of review `reviewOpId` as the ledger's set reads them: its
 * last record, else its handoff's.
 */
const findingsOf = (
  history: History,
  reviewOpId: OpId,
): ReadonlyArray<Finding> => {
  const record = Arr.findLast(
    history.events.filter(isRecord),
    (each) => each.reviewOpId === reviewOpId,
  )
  return Option.match(record, {
    onSome: (found) => found.findings,
    onNone: () => history.handoffs.get(reviewOpId)?.findings ?? [],
  })
}
