// A clean run's outcome by its role (plan "Outcomes and usable attempts";
// decision P8): a reviewer's decoded findings block decides, every other
// role succeeds. Apart from step-outcome.ts so that module stays within its
// length.
import { Array as Arr, Option, Result } from "effect"
import type { Findings } from "../domain/findings.ts"
import {
  ChangesRequested,
  Success,
  type StepOutcome,
  Unclassified,
} from "../domain/outcomes.ts"
import { type Role, Roles } from "../domain/roles.ts"

/**
 * A clean run's outcome: for a reviewer, an empty findings list is
 * `Success`, a non-empty one `ChangesRequested`, and an absent block or
 * one that did not decode `Unclassified`; every other role succeeds.
 */
export const roleVerdict = (
  role: Role,
  findings: Option.Option<Result.Result<Findings, unknown>>,
): StepOutcome =>
  role === Roles.Reviewer ? reviewVerdict(findings) : new Success()

/**
 * No findings is Success, some is ChangesRequested, none decoded is
 * Unclassified.
 */
const reviewVerdict = (
  findings: Option.Option<Result.Result<Findings, unknown>>,
): StepOutcome =>
  Option.match(findings, {
    onNone: () => new Unclassified(),
    onSome: Result.match({
      onFailure: () => new Unclassified(),
      onSuccess: verdictOfFindings,
    }),
  })

/** The verdict a decoded findings list gives. */
const verdictOfFindings = (findings: Findings): StepOutcome =>
  Arr.isReadonlyArrayEmpty(findings) ? new Success() : new ChangesRequested()
