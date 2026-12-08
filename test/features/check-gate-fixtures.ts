// Shared values of the check gate's Features tests (dogfood-27): checks and
// waivers of a tree by a session, with any outcome, and the command checks
// with `checks` configured over them.
import { Option } from "effect"
import {
  type CheckOutcome,
  CheckNotRunReasons,
  Failed,
  NotRun,
  Passed,
} from "../../src/domain/check-endings.ts"
import {
  CheckEnded,
  CheckIntended,
  CheckWaived,
} from "../../src/domain/check-events.ts"
import { OpId, type Revision } from "../../src/domain/ids.ts"
import { SessionId } from "../../src/domain/session.ts"
import {
  type CheckFactsRead,
  ListingAwaited,
} from "../../src/features/check-facts.ts"
import type { CheckItem, CheckRecord } from "../../src/features/check-record.ts"
import type { CommandChecks } from "../../src/features/command-checks.ts"
import { codex } from "./command-fixtures.ts"
import { sessionId } from "./session-fixtures.ts"

/** A check ended `Passed`. */
export const passed = Option.some<CheckOutcome>(new Passed())

/** A check ended `Failed`. */
export const failed = Option.some<CheckOutcome>(new Failed())

/** A check ended `NotRun`, its setup failed. */
export const notRun = Option.some<CheckOutcome>(
  new NotRun({ reason: CheckNotRunReasons.SetupFailed }),
)

/** A check with no end: in progress or interrupted, by the listing. */
export const noEnd = Option.none<CheckOutcome>()

/** A session other than the fixtures'. */
export const otherSession = SessionId.make("s-2")

/** A check of `tree` as `op` by session `owner`, ended with `outcome`. */
export const checkOf = (
  op: string,
  tree: Revision,
  outcome: Option.Option<CheckOutcome>,
  owner = sessionId,
): CheckRecord => ({
  intended: new CheckIntended({
    sessionId: owner,
    opId: OpId.make(op),
    tree,
    setup: Option.none(),
    commands: [
      {
        name: "test",
        argv: ["bun", "run", "test"],
        timeoutSeconds: 60,
        stopOnFailure: false,
      },
    ],
    again: false,
  }),
  launcher: Option.none(),
  started: Option.none(),
  entries: [],
  ended: Option.map(
    outcome,
    (ended) => new CheckEnded({ opId: OpId.make(op), outcome: ended }),
  ),
})

/** A waiver of `tree` as `op` by session `owner`. */
export const waiverOf = (op: string, tree: Revision, owner = sessionId) =>
  new CheckWaived({
    sessionId: owner,
    opId: OpId.make(op),
    tree,
    note: "the toolchain is down",
  })

/** The check facts with `checks` configured and `items` in the log. */
export const configured = (
  items: ReadonlyArray<CheckItem>,
): CheckFactsRead => ({
  configured: true,
  items,
  listing: new ListingAwaited(),
})

/** Every observation passing, as `codex` gives, with the check facts. */
export const gated = (items: ReadonlyArray<CheckItem>): CommandChecks => ({
  ...codex,
  checkFacts: configured(items),
})
