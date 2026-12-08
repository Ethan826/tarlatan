// The check gate in the log phase (dogfood-27 ruling 2): with Codex's quota
// waiver armed, a review refused for `CheckRequired` is judged under the
// held lock from the log and the configuration alone: it settles no ledger
// (the ledger dies if asked), takes no process listing, runs no git (no
// snapshot) and reads no client version (no pin check), appends nothing,
// no `WaiverExpired` among it, and leaves the waiver armed; the review after
// `tl check` launches with that waiver. A close refused by the gate is
// judged the same way. `CheckRequired` beside a reason that would expire
// the waiver still keeps it. Counterexamples: a refusal after the settle
// step or the snapshot; a `WaiverExpired` for the gate.
import { describe, expect, it } from "@effect/vitest"
import { Array as Arr, Effect, Option } from "effect"
import { Clients } from "../../src/domain/clients.ts"
import { Revision } from "../../src/domain/ids.ts"
import { Review } from "../../src/domain/session.ts"
import { LockNotHeld } from "../../src/features/command-rules.ts"
import { review } from "../../src/program/review.ts"
import { closeFinished } from "../../src/program/handoff.ts"
import type { SessionContext } from "../../src/program/session-context.ts"
import { CommandRefused } from "../../src/program/session-errors.ts"
import { isRefusal } from "../../src/program/waiver-expiry.ts"
import { codexReviewClean } from "../fixtures/clients/codex-review-clean.ts"
import {
  checkPassed,
  currentTreeOf,
  editLogged,
  refusedExactly,
  requiredOn,
  withChecks,
} from "./check-gate-steps.ts"
import { afterImplement, reviewed } from "./handoff-steps.ts"
import { withHarness } from "./session-harness.ts"
import { type Harness } from "./session-harness-types.ts"
import { repositoryHarnessMillis } from "./session-harness-constants.ts"
import { intendedOf } from "./session-steps.ts"
import { armed, expiredOf, waiverOf } from "./waiver-refusals-fixtures.ts"

/** What the log phase must not reach, counted. */
interface Reached {
  locks: number
  listings: number
  versions: number
}

/**
 * The harness's context with the ledger dying if the settle step runs and
 * the lock, the process listing and the client version read counted.
 */
const watched = (harness: Harness, reached: Reached): SessionContext => {
  const { capabilities } = harness.context
  return {
    ...harness.context,
    capabilities: {
      ...capabilities,
      ledger: {
        ...capabilities.ledger,
        transact: () => Effect.die("the settle step ran"),
      },
      lock: Effect.andThen(
        Effect.sync(() => {
          reached.locks += 1
        }),
        capabilities.lock,
      ),
      readProcesses: (zone) =>
        Effect.andThen(
          Effect.sync(() => {
            reached.listings += 1
          }),
          capabilities.readProcesses(zone),
        ),
      readClientVersion: (client) =>
        Effect.andThen(
          Effect.sync(() => {
            reached.versions += 1
          }),
          capabilities.readClientVersion(client),
        ),
    },
  }
}

/**
 * Asserts that `command`, run over the watched context, is refused for
 * `CheckRequired` naming `tree` from the log: under the lock, with no
 * settle step, listing, git or version read, nothing appended and Codex's
 * waiver still armed.
 */
const refusedFromLog = (
  harness: Harness,
  tree: Revision,
  command: (context: SessionContext) => Effect.Effect<unknown, unknown>,
) =>
  Effect.gen(function* () {
    const reached: Reached = { locks: 0, listings: 0, versions: 0 }
    const gitCalls = harness.gitCalls.length
    const refGitCalls = harness.refGitCalls.length
    const attempt = command(watched(harness, reached))
    yield* refusedExactly(harness, attempt, [requiredOn(tree)])
    expect(reached).toEqual({ locks: 1, listings: 0, versions: 0 })
    expect(harness.gitCalls.length).toBe(gitCalls)
    expect(harness.refGitCalls.length).toBe(refGitCalls)
    expect(yield* expiredOf(harness)).toEqual([])
  })

const reviewKeepsWaiver = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    yield* afterImplement(harness)
    yield* armed(harness, Clients.Codex)
    const tree = yield* currentTreeOf(harness)
    const plain = (context: SessionContext) =>
      review(context, { waive: true, attest: true, command: new Review() })
    yield* refusedFromLog(harness, tree, plain)
    yield* checkPassed(harness)
    harness.client.enqueue(codexReviewClean)
    yield* review(harness.context, {
      waive: false,
      attest: true,
      command: new Review(),
    })
    const last = Arr.last(yield* intendedOf(harness))
    expect(Option.flatMap(last, (intent) => intent.waiverId)).toEqual(
      Option.some(waiverOf[Clients.Codex]),
    )
  })

const closeFromLog = (base: Harness) =>
  Effect.gen(function* () {
    const harness = withChecks(base)
    yield* afterImplement(harness)
    yield* checkPassed(harness)
    yield* reviewed(harness, codexReviewClean)
    const logged = yield* editLogged(harness, "owner.txt", "By hand.\n")
    yield* armed(harness, Clients.Codex)
    const close = (context: SessionContext) =>
      closeFinished(context, { note: "done", attest: true })
    yield* refusedFromLog(harness, logged.to, close)
  })

describe("the check gate in the log phase (dogfood-27 ruling 2)", () => {
  it.effect(
    "refuses review from the log, keeping the waiver for after tl check",
    () => withHarness({ repository: true }, reviewKeepsWaiver),
    repositoryHarnessMillis,
  )
  it.effect(
    "refuses close --finished from the log, appending nothing",
    () => withHarness({ repository: true }, closeFromLog),
    repositoryHarnessMillis,
  )
  it("keeps the waiver beside a reason that would expire it", () => {
    const required = requiredOn(Revision.make("a".repeat(40)))
    const alone = new CommandRefused({ reasons: [new LockNotHeld()] })
    const beside = new CommandRefused({
      reasons: [new LockNotHeld(), required],
    })
    expect([isRefusal(alone), isRefusal(beside)]).toEqual([true, false])
  })
})
