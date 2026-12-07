// The endings a generated review takes in the gate model's properties
// (dogfood-23 owner ruling 2; dogfood-24 owner ruling 5), apart from
// gate-model.ts so that module stays within its size.
import { Option } from "effect"
import {
  ChangesRequested,
  Crashed,
  MaxTurns,
  RateLimited,
  type StepOutcome,
  Success,
  Unclassified,
} from "../../src/domain/outcomes.ts"

/** What a review ends with: its outcome and its findings record. */
export interface ReviewEnding {
  readonly outcome: Option.Option<StepOutcome>
  readonly findings: Option.Option<ReadonlyArray<string>>
}

/**
 * The endings a generated review takes; none is the owner's end. Max turns,
 * last, is an ending a Claude review can have and an unusable one
 * (dogfood-24 review finding F9); it comes after the others so their
 * indexes, which the openings name, stay as they were.
 */
export const reviewEndings: ReadonlyArray<ReviewEnding> = [
  { outcome: Option.some(new Success()), findings: Option.some([]) },
  {
    outcome: Option.some(new ChangesRequested()),
    findings: Option.some(["F1"]),
  },
  {
    outcome: Option.some(new ChangesRequested()),
    findings: Option.some(["F1", "F2"]),
  },
  { outcome: Option.some(new ChangesRequested()), findings: Option.none() },
  {
    outcome: Option.some(new Crashed({ signal: "SIGKILL" })),
    findings: Option.none(),
  },
  {
    outcome: Option.some(new RateLimited({ windows: [] })),
    findings: Option.none(),
  },
  { outcome: Option.some(new Unclassified()), findings: Option.none() },
  { outcome: Option.none(), findings: Option.none() },
  { outcome: Option.some(new MaxTurns()), findings: Option.none() },
]
