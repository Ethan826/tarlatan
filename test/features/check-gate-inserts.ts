// The check events the check gate's property run inserts between its steps
// (dogfood-27 ruling 1; dogfood-35, task review F6): checks of every
// outcome, a check with no end, waivers, another session's check and
// waiver, and a check whose command timed out, which 0.3.4 and this build
// both record `Failed` and which this build reads `NotRun(TimedOut)`.
import { Array as Arr, Option } from "effect"
import {
  type CheckOutcome,
  CheckNotRunReasons,
  Failed,
  NotRun,
  Passed,
  TimedOut,
} from "../../src/domain/check-endings.ts"
import {
  CheckCommandRecorded,
  CheckEnded,
  CheckIntended,
  CheckWaived,
} from "../../src/domain/check-events.ts"
import { OpId, type Revision } from "../../src/domain/ids.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { otherSession } from "./check-gate-fixtures.ts"
import { sessionId } from "./session-fixtures.ts"

/** One check event the run inserts: after which boundary, of what. */
export interface CheckInsert {
  readonly after: number
  readonly tree: number
  readonly kind: number
}

/** The kinds of inserted check events, by index. */
export const insertKinds = [
  "Passed",
  "Failed",
  "NotRun",
  "no end",
  "waiver",
  "their Passed",
  "their waiver",
  "timed out",
] as const

/** The kind whose command timed out. */
const timedOutKind = 7

/** The outcomes of the first three kinds, in their order. */
const outcomes: ReadonlyArray<CheckOutcome> = [
  new Passed(),
  new Failed(),
  new NotRun({ reason: CheckNotRunReasons.SetupFailed }),
]

/** The outcome each kind ends with; none for no end and the waivers. */
const outcomeOf = (kind: number): Option.Option<CheckOutcome> =>
  kind === 5
    ? Option.some(new Passed())
    : kind === timedOutKind
      ? Option.some(new Failed())
      : Arr.get(outcomes, kind)

/** The end of check `opId` with an outcome. */
const endedWith = (opId: OpId) => (outcome: CheckOutcome) =>
  new CheckEnded({ opId, outcome })

/** The record of check `opId`'s command, which passed its limit. */
const timedOutRecord = (opId: OpId) =>
  new CheckCommandRecorded({
    opId,
    index: 0,
    name: "test",
    argv: ["true"],
    ending: new TimedOut(),
    durationMs: 5,
    outputFile: Option.none(),
    outputDigest: Option.none(),
  })

/** The check events of insert `insert`, numbered `n`, on `tree`. */
export const insertedEvents = (
  insert: CheckInsert,
  n: number,
  tree: Revision,
): ReadonlyArray<ProjectEvent> => {
  const opId = OpId.make(`ck-${String(n)}`)
  const theirs = insert.kind === 5 || insert.kind === 6
  const owner = theirs ? otherSession : sessionId
  const ended = Option.map(outcomeOf(insert.kind), endedWith(opId))
  return insert.kind === 4 || insert.kind === 6
    ? [new CheckWaived({ sessionId: owner, opId, tree, note: "down" })]
    : [
        new CheckIntended({
          sessionId: owner,
          opId,
          tree,
          setup: Option.none(),
          commands: [
            {
              name: "test",
              argv: ["true"],
              timeoutSeconds: 5,
              stopOnFailure: false,
            },
          ],
          again: false,
        }),
        ...(insert.kind === timedOutKind ? [timedOutRecord(opId)] : []),
        ...Option.toArray(ended),
      ]
}
