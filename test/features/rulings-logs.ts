// Shared logs of the ruling tests: a review with two findings, both overruled,
// and a re-review after the overrules.
import { changesAsked } from "./command-fixtures.ts"
import { recorded, overruled } from "./rulings-fixtures.ts"
import { approved, intended, finished } from "./session-fixtures.ts"
import { Roles } from "../../src/domain/roles.ts"
import { ChangesRequested } from "../../src/domain/outcomes.ts"

export const twoFindings = [...changesAsked, recorded(2, ["F1", "F2"])]

export const bothOverruled = [
  ...twoFindings,
  ...overruled(2, "F1", 1),
  ...overruled(2, "F2", 2),
]

/**
 * Review A (op-2) with F1 and F2 fully overruled, then a re-review B (op-3)
 * reporting F1 again.
 */
export const reReviewed = [
  ...bothOverruled,
  approved(2, Roles.Reviewer),
  intended(3, Roles.Reviewer),
  finished(3, new ChangesRequested()),
  recorded(3, ["F1"]),
]
