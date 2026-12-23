// The correction brief after a review its reviewer stopped (dogfood-34
// ruling 8; owner answer Q4): "Findings to address" opens with one
// paragraph saying the review stopped before it finished verifying, with
// the reviewer's reason as `status` shows it (its first 300 characters,
// escaped by `shownIncompleteReason`). It says nothing of the findings
// that follow, which the owner may have written or edited (ruling 5), nor
// of what the review did not reach (F4 of review mxgu14uj-is0agc), and
// nothing else from the stopped review: not the checks it could not run.
// After any other review the section is the findings file alone, as
// before.
import { Option, String } from "effect"
import { paragraphBreak, fileText, section } from "./brief-layout.ts"
import { shownIncompleteReason } from "./incomplete-notice.ts"

/**
 * The paragraph that says the review stopped for `reason`, shown through
 * `shownIncompleteReason`: the stop and its recorded reason alone.
 */
export const stoppedReviewParagraph = (reason: string): string =>
  String.ReducerConcat.combineAll([
    "The review stopped before it finished verifying. The reviewer's ",
    `reason: ${shownIncompleteReason(reason)}`,
  ])

/**
 * The section "Findings to address": the owner's `findingsFile`, after
 * {@link stoppedReviewParagraph} when `stoppedReason` is given; the file
 * alone otherwise.
 */
export const findingsSection = (
  findingsFile: string,
  stoppedReason: string | undefined,
): string =>
  section(
    "Findings to address",
    Option.match(Option.fromNullishOr(stoppedReason), {
      onNone: () => fileText(findingsFile),
      onSome: (reason) =>
        String.ReducerConcat.combineAll([
          `${stoppedReviewParagraph(reason)}${paragraphBreak}`,
          fileText(findingsFile),
        ]),
    }),
  )
