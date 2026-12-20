// A clean run's outcome by its role (plan "Outcomes and usable attempts";
// decision P8; dogfood-45): a reviewer's decoded findings block decides.
// An editor's initial Success is subject to the path and handoff checks.
import { Array as Arr, Option, Result, Schema } from "effect"
import type { Findings } from "../domain/findings.ts"
import {
  ChangesRequested,
  Success,
  type StepOutcome,
  Unclassified,
} from "../domain/outcomes.ts"
import { type Role, Roles } from "../domain/roles.ts"

/**
 * A clean run's initial outcome: for a reviewer, an empty findings list is
 * `Success`, a non-empty one `ChangesRequested`, and an absent block or
 * one that did not decode `Unclassified`. Editors start with `Success`.
 */
export const roleVerdict = (
  role: Role,
  findings: Option.Option<Result.Result<Findings, unknown>>,
): StepOutcome =>
  role === Roles.Reviewer ? reviewVerdict(findings) : new Success()

/**
 * Dogfood-45 ruling 3a: after the protected-path check, a clean editor
 * that reported incomplete work is unusable. Client failures and the
 * protected-path refusal take precedence.
 */
export const editingVerdict = (
  outcome: StepOutcome,
  workIncomplete: boolean,
): StepOutcome =>
  workIncomplete && Schema.is(Success)(outcome) ? new Unclassified() : outcome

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
