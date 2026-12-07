// Shared steps of recorded-policy.test.ts (dogfood-24 owner rulings 2, 6,
// 13 and 14): the harness reconfigured after the open, `status`'s policy
// fields decoded from its encoded state, and `next`'s review line as
// `next --json` prints it. Apart so the test file holds the literals.
import { Effect, Result, Schema } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { JudgedCommand, NextLine } from "../../src/domain/next.ts"
import { ReviewScopes } from "../../src/domain/review-scope.ts"
import { Review } from "../../src/domain/session.ts"
import { encodedState } from "./schedule-steps.ts"
import { plainCodexClients } from "./session-harness-git.ts"
import { type Harness } from "./session-harness-types.ts"

/** The harness with its configuration's clients now `reviewer: codex`. */
export const reconfigured = (harness: Harness): Harness => ({
  ...harness,
  context: {
    ...harness.context,
    settings: { ...harness.context.settings, clients: plainCodexClients },
  },
})

/** The part of `status`'s state these tests read, as it prints it. */
const ShownPolicy = Schema.Struct({
  session: Schema.Struct({
    policy: Schema.Unknown,
    policySources: Schema.Unknown,
    nextReview: Schema.Unknown,
  }),
})

/** `status`'s policy, its sources and the review owed, as printed. */
export const shownPolicy = (harness: Harness) =>
  Effect.flatMap(encodedState(harness), (state) =>
    Effect.map(
      Schema.decodeUnknownEffect(ShownPolicy)(state),
      (shown) => shown.session,
    ),
  )

/** Whether a line of `next` is its `review` line. */
export const isReviewLine = (line: NextLine) =>
  Schema.is(JudgedCommand)(line) && Schema.is(Review)(line.command)

/** A line as `next --json` prints it (`NextReportJson`'s line codec). */
export const encodedLine = (line: NextLine) =>
  Result.getOrElse(
    Schema.encodeUnknownResult(Schema.toCodecJson(NextLine))(line),
    () => ({}),
  )

/** The review line of `next --json`, as a script reads it. */
export const jsonReviewLine = {
  _tag: "JudgedCommand",
  command: {
    _tag: "Review",
    client: { _tag: "None" },
    scope: { _tag: "None" },
    reason: { _tag: "None" },
  },
  verdict: { _tag: "NextAllowed" },
  scheduled: { client: Clients.Claude, scope: ReviewScopes.SinceLast },
}
