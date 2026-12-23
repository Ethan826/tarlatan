// Why `correct` is refused after a review its reviewer stopped without
// findings (dogfood-34 ruling 4): there is nothing to correct, so the
// recovery is the back-up the notice and `status` give. Apart from
// command-refusals.ts, which joins it to `Refusal`.
import { Schema, String } from "effect"
import { OpId } from "../domain/ids.ts"

/** What {@link NoFindingsToCorrect} says before the recovery. */
const noFindingsWords = String.ReducerConcat.combineAll([
  "the review stopped before it finished and left no findings to correct; ",
  "to complete it: ",
])

/**
 * What {@link NoFindingsToCorrect} tells the owner: that the stopped review
 * left no findings to correct, then `recovery`, the back-up recovery as
 * Format's `sessionReviewRecovery` prints it, which Program passes in as
 * data.
 */
export const noFindingsToCorrectNext = (recovery: string): string =>
  `${noFindingsWords}${recovery}`

const noFindingsToCorrectClass = Schema.TaggedClass<NoFindingsToCorrect>()

/**
 * `correct` after review `review`, which its reviewer stopped with the
 * `Review incomplete:` marker, while its findings block is empty, missing
 * or does not decode (dogfood-34 ruling 4): the review left nothing to
 * correct. `next` says so and gives the back-up. Not `WrongState`: the
 * state would admit a correction had the review reported a finding.
 */
export class NoFindingsToCorrect extends noFindingsToCorrectClass(
  "NoFindingsToCorrect",
  { review: OpId, next: Schema.String },
) {}
