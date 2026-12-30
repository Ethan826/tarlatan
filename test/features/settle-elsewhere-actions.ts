// The actions dogfood-56 adds to dogfood-55's generator (review
// my943vyd-qvyyy3 F2), each one the commands accept, judged on the whole
// log so far. A settling change: where the rules allow `change`, it edits
// one file and settles one or two findings the ledger lists that ruling 7
// would accept, the awaited review's first. A review again: while a review
// that asked for changes awaits its correction and the rules allow
// `review`, as a settlement awaiting a review or an overrule lets them, the
// model launches one with each ending. Each recorded finding names the
// file, a line of it, its directory, or nothing, so some are refused. A
// launch's `ReviewChecked` is Program's (review-checked-launch.ts).
import { Option, Schema, Struct } from "effect"
import {
  LedgerFinding,
  LedgerOverruled,
} from "../../src/domain/account-ledger.ts"
import { PathChangeStatuses } from "../../src/domain/change-events.ts"
import {
  ChangeRecorded,
  FindingSettled,
  FindingsRecorded,
} from "../../src/domain/events.ts"
import type { Finding } from "../../src/domain/findings.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { Roles } from "../../src/domain/roles.ts"
import { LogChange } from "../../src/domain/session-commands.ts"
import { Review } from "../../src/domain/session.ts"
import { Allowed } from "../../src/features/command-rules.ts"
import { openSessionOf } from "../../src/features/session-phases.ts"
import { foldSession } from "../../src/features/session.ts"
import { decide, good } from "./command-fixtures.ts"
import { observed } from "./command-snapshot-fixtures.ts"
import type { History } from "./finding-ledger-history.ts"
import { ledgerOf } from "./finding-ledger-oracle.ts"
import { changeRecorded, changeTree, keptAtChange } from "./line-changes.ts"
import { launches } from "./session-model-actions.ts"
import { askedForChanges, logged, pending } from "./session-model-launch.ts"
import {
  attemptN,
  type Model,
  type ModelAction,
} from "./session-model-state.ts"
import { opId, sessionId } from "./session-fixtures.ts"

/** The file the generated findings are about, which a settling change edits. */
const fixedPath = "src/fixed.ts"

/** What a finding's `file` is, by its place in its record. */
const findingFiles: ReadonlyArray<Option.Option<string>> = [
  Option.some(`${fixedPath}:3`),
  Option.some("src"),
  Option.none(),
]

/** The ids the records' findings take in turn: distinct, not sorted. */
const recordedIds = [
  ["F3", "F1", "F2"],
  ["F2", "F1"],
]

/**
 * `event` as the generator records it, record number `records`: a record
 * that holds findings holds several, each naming one of
 * {@link findingFiles}; any other event as it is.
 */
export const filedRecord = (
  event: ProjectEvent,
  records: number,
): ProjectEvent => {
  if (!Schema.is(FindingsRecorded)(event) || event.findings.length === 0)
    return event
  const ids = recordedIds[records % recordedIds.length] ?? []
  return new FindingsRecorded({
    ...Struct.omit(event, ["_tag"]),
    findings: ids.map(filedFinding),
  })
}

/** The finding `id`, at `index` in its record. */
const filedFinding = (id: string, index: number): Finding => ({
  id,
  severity: "major",
  file: findingFiles[index % findingFiles.length] ?? Option.none(),
  summary: `finding ${id}`,
})

/** Whether `named`, a finding's path, names the file a change edits. */
const namesFixed = (named: string) =>
  named === fixedPath || fixedPath.startsWith(`${named}/`)

/**
 * The findings `tl change --settles` would accept after `log`, a change
 * editing {@link fixedPath} to a new tree: of the ledger's, those not
 * overruled, naming that file or its directory, listed once.
 */
