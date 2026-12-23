// `session open`'s task-review check as the owner reads it on the
// command's error output (dogfood-18 owner ruling 4): the review used, or
// that there is none, the reviewed HEAD and the HEAD the session opens on
// when they differ, and each unsettled finding. Stdout keeps
// `SessionOpened` alone, byte for byte. Every line is made reversibly
// printable, as `task status` renders, so a finding id can neither add a
// line nor reach the terminal as an escape sequence.
import { Array as Arr, Option, String } from "effect"
import type { Client } from "../domain/clients.ts"
import type {
  CheckedReview,
  TaskReviewChecked,
} from "../domain/task-ruling-events.ts"
import { memberName } from "../domain/member-name.ts"
import { StepOutcome } from "../domain/outcomes.ts"
import { reversiblyPrintable } from "../domain/printable.ts"

/** The line saying the task has no usable review at its digest. */
export const noUsableReview = "task review: no usable review"

/**
 * The check's lines, in order: `task review: <opId> <outcome> at HEAD
 * <rev>`, or {@link noUsableReview}; `HEAD now: <rev>` only when a review
 * was used at another HEAD (Pinnule item 19: the owner judges, the review
 * is not stale); then `unsettled: <qualified id>` for each unsettled
 * finding.
 */
export const taskReviewCheckLines = (
  check: TaskReviewChecked,
  client: Option.Option<Client>,
): ReadonlyArray<string> =>
  Arr.map(
    [
      ...Option.match(check.review, {
        onNone: () => [noUsableReview],
        onSome: (review) => reviewLines(review, check, client),
      }),
      ...Arr.map(check.unsettled, (id) => `unsettled: ${id}`),
    ],
    reversiblyPrintable,
  )

/**
 * The review's line, and the HEAD now when it differs from the reviewed one.
 */
const reviewLines = (
  review: CheckedReview,
  check: TaskReviewChecked,
  client: Option.Option<Client>,
): ReadonlyArray<string> => [
  String.ReducerConcat.combineAll([
    `task review: ${review.opId} `,
    `${Option.getOrElse(client, () => "unknown client")} `,
    `${outcomeName(review)} `,
    `at HEAD ${review.headRevision}`,
  ]),
  ...(review.headRevision === check.headNow
    ? Arr.empty()
    : [`HEAD now: ${check.headNow}`]),
]

/** The name of a checked review's outcome as the report prints it. */
const outcomeName = (review: CheckedReview) =>
  memberName(StepOutcome.members, review.outcome)
