// A hand-built open session with nothing in it, for tests that need an
// `OpenSession` value without folding a log: no attempt, no record, the
// legacy policy with no recorded sources, and the legacy map's first review
// owed (dogfood-24 owner rulings 5 and 14).
import { Option } from "effect"
import { legacySessionPolicy } from "../../src/domain/client-policy.ts"
import { ReviewDue } from "../../src/domain/next-review.ts"
import { ReviewScopes } from "../../src/domain/review-scope.ts"
import type { OpenSession } from "../../src/domain/session-state.ts"
import { opened } from "./session-fixtures.ts"

/** An open session with nothing in it. */
export const emptySession: OpenSession = {
  opened: opened(),
  attempts: [],
  reports: [],
  corrections: 0,
  reviewedTree: Option.none(),
  currentTree: Option.none(),
  rulings: [],
  findings: [],
  overrules: [],
  roundsGranted: [],
  heldRestore: Option.none(),
  backUpTargets: [],
  lastReview: Option.none(),
  standingGate: Option.none(),
  policy: legacySessionPolicy,
  policySources: Option.none(),
  nextReview: new ReviewDue({
    client: legacySessionPolicy.review.first,
    scope: ReviewScopes.Whole,
    gateOwed: false,
  }),
  postReviewChanges: [],
  postReviewTrees: [],
}
