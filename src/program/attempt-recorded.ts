// What a launch returns once its attempt ran (attempt.ts), apart so the
// launch protocol's module stays within its length.
import { Schema } from "effect"
import { GrantId, OpId } from "../domain/ids.ts"
import { StepOutcome } from "../domain/outcomes.ts"
import { ShownCost } from "../domain/step-cost-totals.ts"

/**
 * The attempt ran to batch F and the settle step after it: Program's
 * result, which the CLI prints, never a log event. `rawPath` and
 * `handoffPath` are the published files the attempt's `ReportRecorded`
 * names (dogfood-19 owner ruling 4). `cost` is the `reported` value of the
 * attempt's own `StepCostRecorded` (dogfood-20 owner ruling 5); a launch
 * always prints that value. `tl await` rebuilds this result from the log,
 * and for an end recorded before dogfood-20, with no `StepCostRecorded`,
 * shows `CostUnrecorded` as `status` does (dogfood-21 owner ruling 8).
 */
export class AttemptRecorded extends Schema.TaggedClass<AttemptRecorded>()(
  "AttemptRecorded",
  {
    opId: OpId,
    grantId: GrantId,
    outcome: StepOutcome,
    rawPath: Schema.String,
    handoffPath: Schema.String,
    cost: ShownCost,
  },
) {}
