// Dogfood-56 ruling 13, fact 14 (review my7pzfyl-g3mm42 F1): a finding
// that only a stopped review's handoff reports, that no correction read,
// and that a logged change settles gets a justification line of its own
// with its settlements once the ledger can read the handoff. With the
// handoff missing, only the change's row shows the settlement, from the
// event. The review is recorded as production records a stopped one,
// `Unclassified` and so unusable, and a back-up to the implementation
// comes before the change, since `change` is refused right after an
// unusable review (review my9ekknj-kbdqgt F2; dogfood-57 fact 2).
// Counterexamples: findings taken only from `FindingsRecorded` and the
// corrections' reads, so the line is missing with the handoff present; a
// review recorded as `Success` and called stopped.
import { describe, expect, it } from "@effect/vitest"
import { Effect, Option, Schema } from "effect"
import { ChangeJustified } from "../../src/domain/account-justification.ts"
import type { Account } from "../../src/domain/account.ts"
import { FindingSettled, Finished } from "../../src/domain/events.ts"
import { Unclassified } from "../../src/domain/outcomes.ts"
import type { ProjectEvent } from "../../src/domain/project-event.ts"
import { Roles } from "../../src/domain/roles.ts"
import { LogChange } from "../../src/domain/session-commands.ts"
import { SettlementAwaiting } from "../../src/domain/settlement-events.ts"
import { ShowAccount } from "../../src/facade/cli-account-arguments.ts"
import { accountPrinted } from "../../src/facade/cli-print.ts"
import { Allowed, allowed, Refused } from "../../src/features/command-rules.ts"
import { foldSession } from "../../src/features/session.ts"
import { usable } from "../../src/features/step-outcome.ts"
import { good } from "../features/command-fixtures.ts"
import {
  accountSession,
  atOpen,
  attempt,
  base,
  closed,
  op,
  opened,
} from "../features/account-fixtures.ts"
import { finding } from "./account-copy-fixtures.ts"
import { backUpTo } from "./account-ledger-fixtures.ts"
import {
  handoffName,
  notedChange,
  stoppedHandoff,
  stoppedReview,
} from "./account-justify-fixtures.ts"
import { justifiedOver } from "./account-justify-run.ts"
import { repository, trees } from "./account-trees.ts"

/** The finding the stopped review reports, on a line of a.txt. */
const f1 = finding("F1", "major", "a.txt:3")

/** The stopped review's handoff, reporting F1. */
const handoff = stoppedHandoff([f1])

/** The evidence of the settlement. */
const evidence = "The change fixes a.txt."

/** Review 2's events as the shared fixture records them, `Success`. */
const review2 = stoppedReview(2, trees.implemented, trees.implemented, handoff)

/** `event` with an unusable outcome when it is a `Finished`. */
const unusableFinish = (event: ProjectEvent): ProjectEvent =>
  Schema.is(Finished)(event)
    ? new Finished({
        opId: event.opId,
        outcome: new Unclassified(),
        endedAt: event.endedAt,
      })
    : event

/**
 * Review 2 as production records a reviewer that wrote the `Review
 * incomplete:` marker: `Unclassified`, so unusable (step-outcome.ts),
 * its handoff reporting F1. The shared fixture records `Success`, and
 * the other tests that use it stay as they are (dogfood-57 fact 2).
 */
const stoppedUnusable = review2.map(unusableFinish)

/** An implementer and review 2, stopped. */
const atStop = [
  opened(),
  atOpen(trees.open),
  ...attempt(1, Roles.Implementer, trees.open, trees.implemented),
  ...stoppedUnusable,
]

/**
 * `change` is refused right after an unusable review, so the session
 * backs up to the implementation.
 */
const backedUpAfterStop = [...atStop, ...backUpTo(1, trees.implemented)]

/**
 * Then a change whose note names nothing and that settles F1; no
 * correction.
 */
const settledAfterStop = [
  ...backedUpAfterStop,
  ...notedChange(3, trees.implemented, trees.reviewed, "By hand."),
  new FindingSettled({
    sessionId: accountSession,
    reviewOpId: op(2),
    findingId: "F1",
    changeOpId: op(3),
    evidence,
    summary: f1.summary,
  }),
  closed(),
]

/** `change`'s verdict after `events`, HEAD at the session's base. */
const changeVerdict = (events: ReadonlyArray<ProjectEvent>) =>
  allowed(new LogChange(), foldSession(events).state, {
    ...good,
    head: Option.some(base),
  })

/** The change's row, which shows the settlement from the event. */
const changeRow = new ChangeJustified({
  note: "By hand.",
  named: [],
  settles: [{ qualifiedId: "op-2:F1", evidence }],
})

/** The justification of `built`'s one logged change. */
const changeRowOf = (built: Account) =>
  built.justifications.find(Schema.is(ChangeJustified))

/** The justification line of op-2:F1 in the Markdown `text`, if any. */
const findingLine = (text: string) =>
  text.split("\n").find((each) => each.startsWith("- finding op-2:F1 (major)"))

/** `built` printed as Markdown. */
const markdownOf = (built: Account) =>
  Effect.map(
    accountPrinted(
      new ShowAccount({ session: Option.some(accountSession), json: false }),
      Effect.succeed(built),
    ),
    (printed) => printed.text,
  )

describe("tl account's settled finding that only a handoff reports", () => {
  it("rests on a stopped review, unusable, then a back-up", () => {
    const outcome = stoppedUnusable.find(Schema.is(Finished))?.outcome
    expect(Schema.is(Unclassified)(outcome)).toBe(true)
    expect(usable(Roles.Reviewer, new Unclassified())).toBe(false)
    expect(Schema.is(Refused)(changeVerdict(atStop))).toBe(true)
    expect(Schema.is(Allowed)(changeVerdict(backedUpAfterStop))).toBe(true)
  })

  it.effect("gets its own line when the handoff can be read", () =>
    Effect.gen(function* () {
      const { built } = yield* justifiedOver(settledAfterStop, repository, {
        [handoffName(2)]: handoff,
      })
      expect(changeRowOf(built)).toEqual(changeRow)
      expect(built.namedFindings).toHaveLength(1)
      const [shown] = built.namedFindings
      expect(shown?.qualifiedId).toBe("op-2:F1")
      expect(shown?.path).toEqual(Option.some("a.txt"))
      expect(shown?.namedBy).toEqual([])
      expect(shown?.settlements).toEqual([
        { changeOpId: op(3), state: new SettlementAwaiting() },
      ])
      const line = findingLine(yield* markdownOf(built))
      expect(line).toContain("shown by no correction's copy")
      expect(line).toContain("op-3")
      expect(line).not.toContain("no settlement recorded")
    }),
  )

  it.effect("shows it on the change's row only when it cannot", () =>
    Effect.gen(function* () {
      const { built } = yield* justifiedOver(settledAfterStop, repository, {})
      expect(changeRowOf(built)).toEqual(changeRow)
      expect(built.namedFindings).toEqual([])
      const text = yield* markdownOf(built)
      expect(text).not.toContain("- finding op-2:F1 (major)")
      expect(text).toContain("settles op-2:F1")
    }),
  )
})
