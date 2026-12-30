// The histories of the finding ledger's property (dogfood-53, fact 9): a
// generated history of the session-line property (reviews, corrections,
// back-ups and retries, as the commands append them), in which every record
// that holds findings holds several distinct ones, in an order not sorted
// by id, with an overrule after the step of every other such record and a
// task review with findings right after the open batch; the log cut into
// its steps, so that no overrule falls inside a command's batches; and the
// handoffs of its state directory.
// Each review that recorded no findings (in the generator, each unusable
// one) has a handoff: every other one marked, reporting several findings,
// the rest unmarked, with a block the ledger must not read.
import { Array as Arr, Option, Schema } from "effect"
import {
  FindingOverruled,
  FindingsRecorded,
  ReportRecorded,
  RulingAdded,
} from "../../src/domain/events.ts"
import type { Finding } from "../../src/domain/findings.ts"
import { RulingId } from "../../src/domain/ids.ts"
import { ChangesRequested } from "../../src/domain/outcomes.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { Roles } from "../../src/domain/roles.ts"
import { sessionId } from "./session-fixtures.ts"
import { run } from "./session-line-step-checks.ts"
import { record } from "./task-ruling-fixtures.ts"

/** A review's handoff: whether it is marked, and its block's findings. */
export interface Handoff {
  readonly marked: boolean
  readonly findings: ReadonlyArray<Finding>
}

/**
 * A generated log, and the handoffs its state directory holds by op.
 * `steps` are the log cut where one command ends and the next starts: the
 * open batch, each step of the generated run, the task review and each
 * overrule, each a whole number of command batches, in the log's order;
 * `events` is their concatenation.
 */
export interface History {
  readonly events: ReadonlyArray<ProjectEvent>
  readonly steps: ReadonlyArray<ReadonlyArray<ProjectEvent>>
  readonly handoffs: ReadonlyMap<string, Handoff>
}

/** The task review put in every generated log. */
export const taskReviewOp = "tr-1"

/** The task review's findings, which the ledger must never list. */
const taskReviewIds = ["F1", "T9"]

/** The ids the records' findings take in turn: distinct, not sorted. */
const recordedIds = [
  ["F3", "F1", "F2"],
  ["F2", "F1"],
]

/** The ids a marked handoff reports: distinct, not sorted. */
const markedIds = ["S2", "S3", "S1"]

/** The id an unmarked handoff's block holds, never to be listed. */
const unmarkedIds = ["U1"]

const isRecord = Schema.is(FindingsRecorded)
const isReport = Schema.is(ReportRecorded)

/** The finding `id`, major, on no file. */
const findingOf = (id: string): Finding => ({
  id,
  severity: "major",
  file: Option.none(),
  summary: `finding ${id}`,
})

/** The history `choices` generate (see the module comment). */
export const historyOf = (choices: ReadonlyArray<number>): History => {
  const [open = [], ...rest] = withOverrules(withSeveral(stepsOf(choices)))
  const generated = [open, ...rest].flat()
  const taskReview = record(
    taskReviewOp,
    new ChangesRequested(),
    Option.some(taskReviewIds),
  )
  const steps = [open, [taskReview], ...rest]
  return {
    events: steps.flat(),
    steps,
    handoffs: handoffsOf(generated),
  }
}

/**
 * The events each step of the run `choices` generate appended, the open
 * batch first: each a whole number of command batches, as the model's
 * actions append them.
 */
const stepsOf = (
  choices: ReadonlyArray<number>,
): ReadonlyArray<ReadonlyArray<ProjectEvent>> =>
  run(choices).map((step, index) =>
    index === 0
      ? step.model.events
      : step.model.events.slice(step.before.events.length),
  )

/** Whether `event` records at least one finding. */
const holdsFindings = (event: ProjectEvent): event is FindingsRecorded =>
  isRecord(event) && Arr.isReadonlyArrayNonEmpty(event.findings)

/** `steps` with each record that holds findings holding several. */
const withSeveral = (
  steps: ReadonlyArray<ReadonlyArray<ProjectEvent>>,
): ReadonlyArray<ReadonlyArray<ProjectEvent>> => {
  let records = 0
  return steps.map((step) =>
    step.map((event) => {
      if (!holdsFindings(event)) return event
      records += 1
      const ids = recordedIds[records % recordedIds.length] ?? []
      return new FindingsRecorded({
        sessionId: event.sessionId,
        reviewOpId: event.reviewOpId,
        findings: ids.map(findingOf),
      })
    }),
  )
}

/**
 * `steps` with an overrule of the first finding of every other record, as
 * a step of its own after the step that holds the record, so it follows
 * the whole finish batch, its kept end tree included (coordinator ruling
 * R9).
 */
const withOverrules = (
  steps: ReadonlyArray<ReadonlyArray<ProjectEvent>>,
): ReadonlyArray<ReadonlyArray<ProjectEvent>> => {
  const out: Array<ReadonlyArray<ProjectEvent>> = []
  let records = 0
  for (const step of steps) {
    out.push(step)
    for (const event of step.filter(holdsFindings)) {
      records += 1
      if (records % 2 === 0) out.push(overrule(event, records))
    }
  }
  return out
}

/** The owner's overrule of `recorded`'s first finding, as ruling R`n`. */
const overrule = (recorded: FindingsRecorded, n: number) => {
  const rulingId = RulingId.make(`R${String(n)}`)
  const findingId = recorded.findings[0]?.id ?? "F1"
  return [
    new RulingAdded({
      sessionId,
      rulingId,
      text: `overrules ${findingId}`,
      supersedes: Option.none(),
    }),
    new FindingOverruled({
      sessionId,
      reviewOpId: recorded.reviewOpId,
      findingId,
      rulingId,
      note: "not needed",
    }),
  ]
}

/**
 * The handoff of each review of `events` that recorded no findings, in the
 * order of its first report: marked with findings, then unmarked, in turn.
 */
export const handoffsOf = (
  events: ReadonlyArray<ProjectEvent>,
): ReadonlyMap<string, Handoff> => {
  const recorded = new Set(events.filter(isRecord).map((e) => e.reviewOpId))
  const handoffs = new Map<string, Handoff>()
  for (const event of events) {
    if (!isReport(event) || event.role !== Roles.Reviewer) continue
    if (recorded.has(event.opId) || handoffs.has(event.opId)) continue
    const marked = handoffs.size % 2 === 0
    const ids = marked ? markedIds : unmarkedIds
    handoffs.set(event.opId, { marked, findings: ids.map(findingOf) })
  }
  return handoffs
}