const settleable = (
  log: ReadonlyArray<ProjectEvent>,
  handoffs: History["handoffs"],
): ReadonlyArray<LedgerFinding> => {
  const { entries } = ledgerOf({ events: log, steps: [], handoffs })
  const listed = entries.filter(Schema.is(LedgerFinding))
  const times = (entry: LedgerFinding) =>
    listed.filter(
      (other) =>
        other.reviewOpId === entry.reviewOpId &&
        other.findingId === entry.findingId,
    ).length
  return listed.filter(
    (entry) =>
      !Schema.is(LedgerOverruled)(entry.disposition) &&
      Option.exists(entry.path, namesFixed) &&
      times(entry) === 1,
  )
}

/**
 * The findings change k settles after `model`'s log, by `choice`: those of
 * the awaited review first on an even choice, one, or two when the choice
 * is a multiple of five.
 */
const settledBy = (
  model: Model,
  found: ReadonlyArray<LedgerFinding>,
  choice: number,
): ReadonlyArray<LedgerFinding> => {
  const awaited = Option.map(model.position, opId)
  const ofAwaited = found.filter((entry) =>
    Option.contains(awaited, entry.reviewOpId),
  )
  const ordered =
    choice % 2 === 0 ? [...ofAwaited, ...found] : [...found].reverse()
  const firsts = ordered.filter((each, at) => ordered.indexOf(each) === at)
  return firsts.slice(0, choice % 5 === 0 ? 2 : 1)
}

/**
 * The settling change `choice` makes after `model` (see the module
 * comment); none where the rules refuse `change` or no finding could be
 * settled.
 */
export const settleActions = (
  model: Model,
  handoffs: History["handoffs"],
  changes: number,
  choice: number,
): ReadonlyArray<ModelAction> => {
  const k = changes + 1
  const to = changeTree(k)
  const checks = { ...good, snapshot: observed(to) }
  const verdict = decide(new LogChange(), model.events, checks)
  const from = Option.flatMap(
    openSessionOf(foldSession(model.events).state),
    (open) => open.currentTree,
  )
  if (!Schema.is(Allowed)(verdict) || Option.isNone(from)) return []
  const chosen = settledBy(model, settleable(model.events, handoffs), choice)
  if (chosen.length === 0) return []
  const change = new ChangeRecorded({
    ...Struct.omit(changeRecorded(k, from.value, to), ["_tag"]),
    paths: [{ path: fixedPath, status: PathChangeStatuses.Modified }],
  })
  const settlements = chosen.map(
    (entry) =>
      new FindingSettled({
        sessionId,
        reviewOpId: entry.reviewOpId,
        findingId: entry.findingId,
        changeOpId: change.opId,
        evidence: "the change fixes it",
        summary: `finding ${entry.findingId}`,
      }),
  )
  const ids = chosen.map((entry) => entry.qualifiedId).join(", ")
  return [
    {
      name: `settling change ${String(k)} of ${ids}`,
      covers: [],
      weight: 1,
      retried: Option.none(),
      backedUp: Option.none(),
      apply: (m) => ({
        ...logged(m, [keptAtChange(k, to), change, ...settlements]),
        worktree: to,
      }),
    },
  ]
}

/**
 * A review with each ending, launched again while a review that asked for
 * changes awaits its correction, where the rules allow `review` on the
 * work tree; none otherwise.
 */
export const reviewsAgain = (model: Model): ReadonlyArray<ModelAction> => {
  const awaited = Option.flatMap(model.position, (n) => attemptN(model, n))
  const asked =
    !model.rejected &&
    Option.isNone(model.held) &&
    Option.isNone(pending(model)) &&
    Option.exists(awaited, askedForChanges)
  if (!asked) return []
  const checks = { ...good, snapshot: observed(model.worktree) }
  if (!Schema.is(Allowed)(decide(new Review(), model.events, checks))) return []
  return launches(Roles.Reviewer).map(againAction)
}

/** A review launch of the model, named as one run again. */
const againAction = (action: ModelAction): ModelAction => ({
  ...action,
  name: `again, ${action.name}`,
})
