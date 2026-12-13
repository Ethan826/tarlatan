// What Program observes of the awaited review's handoff when that review
// is unusable (dogfood-34 rulings 1 and 2, task review F2): whether its
// reviewer stopped it with findings. Program reads the handoff once, at its
// recorded digest, and judges the marker and the findings block with the
// functions the notice uses (`incompleteReason`, `reportedFindings`); the
// rules only read the answer. A handoff that is missing or not at its
// digest gives no fact (`CommandChecks.stoppedReview` is none), and the
// handoff rules refuse it (`ReportsNotIntact`).
import { Option, Schema } from "effect"
import { Findings } from "../domain/findings.ts"

const notStoppedReviewClass = Schema.TaggedClass<NotStoppedReview>()

/**
 * The awaited review is not one its reviewer stopped: its handoff, at its
 * digest, holds no `Review incomplete:` marker outside fences and quotes
 * (or is not UTF-8). `correct` keeps refusing it with `WrongState`.
 */
export class NotStoppedReview extends notStoppedReviewClass(
  "NotStoppedReview",
  {},
) {}

const stoppedWithFindingsClass = Schema.TaggedClass<StoppedWithFindings>()

/**
 * The reviewer stopped the awaited review with the marker, and its findings
 * block, read without the marker, decodes with at least one finding.
 * `reason` is the marker's reason as the reviewer wrote it; the correction
 * brief shows its first 300 characters (dogfood-34 ruling 8). `findings`
 * are the findings that block reported, decoded from the handoff at its
 * recorded digest: the ones a correction may answer, never the editable
 * kept file's (dogfood-40a ruling 1).
 */
export class StoppedWithFindings extends stoppedWithFindingsClass(
  "StoppedWithFindings",
  { reason: Schema.String, findings: Findings },
) {}

const stoppedWithoutFindingsClass = Schema.TaggedClass<StoppedWithoutFindings>()

/**
 * The reviewer stopped the awaited review with the marker, and its findings
 * block is empty, missing or does not decode. `recovery` is the back-up
 * recovery as the notice and `status` print it, which Program renders for
 * the refusal (dogfood-34 ruling 4; Features imports no Format).
 */
export class StoppedWithoutFindings extends stoppedWithoutFindingsClass(
  "StoppedWithoutFindings",
  { recovery: Schema.String },
) {}

/** What the awaited unusable review's handoff shows; see the members. */
export type StoppedReviewFact =
  NotStoppedReview | StoppedWithFindings | StoppedWithoutFindings

/** Whether a fact says the review stopped with findings to correct. */
export const stoppedWithFindings = Schema.is(StoppedWithFindings)

/**
 * The reviewer's reason when `stopped` says the review stopped with
 * findings; none for every other fact and for no fact. The correction
 * brief's paragraph follows it (dogfood-34 ruling 8).
 */
export const stoppedReasonOf = (
  stopped: Option.Option<StoppedReviewFact>,
): Option.Option<string> =>
  Option.map(Option.filter(stopped, stoppedWithFindings), reasonOf)

/** The reviewer's reason a stop with findings carries. */
const reasonOf = (fact: StoppedWithFindings): string => fact.reason
